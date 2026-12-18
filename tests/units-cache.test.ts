import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getUnits } from '@/app/api/units/route';
import { POST as postCommand } from '@/app/api/units/[id]/command/route';
import { setMelviewClientForTests } from '@/lib/melview';
import {
  createMockMelviewHarness,
  makeAuthenticatedRequest,
  setTestAuthEnv,
  type MockMelviewHarness,
} from './helpers/mock-melview';

describe('GET /api/units TTL caching, refresh bypass, and diagnostics', () => {
  let harness: MockMelviewHarness;

  beforeEach(() => {
    setTestAuthEnv();
    harness = createMockMelviewHarness({ ttlMs: 20_000 });
    setMelviewClientForTests(harness.client);
  });

  it('serves cached data within the 20s TTL without calling MELView again', async () => {
    const res1 = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.cached).toBe(false);
    expect(body1.ttlSeconds).toBe(20);
    expect(body1.connectionState).toBe('connected');
    expect(body1.units[0].status.setpoint).toBe(22);

    const callCountAfterFirst = harness.calls.length;
    expect(callCountAfterFirst).toBe(4); // login + rooms + status + capabilities

    // Advance 10s (still within 20s TTL) and update mock unit state
    harness.advanceTime(10_000);
    harness.state.settemp = '25';

    const res2 = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.cached).toBe(true);
    expect(body2.units[0].status.setpoint).toBe(22);
    expect(harness.calls.length).toBe(callCountAfterFirst);
  });

  it('bypasses cache when ?refresh=1 is provided and reuses MELView auth cookie', async () => {
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));
    const loginCallsAfterFirst = harness.calls.filter(
      (c) => c.path === '/login.aspx'
    ).length;
    expect(loginCallsAfterFirst).toBe(1);

    harness.advanceTime(5_000);
    harness.state.settemp = '24';

    const refreshRes = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units?refresh=1')
    );
    expect(refreshRes.status).toBe(200);
    const refreshBody = await refreshRes.json();
    expect(refreshBody.cached).toBe(false);
    expect(refreshBody.units[0].status.setpoint).toBe(24);

    // Auth cookie should still be cached so /login.aspx was not called again
    const loginCallsAfterRefresh = harness.calls.filter(
      (c) => c.path === '/login.aspx'
    ).length;
    expect(loginCallsAfterRefresh).toBe(1);
  });

  it('re-fetches from MELView automatically once the 20s TTL expires', async () => {
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));

    harness.advanceTime(20_001);
    harness.state.roomtemp = '21.5';

    const res = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cached).toBe(false);
    expect(body.units[0].status.indoorTemp).toBe(21.5);
  });

  it('invalidates the units cache immediately after a command is sent', async () => {
    await getUnits(makeAuthenticatedRequest('http://localhost:3000/api/units'));

    // Simulate the AC updating its setpoint on poll #1 after command
    harness.setStatusResponseOverride((pollNumber) => {
      if (pollNumber >= 1) {
        harness.state.settemp = '23';
      }
      return new Response(
        JSON.stringify({
          id: harness.state.unitId,
          power: harness.state.power,
          roomtemp: harness.state.roomtemp,
          settemp: harness.state.settemp,
          setmode: harness.state.setmode,
          setfan: harness.state.setfan,
          airdir: harness.state.airdir,
          airdirh: harness.state.airdirh,
          error: 'ok',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const cmdRes = await postCommand(
      makeAuthenticatedRequest('http://localhost:3000/api/units/1001/command', {
        method: 'POST',
        body: { setpoint: 23 },
      }),
      { params: Promise.resolve({ id: '1001' }) }
    );
    expect(cmdRes.status).toBe(200);

    // Immediately read /api/units (only 1s later) -> must bypass stale cache
    harness.advanceTime(1_000);
    const freshRes = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    const freshBody = await freshRes.json();
    expect(freshBody.cached).toBe(false);
    expect(freshBody.units[0].status.setpoint).toBe(23);
  });

  it('reports unit_unreachable when MELView is up but the unit reports a fault', async () => {
    harness.state.fault = 'Wi-Fi adapter offline';

    const res = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.connectionState).toBe('connected');
    expect(body.units[0].connectionState).toBe('unit_unreachable');
    expect(body.units[0].status.fault).toBe('Wi-Fi adapter offline');
  });

  it('returns 503 with melview_unavailable when MELView upstream fails', async () => {
    harness.setUpstreamFailure(503);

    const res = await getUnits(
      makeAuthenticatedRequest('http://localhost:3000/api/units')
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.connectionState).toBe('melview_unavailable');
  });
});
