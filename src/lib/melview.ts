import 'server-only';

import { setTimeout as delay } from 'node:timers/promises';

const DEFAULT_BASE_URL = 'https://api.melview.net/api';
const REQUEST_TIMEOUT_MS = 10_000;
export const DEFAULT_CACHE_TTL_MS = 20_000; // 20s (within 15-30s spec guardrail)
const AUTH_COOKIE_TTL_MS = 20 * 60_000; // Reuse MELView auth cookie for 20 minutes
export const DEFAULT_CONFIRM_WINDOW_MS = 5_000;
const DEFAULT_CONFIRM_POLL_INTERVALS_MS = [1_200, 1_500, 1_500] as const;

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

import {
  type CommandResult,
  type ConnectionState,
  type UnitCapabilities,
  type UnitCommandInput,
  type UnitMode,
  type UnitSnapshot,
  type UnitStatus,
  type UnitsResult,
} from '@/lib/types';

export type {
  CommandResult,
  ConnectionState,
  UnitCapabilities,
  UnitCommandInput,
  UnitMode,
  UnitSnapshot,
  UnitStatus,
  UnitsResult,
};

const CODE_TO_MODE: Record<string, UnitMode> = {
  '1': 'heat',
  '2': 'dry',
  '3': 'cool',
  '7': 'fan',
  '8': 'auto',
};

const MODE_TO_CODE: Record<UnitMode, number> = {
  heat: 1,
  dry: 2,
  cool: 3,
  fan: 7,
  auto: 8,
};

const VALID_MODES = new Set<string>(Object.keys(MODE_TO_CODE));

interface RawRoomUnit {
  unitid?: string | number;
  id?: string | number;
  room?: string;
  name?: string;
  power?: number | string | boolean;
  settemp?: string | number;
  roomtemp?: string | number;
  setmode?: number | string;
  setfan?: number | string;
  [key: string]: unknown;
}

interface RawBuilding {
  buildingid?: string | number;
  building?: string;
  units?: RawRoomUnit[];
  [key: string]: unknown;
}

interface NormalizedRoomUnit {
  buildingId: string;
  buildingName: string;
  unitId: string;
  roomName: string;
  roomSummary: RawRoomUnit;
}

interface RawUnitStatus {
  id?: string | number;
  unitid?: string | number;
  power?: number | string | boolean;
  standby?: number | string | boolean;
  setmode?: number | string;
  automode?: number | string;
  setfan?: number | string;
  settemp?: string | number;
  roomtemp?: string | number;
  outdoortemp?: string | number;
  airdir?: number | string;
  airdirh?: number | string;
  offline?: number | string | boolean;
  fault?: string;
  error?: string;
  [key: string]: unknown;
}

interface RawMaxTempEntry {
  min?: number | string;
  max?: number | string;
  [key: string]: unknown;
}

interface RawUnitCapabilities {
  halfdeg?: number | string | boolean;
  min?: number | string;
  max?: number | string;
  maxtemps?: Record<string, RawMaxTempEntry>;
  fanstage?: number | string;
  hasairdir?: number | string | boolean;
  hasairdirh?: number | string | boolean;
  hasswing?: number | string | boolean;
  hasairauto?: number | string | boolean;
  hasdrymode?: number | string | boolean;
  hasautomode?: number | string | boolean;
  hascoolonly?: number | string | boolean;
  error?: string;
  [key: string]: unknown;
}

export class MelviewUnavailableError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'MelviewUnavailableError';
    this.statusCode = statusCode;
  }
}

export class InvalidCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCommandError';
  }
}

class MelviewAuthExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MelviewAuthExpiredError';
  }
}

export interface MelviewClientOptions {
  baseUrl?: string;
  ttlMs?: number;
  confirmWindowMs?: number;
  pollIntervalsMs?: readonly number[];
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
  credentialsProvider?: () => { email: string; password: string };
}

function isTruthyFlag(val: unknown): boolean {
  return val === 1 || val === '1' || val === true;
}

