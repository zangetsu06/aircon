import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getUnits } from '@/app/api/units/route';
import { POST as postCommand } from '@/app/api/units/[id]/command/route';
import { setMelviewClientForTests } from '@/lib/melview';
import {
  TEST_ENV,
  createMockMelviewHarness,
  makeAuthenticatedRequest,
  setTestAuthEnv,
  type MockMelviewHarness,
} from './helpers/mock-melview';

describe('POST /api/units/[id]/command ACK & 5-second timeout handling', () => {
  let harness: MockMelviewHarness;

  beforeEach(() => {
    setTestAuthEnv();
    harness = createMockMelviewHarness({
      ttlMs: 20_000,
      confirmWindowMs: 5_000,
      pollIntervalsMs: [1_200, 1_500, 1_500],
    });
    setMelviewClientForTests(harness.client);
  });

  it('translates structured commands, confirms within 5s, and returns updated unit state', async () => {
    // Prime room metadata via GET /api/units first
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));

    // Poll #1 still returns old state; poll #2 returns confirmed state
    harness.setStatusResponseOverride((pollNumber) => {
      const confirmed = pollNumber >= 2;
      return new Response(
        JSON.stringify({
          id: harness.state.unitId,
          power: 1,
          roomtemp: '24.5',
          settemp: confirmed ? '23.5' : '22',
          setmode: confirmed ? 3 : 1,
          setfan: confirmed ? 2 : 0,
          airdir: 0,
          airdirh: 0,
          error: 'ok',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const startMs = harness.getNow();
    const res = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { power: true, mode: 'cool', setpoint: 23.5, fan: 2 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );

    const elapsedMs = harness.getNow() - startMs;
    expect(elapsedMs).toBeLessThanOrEqual(5_000);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.confirmed).toBe(true);
    expect(body.unit.roomName).toBe('Living Room');
    expect(body.unit.status.setpoint).toBe(23.5);
    expect(body.unit.status.mode).toBe('cool');
    expect(body.unit.status.fan).toBe(2);

    const writeCall = harness.calls.find(
      (c) => c.path === '/unitcommand.aspx' && typeof c.body.commands === 'string'
    );
    expect(writeCall?.body).toEqual({
      unitid: '1001',
      v: 2,
      commands: 'PW1,MD3,TS23.5,FS2',
    });
  });

  it('sends AV and AH tokens for Up/Down and Wide vane commands and confirms both', async () => {
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));

    harness.setStatusResponseOverride((pollNumber) => {
      const confirmed = pollNumber >= 1;
      return new Response(
        JSON.stringify({
          id: harness.state.unitId,
          power: 1,
          roomtemp: '24.5',
          settemp: '22',
          setmode: 3,
          setfan: 0,
          airdir: confirmed ? 7 : 0,
          airdirh: confirmed ? 12 : 0,
          error: 'ok',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const res = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { vaneVertical: 7, vaneHorizontal: 12 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.confirmed).toBe(true);
    expect(body.unit.capabilities.hasVaneHorizontal).toBe(true);
    expect(body.unit.status.vaneVertical).toBe(7);
    expect(body.unit.status.vaneHorizontal).toBe(12);

    const writeCall = harness.calls.find(
      (c) => c.path === '/unitcommand.aspx' && typeof c.body.commands === 'string'
    );
    expect(writeCall?.body).toEqual({
      unitid: '1001',
      v: 2,
      commands: 'AV7,AH12',
    });
  });

  it('times out within the 5s ACK window with 504, returns lastConfirmedUnit, and clears cache', async () => {
    // Populate cache first
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));

    // Simulate AC never updating setpoint from 22 to 20
    harness.setStatusResponseOverride(() =>
      new Response(
        JSON.stringify({
          id: harness.state.unitId,
          power: 1,
          roomtemp: '24.5',
          settemp: '22',
          setmode: 3,
          setfan: 0,
          airdir: 0,
          airdirh: 0,
          error: 'ok',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    const startMs = harness.getNow();
    const res = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { setpoint: 20 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );

    const elapsedMs = harness.getNow() - startMs;
    expect(elapsedMs).toBeLessThanOrEqual(5_000);
    expect(res.status).toBe(504);

    const body = await res.json();
    expect(body.confirmed).toBe(false);
    expect(body.timedOut).toBe(true);
    expect(body.lastConfirmedUnit.status.setpoint).toBe(22);

    // Even after a timeout, the units cache must be cleared so the next read is fresh
    harness.setStatusResponseOverride(null);
    const afterTimeoutRes = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    const afterTimeoutBody = await afterTimeoutRes.json();
    expect(afterTimeoutBody.cached).toBe(false);
  });

  it('stops polling immediately if total elapsed time reaches 5s during slow responses', async () => {
    let pollCalls = 0;
    harness.setStatusResponseOverride(() => {
      pollCalls += 1;
      // Each poll takes 3 seconds of simulated time
      harness.advanceTime(3_000);
      return new Response(
        JSON.stringify({
          id: harness.state.unitId,
          power: 1,
          roomtemp: '24.5',
          settemp: '22',
          setmode: 3,
          setfan: 0,
          error: 'ok',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const res = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { setpoint: 19 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );

    expect(res.status).toBe(504);
    // Poll 1: 1200ms sleep + 3000ms slow response = 4200ms.
    // Poll 2: remaining 800ms -> sleep 800ms -> 5000ms reached -> stops before poll #2!
    expect(pollCalls).toBe(1);
  });

  it('rejects empty or out-of-range command payloads with 400 without calling MELView', async () => {
    const emptyRes = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: {},
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );
    expect(emptyRes.status).toBe(400);

    const badTempRes = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { setpoint: 99 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );
    expect(badTempRes.status).toBe(400);
    expect(harness.calls).toHaveLength(0);
  });

  it('never leaks MELView credentials or upstream auth cookies in API responses', async () => {
    const unitsRes = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    const unitsText = await unitsRes.text();

    harness.setUpstreamFailure(500);
    const errRes = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { power: false },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );
    const errText = await errRes.text();

    for (const payload of [unitsText, errText]) {
      expect(payload).not.toContain(TEST_ENV.MELVIEW_EMAIL);
      expect(payload).not.toContain(TEST_ENV.MELVIEW_PASSWORD);
      expect(payload).not.toContain(TEST_ENV.MELVIEW_AUTH_COOKIE);
      expect(payload).not.toContain(TEST_ENV.SESSION_SECRET);
      expect(payload).not.toContain(TEST_ENV.APP_PASSCODE);
    }
  });
});
