import { NextRequest } from 'next/server';
import {
  createMelviewClient,
  type MelviewClient,
} from '@/lib/melview';
import { SESSION_COOKIE_NAME, createSessionToken } from '@/lib/auth';

export const TEST_ENV = {
  APP_PASSCODE: '2468-test-passcode',
  SESSION_SECRET: 'test-session-secret-do-not-use-in-prod-32bytes',
  MELVIEW_EMAIL: 'household-test@example.com',
  MELVIEW_PASSWORD: 'super-secret-melview-password',
  MELVIEW_AUTH_COOKIE: 'auth=secret-upstream-cookie-value-999',
} as const;

export function setTestAuthEnv(): void {
  process.env.APP_PASSCODE = TEST_ENV.APP_PASSCODE;
  process.env.SESSION_SECRET = TEST_ENV.SESSION_SECRET;
  process.env.MELVIEW_EMAIL = TEST_ENV.MELVIEW_EMAIL;
  process.env.MELVIEW_PASSWORD = TEST_ENV.MELVIEW_PASSWORD;
}

export function makeAuthenticatedRequest(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
  } = {}
): NextRequest {
  const token = options.token ?? createSessionToken();
  const headers = new Headers();
  headers.set('cookie', `${SESSION_COOKIE_NAME}=${token}`);

  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    bodyStr = JSON.stringify(options.body);
  }

  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body: bodyStr,
  });
}

export interface MockUnitState {
  unitId: string;
  roomName: string;
  buildingId: string;
  buildingName: string;
  power: number;
  roomtemp: string;
  settemp: string;
  setmode: number;
  setfan: number;
  airdir: number;
  airdirh: number;
  fault?: string;
  error?: string;
}

export interface RecordedCall {
  path: string;
  body: Record<string, unknown>;
  cookie: string | null;
}

export interface MockMelviewHarness {
  client: MelviewClient;
  calls: RecordedCall[];
  state: MockUnitState;
  getNow: () => number;
  advanceTime: (ms: number) => void;
  setStatusResponseOverride: (
    fn: ((pollNumber: number) => Response | Promise<Response>) | null
  ) => void;
  setUpstreamFailure: (status: number | null) => void;
}

export function createMockMelviewHarness(
  options: {
    ttlMs?: number;
    confirmWindowMs?: number;
    pollIntervalsMs?: readonly number[];
  } = {}
): MockMelviewHarness {
  let currentTimeMs = 1_700_000_000_000;
  let upstreamFailureStatus: number | null = null;
  let statusReadCountAfterCommand = 0;
  let statusResponseOverride:
    | ((pollNumber: number) => Response | Promise<Response>)
    | null = null;

  const calls: RecordedCall[] = [];
  const state: MockUnitState = {
    unitId: '1001',
    roomName: 'Living Room',
    buildingId: '50',
    buildingName: 'Home',
    power: 1,
    roomtemp: '24.5',
    settemp: '22',
    setmode: 3,
    setfan: 0,
    airdir: 0,
    airdirh: 0,
  };

  function jsonResponse(
    payload: unknown,
    init: { status?: number; setCookie?: string } = {}
  ): Response {
    const headers = new Headers({ 'content-type': 'application/json' });
    if (init.setCookie) {
      headers.set('set-cookie', init.setCookie);
    }
    return new Response(JSON.stringify(payload), {
      status: init.status ?? 200,
      headers,
    });
  }

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const pathname = url.pathname.replace(/^\/api/, '');
    const body = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : {};
    const headers = new Headers(init?.headers);
    const cookie = headers.get('cookie');

    calls.push({ path: pathname, body, cookie });

    if (upstreamFailureStatus !== null) {
      return jsonResponse(
        { error: 'Upstream failure' },
        { status: upstreamFailureStatus }
      );
    }

    if (pathname === '/login.aspx') {
      return jsonResponse(
        { error: 'ok' },
        { setCookie: `${TEST_ENV.MELVIEW_AUTH_COOKIE}; Path=/; HttpOnly` }
      );
    }

    if (cookie !== TEST_ENV.MELVIEW_AUTH_COOKIE) {
      return jsonResponse({ error: 'Unauthorized' }, { status: 401 });
    }

    if (pathname === '/rooms.aspx') {
      return jsonResponse([
        {
          buildingid: state.buildingId,
          building: state.buildingName,
          units: [
            {
              unitid: state.unitId,
              room: state.roomName,
              power: state.power,
              roomtemp: state.roomtemp,
              settemp: state.settemp,
              setmode: state.setmode,
              setfan: state.setfan,
            },
          ],
        },
      ]);
    }

    if (pathname === '/unitcapabilities.aspx') {
      return jsonResponse({
        halfdeg: 1,
        min: 16,
        max: 31,
        maxtemps: {
          '1': { min: 16, max: 31 },
          '3': { min: 16, max: 31 },
        },
        fanstage: 5,
        hasairdir: 1,
        hasairdirh: 1,
        hasswing: 1,
        hasairauto: 1,
        hasdrymode: 1,
        hasautomode: 1,
        hascoolonly: 0,
      });
    }

    if (pathname === '/unitcommand.aspx') {
      // Command write request
      if (typeof body.commands === 'string') {
        statusReadCountAfterCommand = 0;
        // MELView initially returns the pre-ACK status on write.
        return jsonResponse({
          id: state.unitId,
          power: state.power,
          roomtemp: state.roomtemp,
          settemp: state.settemp,
          setmode: state.setmode,
          setfan: state.setfan,
          airdir: state.airdir,
          airdirh: state.airdirh,
          fault: state.fault ?? '',
          error: state.error ?? 'ok',
        });
      }

      // Status read request
      statusReadCountAfterCommand += 1;
      if (statusResponseOverride) {
        return statusResponseOverride(statusReadCountAfterCommand);
      }

      return jsonResponse({
        id: state.unitId,
        power: state.power,
        roomtemp: state.roomtemp,
        settemp: state.settemp,
        setmode: state.setmode,
        setfan: state.setfan,
        airdir: state.airdir,
        airdirh: state.airdirh,
        fault: state.fault ?? '',
        error: state.error ?? 'ok',
      });
    }

    return jsonResponse({ error: 'Not found' }, { status: 404 });
  };

  const client = createMelviewClient({
    baseUrl: 'https://mock.melview.test/api',
    ttlMs: options.ttlMs ?? 20_000,
    confirmWindowMs: options.confirmWindowMs ?? 5_000,
    pollIntervalsMs: options.pollIntervalsMs ?? [1_200, 1_500, 1_500],
    fetchImpl,
    nowImpl: () => currentTimeMs,
    sleepImpl: async (ms: number) => {
      currentTimeMs += ms;
    },
    credentialsProvider: () => ({
      email: TEST_ENV.MELVIEW_EMAIL,
      password: TEST_ENV.MELVIEW_PASSWORD,
    }),
  });

  return {
    client,
    calls,
    state,
    getNow: () => currentTimeMs,
    advanceTime: (ms: number) => {
      currentTimeMs += ms;
    },
    setStatusResponseOverride: (fn) => {
      statusResponseOverride = fn;
    },
    setUpstreamFailure: (status) => {
      upstreamFailureStatus = status;
    },
  };
}