function toNumberOrNull(val: unknown): number | null {
  if (val === undefined || val === null || val === '') {
    return null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseMode(val: unknown): { mode: UnitMode | null; modeCode: number | null } {
  const num = toNumberOrNull(val);
  if (num === null) {
    return { mode: null, modeCode: null };
  }
  const mode = CODE_TO_MODE[String(num)] ?? null;
  return { mode, modeCode: num };
}

function normalizeStatus(
  raw: RawUnitStatus,
  fallback?: RawRoomUnit
): { status: UnitStatus; connectionState: 'connected' | 'unit_unreachable' } {
  const powerVal = raw.power ?? fallback?.power;
  const { mode, modeCode } = parseMode(raw.setmode ?? fallback?.setmode);

  const rawFault = typeof raw.fault === 'string' ? raw.fault.trim() : '';
  const rawError = typeof raw.error === 'string' ? raw.error.trim() : '';
  const hasError =
    rawError.length > 0 && rawError.toLowerCase() !== 'ok';
  const hasFault =
    rawFault.length > 0 &&
    rawFault !== '0' &&
    rawFault.toLowerCase() !== 'none';
  const isOffline = isTruthyFlag(raw.offline);

  const faultMessage = hasFault
    ? rawFault
    : hasError
      ? rawError
      : isOffline
        ? 'Unit reported offline'
        : null;

  return {
    status: {
      power: isTruthyFlag(powerVal),
      standby: isTruthyFlag(raw.standby),
      indoorTemp: toNumberOrNull(raw.roomtemp ?? fallback?.roomtemp),
      outdoorTemp: toNumberOrNull(raw.outdoortemp),
      setpoint: toNumberOrNull(raw.settemp ?? fallback?.settemp),
      mode,
      modeCode,
      fan: toNumberOrNull(raw.setfan ?? fallback?.setfan),
      vaneVertical: toNumberOrNull(raw.airdir),
      vaneHorizontal: toNumberOrNull(raw.airdirh),
      fault: faultMessage,
    },
    connectionState: faultMessage ? 'unit_unreachable' : 'connected',
  };
}

function normalizeCapabilities(raw?: RawUnitCapabilities | null): UnitCapabilities {
  const caps = raw ?? {};
  const tempStep: 0.5 | 1 = isTruthyFlag(caps.halfdeg) ? 0.5 : 1;
  const minTemp = toNumberOrNull(caps.min) ?? 16;
  const maxTemp = toNumberOrNull(caps.max) ?? 31;
  const coolOnly = isTruthyFlag(caps.hascoolonly);

  const tempBoundsByMode: Record<string, { min: number; max: number }> = {};
  if (caps.maxtemps && typeof caps.maxtemps === 'object') {
    for (const [modeKey, entry] of Object.entries(caps.maxtemps)) {
      const modeName = CODE_TO_MODE[modeKey] ?? modeKey;
      const entryMin = toNumberOrNull(entry?.min) ?? minTemp;
      const entryMax = toNumberOrNull(entry?.max) ?? maxTemp;
      tempBoundsByMode[modeName] = { min: entryMin, max: entryMax };
    }
  }

  const modes: UnitMode[] = coolOnly ? ['cool', 'fan'] : ['cool', 'heat', 'fan'];
  if (isTruthyFlag(caps.hasdrymode)) {
    modes.push('dry');
  }
  if (isTruthyFlag(caps.hasautomode)) {
    modes.push('auto');
  }

  return {
    tempStep,
    minTemp,
    maxTemp,
    tempBoundsByMode,
    modes,
    fanStages: toNumberOrNull(caps.fanstage),
    hasVaneVertical: isTruthyFlag(caps.hasairdir),
    hasVaneHorizontal: isTruthyFlag(caps.hasairdirh),
    hasVaneAuto: isTruthyFlag(caps.hasairauto),
    coolOnly,
  };
}

export function buildMelviewCommands(input: UnitCommandInput): {
  tokens: string[];
  commandString: string;
} {
  const tokens: string[] = [];

  if (input.power !== undefined) {
    if (typeof input.power !== 'boolean') {
      throw new InvalidCommandError('power must be a boolean.');
    }
    tokens.push(input.power ? 'PW1' : 'PW0');
  }

  if (input.mode !== undefined) {
    if (typeof input.mode !== 'string' || !VALID_MODES.has(input.mode)) {
      throw new InvalidCommandError(
        'mode must be one of: heat, dry, cool, fan, auto.'
      );
    }
    tokens.push(`MD${MODE_TO_CODE[input.mode]}`);
  }

  if (input.setpoint !== undefined) {
    if (
      typeof input.setpoint !== 'number' ||
      !Number.isFinite(input.setpoint) ||
      input.setpoint < 10 ||
      input.setpoint > 35
    ) {
      throw new InvalidCommandError(
        'setpoint must be a finite number between 10 and 35.'
      );
    }
    // Format cleanly without floating-point noise (e.g. 22.5 or 23)
    const rounded = Math.round(input.setpoint * 2) / 2;
    tokens.push(`TS${rounded}`);
  }

  if (input.fan !== undefined) {
    if (
      typeof input.fan !== 'number' ||
      !Number.isInteger(input.fan) ||
      input.fan < 0 ||
      input.fan > 6
    ) {
      throw new InvalidCommandError('fan must be an integer between 0 and 6.');
    }
    tokens.push(`FS${input.fan}`);
  }

  if (input.vaneVertical !== undefined) {
    if (
      typeof input.vaneVertical !== 'number' ||
      !Number.isInteger(input.vaneVertical) ||
      input.vaneVertical < 0 ||
      input.vaneVertical > 7
    ) {
      throw new InvalidCommandError(
        'vaneVertical must be an integer between 0 and 7.'
      );
    }
    tokens.push(`AV${input.vaneVertical}`);
  }

  if (input.vaneHorizontal !== undefined) {
    if (
      typeof input.vaneHorizontal !== 'number' ||
      !Number.isInteger(input.vaneHorizontal) ||
      input.vaneHorizontal < 0 ||
      input.vaneHorizontal > 12
    ) {
      throw new InvalidCommandError(
        'vaneHorizontal must be an integer between 0 and 12.'
      );
    }
    tokens.push(`AH${input.vaneHorizontal}`);
  }

  if (tokens.length === 0) {
    throw new InvalidCommandError(
      'Command must include at least one control field (power, setpoint, mode, fan, vaneVertical, or vaneHorizontal).'
    );
  }

  return {
    tokens,
    commandString: tokens.join(','),
  };
}

export function doesStatusMatchCommand(
  status: UnitStatus,
  input: UnitCommandInput
): boolean {
  if (input.power !== undefined && status.power !== input.power) {
    return false;
  }
  if (input.mode !== undefined && status.mode !== input.mode) {
    return false;
  }
  if (input.setpoint !== undefined) {
    const expected = Math.round(input.setpoint * 2) / 2;
    if (status.setpoint === null || Math.abs(status.setpoint - expected) >= 0.01) {
      return false;
    }
  }
  if (input.fan !== undefined && status.fan !== input.fan) {
    return false;
  }
  if (
    input.vaneVertical !== undefined &&
    status.vaneVertical !== input.vaneVertical
  ) {
    return false;
  }
  if (
    input.vaneHorizontal !== undefined &&
    status.vaneHorizontal !== input.vaneHorizontal
  ) {
    return false;
  }
  return true;
}

function extractAuthCookie(setCookies: string[]): string | null {
  for (const header of setCookies) {
    const match = header.match(/(?:^|,\s*)auth=([^;]+)/i);
    if (match?.[1]) {
      return `auth=${match[1]}`;
    }
  }
  return null;
}

function defaultCredentialsProvider(): { email: string; password: string } {
  const email = process.env.MELVIEW_EMAIL?.trim() ?? '';
  const password = process.env.MELVIEW_PASSWORD ?? '';
  if (!email || !password) {
    throw new MelviewUnavailableError(
      'AC service credentials are not configured on the server.'
    );
  }
  return { email, password };
}

function buildHeaders(authCookie?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
    'User-Agent': USER_AGENT,
  };
  if (authCookie) {
    headers.Cookie = authCookie;
  }
  return headers;
}

function isAbortLikeError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    /aborted|timed out/i.test(err.message)
  );
}

