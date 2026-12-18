import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getAuth, POST as postAuth } from '@/app/api/auth/route';
import { GET as getUnits } from '@/app/api/units/route';
import { POST as postCommand } from '@/app/api/units/[id]/command/route';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  verifySessionToken,
} from '@/lib/auth';
import { setMelviewClientForTests } from '@/lib/melview';
import {
  TEST_ENV,
  createMockMelviewHarness,
  makeAuthenticatedRequest,
  setTestAuthEnv,
} from './helpers/mock-melview';

describe('Passcode authentication & session cookie protection', () => {
  beforeEach(() => {
    setTestAuthEnv();
    const harness = createMockMelviewHarness();
    setMelviewClientForTests(harness.client);
  });

  it('rejects an invalid passcode with 401 and sets no session cookie', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: 'wrong-passcode' }),
    });

    const res = await postAuth(req);
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();

    const body = await res.json();
    expect(body).toEqual({ error: 'Invalid passcode.' });
  });

  it('rejects missing passcode with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });

    const res = await postAuth(req);
    expect(res.status).toBe(400);
  });

  it('issues a signed HttpOnly SameSite=Lax cookie on valid passcode', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: TEST_ENV.APP_PASSCODE }),
    });

    const res = await postAuth(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ authenticated: true });

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    const tokenMatch = setCookie.match(
      new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`)
    );
    expect(tokenMatch?.[1]).toBeTruthy();
    expect(verifySessionToken(tokenMatch?.[1])).toBe(true);

    // Confirm GET /api/auth recognizes the issued cookie
    const checkReq = makeAuthenticatedRequest('http://localhost:3000/api/auth', {
      token: tokenMatch![1],
    });
    const checkRes = await getAuth(checkReq);
    expect(checkRes.status).toBe(200);
    expect(await checkRes.json()).toEqual({ authenticated: true });
  });

  it('rejects unauthenticated requests to /api/units and /api/units/[id]/command', async () => {
    const unitsReq = new NextRequest('http://localhost:3000/api/units');
    const unitsRes = await getUnits(unitsReq);
    expect(unitsRes.status).toBe(401);

    const cmdReq = new NextRequest(
      'http://localhost:3000/api/units/1001/command',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ power: true }),
      }
    );
    const cmdRes = await postCommand(cmdReq, {
      params: Promise.resolve({ id: '1001' }),
    });
    expect(cmdRes.status).toBe(401);
  });

  it('rejects tampered and expired session cookies with 401', async () => {
    const validToken = createSessionToken();
    const [payloadB64, sig] = validToken.split('.');
    const tamperedSigToken = `${payloadB64}.${sig.slice(0, -2)}AA`;

    const tamperedReq = makeAuthenticatedRequest(
      'http://localhost:3000/api/units',
      { token: tamperedSigToken }
    );
    const tamperedRes = await getUnits(tamperedReq);
    expect(tamperedRes.status).toBe(401);

    // Token issued in the past so its expiry has already passed
    const expiredIssuedAt =
      Date.now() - (SESSION_TTL_SECONDS + 60) * 1000;
    const expiredToken = createSessionToken(expiredIssuedAt);

    const expiredReq = makeAuthenticatedRequest(
      'http://localhost:3000/api/units',
      { token: expiredToken }
    );
    const expiredRes = await getUnits(expiredReq);
    expect(expiredRes.status).toBe(401);
  });

  it('allows authenticated requests with a valid signed cookie', async () => {
    const req = makeAuthenticatedRequest('http://localhost:3000/api/units');
    const res = await getUnits(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.units).toHaveLength(1);
    expect(body.units[0].roomName).toBe('Living Room');
  });
});