export interface MelviewClient {
  getUnits(options?: { bypassCache?: boolean }): Promise<UnitsResult>;
  sendCommandAndConfirm(
    unitId: string,
    input: UnitCommandInput
  ): Promise<CommandResult>;
  invalidateUnitsCache(): void;
  clearAllState(): void;
}

export function createMelviewClient(
  options: MelviewClientOptions = {}
): MelviewClient {
  const baseUrl = (
    options.baseUrl ??
    process.env.MELVIEW_BASE_URL ??
    DEFAULT_BASE_URL
  ).replace(/\/+$/, '');
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const confirmWindowMs = options.confirmWindowMs ?? DEFAULT_CONFIRM_WINDOW_MS;
  const pollIntervalsMs =
    options.pollIntervalsMs ?? DEFAULT_CONFIRM_POLL_INTERVALS_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl =
    options.sleepImpl ??
    (async (ms: number) => {
      await delay(ms);
    });
  const nowImpl = options.nowImpl ?? (() => Date.now());
  const credentialsProvider =
    options.credentialsProvider ?? defaultCredentialsProvider;

  let cachedAuthCookie: { value: string; expiresAt: number } | null = null;
  let unitsCache: {
    units: UnitSnapshot[];
    fetchedAtMs: number;
    expiresAt: number;
  } | null = null;
  let inFlightUnitsFetch: Promise<UnitSnapshot[]> | null = null;

  // Remember room metadata & capabilities across cache invalidations so
  // command confirmation can return complete UnitSnapshot objects cleanly.
  const unitMetadataById = new Map<
    string,
    {
      buildingId: string;
      buildingName: string;
      roomName: string;
      capabilities: UnitCapabilities;
    }
  >();

  async function postJson<T>(
    endpointPath: string,
    body: unknown,
    authCookie?: string,
    timeoutMs: number = REQUEST_TIMEOUT_MS
  ): Promise<{ status: number; data: T; setCookies: string[] }> {
    const url = `${baseUrl}${endpointPath}`;
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: buildHeaders(authCookie),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.max(50, timeoutMs)),
      });
    } catch (err) {
      if (isAbortLikeError(err)) {
        throw new MelviewUnavailableError(
          `AC service request to ${endpointPath} timed out.`,
          504
        );
      }
      throw new MelviewUnavailableError(
        `Unable to reach AC service (${endpointPath}).`,
        503
      );
    }

    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie') as string]
          : [];

    if (res.status === 401 || res.status === 403) {
      if (authCookie) {
        throw new MelviewAuthExpiredError(
          `AC service session rejected with HTTP ${res.status}.`
        );
      }
      throw new MelviewUnavailableError(
        `AC service authentication rejected (HTTP ${res.status}).`,
        res.status
      );
    }

    if (res.status === 429) {
      throw new MelviewUnavailableError(
        'AC service rate limit reached. Please wait a moment before retrying.',
        429
      );
    }

    const text = await res.text();
    if (!res.ok) {
      throw new MelviewUnavailableError(
        `AC service returned HTTP ${res.status} for ${endpointPath}.`,
        res.status
      );
    }

    let data: T;
    try {
      data = (text ? JSON.parse(text) : {}) as T;
    } catch {
      if (authCookie) {
        // Expired upstream sessions occasionally redirect to an HTML login page.
        throw new MelviewAuthExpiredError(
          `Non-JSON response from ${endpointPath}; session may have expired.`
        );
      }
      throw new MelviewUnavailableError(
        `Unexpected non-JSON response from AC service (${endpointPath}).`,
        502
      );
    }

    return { status: res.status, data, setCookies };
  }

  async function login(): Promise<string> {
    const { email, password } = credentialsProvider();
    const { data, setCookies } = await postJson<Record<string, unknown>>(
      '/login.aspx',
      {
        user: email,
        pass: password,
        appversion: '5.3.1330',
      }
    );

    const authCookie = extractAuthCookie(setCookies);
    if (!authCookie) {
      throw new MelviewUnavailableError(
        'AC service login failed: authentication cookie missing.',
        502
      );
    }

    if (
      typeof data.error === 'string' &&
      data.error &&
      data.error.toLowerCase() !== 'ok'
    ) {
      throw new MelviewUnavailableError(
        'AC service login returned an error.',
        502
      );
    }

    cachedAuthCookie = {
      value: authCookie,
      expiresAt: nowImpl() + AUTH_COOKIE_TTL_MS,
    };

    return authCookie;
  }

  async function getAuthCookie(forceRefresh = false): Promise<string> {
    if (
      !forceRefresh &&
      cachedAuthCookie &&
      cachedAuthCookie.expiresAt > nowImpl()
    ) {
      return cachedAuthCookie.value;
    }
    return login();
  }

  async function withAuthRetry<T>(
    operation: (authCookie: string) => Promise<T>
  ): Promise<T> {
    const cookie = await getAuthCookie(false);
    try {
      return await operation(cookie);
    } catch (err) {
      if (err instanceof MelviewAuthExpiredError) {
        cachedAuthCookie = null;
        const freshCookie = await getAuthCookie(true);
        try {
          return await operation(freshCookie);
        } catch (retryErr) {
          if (retryErr instanceof MelviewAuthExpiredError) {
            throw new MelviewUnavailableError(
              'AC service session could not be established.',
              502
            );
          }
          throw retryErr;
        }
      }
      throw err;
    }
  }

  async function fetchRooms(authCookie: string): Promise<NormalizedRoomUnit[]> {
    const { data } = await postJson<RawBuilding[] | Record<string, unknown>>(
      '/rooms.aspx',
      {},
      authCookie
    );

    if (!Array.isArray(data)) {
      throw new MelviewAuthExpiredError(
        'Unexpected rooms.aspx payload shape (expected array).'
      );
    }

    const units: NormalizedRoomUnit[] = [];
    for (const building of data) {
      const buildingId = String(building.buildingid ?? '');
      const buildingName = String(building.building ?? 'Home');
      const buildingUnits = Array.isArray(building.units) ? building.units : [];

      for (const unit of buildingUnits) {
        const unitId = String(unit.unitid ?? unit.id ?? '');
        if (!unitId) continue;
        const roomName = String(unit.room ?? unit.name ?? `Unit ${unitId}`);
        units.push({
          buildingId,
          buildingName,
          unitId,
          roomName,
          roomSummary: unit,
        });
      }
    }

    return units;
  }

  async function fetchUnitStatus(
    authCookie: string,
    unitId: string,
    timeoutMs: number = REQUEST_TIMEOUT_MS
  ): Promise<RawUnitStatus> {
    const { data } = await postJson<RawUnitStatus>(
      '/unitcommand.aspx',
      { unitid: unitId, v: 2 },
      authCookie,
      timeoutMs
    );
    return data;
  }

  async function fetchUnitCapabilities(
    authCookie: string,
    unitId: string
  ): Promise<RawUnitCapabilities> {
    const { data } = await postJson<RawUnitCapabilities>(
      '/unitcapabilities.aspx',
      { unitid: unitId },
      authCookie
    );
    return data;
  }

  async function fetchFreshUnits(): Promise<UnitSnapshot[]> {
    return withAuthRetry(async (authCookie) => {
      const rooms = await fetchRooms(authCookie);
      const snapshots: UnitSnapshot[] = [];

      for (const room of rooms) {
        const rawStatus = await fetchUnitStatus(authCookie, room.unitId);
        const rawCaps = await fetchUnitCapabilities(authCookie, room.unitId);
        const capabilities = normalizeCapabilities(rawCaps);
        const { status, connectionState } = normalizeStatus(
          rawStatus,
          room.roomSummary
        );

        unitMetadataById.set(room.unitId, {
          buildingId: room.buildingId,
          buildingName: room.buildingName,
          roomName: room.roomName,
          capabilities,
        });

        snapshots.push({
          id: room.unitId,
          buildingId: room.buildingId,
          buildingName: room.buildingName,
          roomName: room.roomName,
          connectionState,
          status,
          capabilities,
        });
      }

      return snapshots;
    });
  }

  function buildSnapshotFromRawStatus(
    unitId: string,
    rawStatus: RawUnitStatus
  ): UnitSnapshot {
    const meta = unitMetadataById.get(unitId);
    const { status, connectionState } = normalizeStatus(rawStatus);
    return {
      id: unitId,
      buildingId: meta?.buildingId ?? '',
      buildingName: meta?.buildingName ?? 'Home',
      roomName: meta?.roomName ?? `Unit ${unitId}`,
      connectionState,
      status,
      capabilities: meta?.capabilities ?? normalizeCapabilities(null),
    };
  }

  function invalidateUnitsCache(): void {
    unitsCache = null;
  }

  function clearAllState(): void {
    cachedAuthCookie = null;
    unitsCache = null;
    inFlightUnitsFetch = null;
    unitMetadataById.clear();
  }

  async function getUnits(
    getOptions: { bypassCache?: boolean } = {}
  ): Promise<UnitsResult> {
    const bypassCache = Boolean(getOptions.bypassCache);
    const now = nowImpl();

    if (!bypassCache && unitsCache && unitsCache.expiresAt > now) {
      return {
        units: unitsCache.units,
        fetchedAt: new Date(unitsCache.fetchedAtMs).toISOString(),
        cached: true,
        ttlSeconds: Math.round(ttlMs / 1000),
        connectionState: 'connected',
      };
    }

    if (!inFlightUnitsFetch) {
      inFlightUnitsFetch = fetchFreshUnits().finally(() => {
        inFlightUnitsFetch = null;
      });
    }

    const units = await inFlightUnitsFetch;
    const fetchedAtMs = nowImpl();
    unitsCache = {
      units,
      fetchedAtMs,
      expiresAt: fetchedAtMs + ttlMs,
    };

    return {
      units,
      fetchedAt: new Date(fetchedAtMs).toISOString(),
      cached: false,
      ttlSeconds: Math.round(ttlMs / 1000),
      connectionState: 'connected',
    };
  }

  async function sendCommandAndConfirm(
    unitId: string,
    input: UnitCommandInput
  ): Promise<CommandResult> {
    const trimmedUnitId = unitId.trim();
    if (!trimmedUnitId) {
      throw new InvalidCommandError('Unit ID is required.');
    }

    const { tokens, commandString } = buildMelviewCommands(input);
    const startedAt = nowImpl();

    // Send the command first, then always clear cached unit state.
    let lastSnapshot: UnitSnapshot | null = null;

    try {
      const sendResponse = await withAuthRetry(async (authCookie) => {
        const { data } = await postJson<RawUnitStatus>(
          '/unitcommand.aspx',
          {
            unitid: trimmedUnitId,
            v: 2,
            commands: commandString,
          },
          authCookie,
          Math.min(REQUEST_TIMEOUT_MS, confirmWindowMs)
        );
        return data;
      });

      if (sendResponse && Object.keys(sendResponse).length > 0) {
        lastSnapshot = buildSnapshotFromRawStatus(trimmedUnitId, sendResponse);
      }
    } finally {
      invalidateUnitsCache();
    }

    // Poll until the unit confirms the requested state or the 5s window expires.
    try {
      for (const intervalMs of pollIntervalsMs) {
        const elapsed = nowImpl() - startedAt;
        const remaining = confirmWindowMs - elapsed;
        if (remaining <= 0) {
          break;
        }

        const waitMs = Math.min(intervalMs, remaining);
        if (waitMs > 0) {
          await sleepImpl(waitMs);
        }

        const afterSleepRemaining = confirmWindowMs - (nowImpl() - startedAt);
        if (afterSleepRemaining <= 0) {
          break;
        }

        let observedRaw: RawUnitStatus;
        try {
          observedRaw = await withAuthRetry((authCookie) =>
            fetchUnitStatus(authCookie, trimmedUnitId, afterSleepRemaining)
          );
        } catch (err) {
          if (err instanceof MelviewUnavailableError && err.statusCode === 504) {
            // Confirmation poll itself hit the 5s deadline.
            break;
          }
          throw err;
        }

        lastSnapshot = buildSnapshotFromRawStatus(trimmedUnitId, observedRaw);
        if (doesStatusMatchCommand(lastSnapshot.status, input)) {
          return {
            confirmed: true,
            timedOut: false,
            unit: lastSnapshot,
            commandTokens: tokens,
          };
        }
      }

      return {
        confirmed: false,
        timedOut: true,
        unit: lastSnapshot,
        commandTokens: tokens,
      };
    } finally {
      invalidateUnitsCache();
    }
  }

  return {
    getUnits,
    sendCommandAndConfirm,
    invalidateUnitsCache,
    clearAllState,
  };
}

const globalForMelview = globalThis as unknown as {
  __melviewClient?: MelviewClient;
};

export function getMelviewClient(): MelviewClient {
  if (!globalForMelview.__melviewClient) {
    globalForMelview.__melviewClient = createMelviewClient();
  }
  return globalForMelview.__melviewClient;
}

export function setMelviewClientForTests(client: MelviewClient | null): void {
  if (client === null) {
    delete globalForMelview.__melviewClient;
  } else {
    globalForMelview.__melviewClient = client;
  }
}
