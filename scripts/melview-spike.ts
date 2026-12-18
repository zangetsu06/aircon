import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const DEFAULT_BASE_URL = 'https://api.melview.net/api';
const REQUEST_TIMEOUT_MS = 10_000;
const CONFIRM_WINDOW_MS = 5_000;
const CONFIRM_POLL_INTERVALS_MS = [1_500, 1_500, 1_500] as const;

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

const MODE_LABELS: Record<string, string> = {
  '1': 'Heat',
  '2': 'Dry',
  '3': 'Cool',
  '7': 'Fan',
  '8': 'Auto',
};

const FAN_LABELS: Record<string, string> = {
  '0': 'Auto',
  '1': 'Quiet/Low',
  '2': 'Low',
  '3': 'Medium',
  '5': 'High',
  '6': 'Super High',
};

const SENSITIVE_KEY_PATTERN =
  /pass|token|auth|cookie|secret|email|user|localip/i;

interface CliOptions {
  dryRun: boolean;
  apply: boolean;
  unit?: string;
  delta?: number;
  restore: boolean;
  raw: boolean;
  baseUrl: string;
  help: boolean;
}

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

interface NormalizedUnit {
  buildingId: string;
  buildingName: string;
  unitId: string;
  roomName: string;
  roomSummary: RawRoomUnit;
}

interface UnitStatusResponse {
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
  fault?: string;
  error?: string;
  [key: string]: unknown;
}

interface MaxTempEntry {
  min?: number | string;
  max?: number | string;
  [key: string]: unknown;
}

interface UnitCapabilitiesResponse {
  halfdeg?: number | string | boolean;
  min?: number | string;
  max?: number | string;
  maxtemps?: Record<string, MaxTempEntry>;
  fanstage?: number | string;
  hasairdir?: number | string | boolean;
  hasairauto?: number | string | boolean;
  hasdrymode?: number | string | boolean;
  hasautomode?: number | string | boolean;
  hascoolonly?: number | string | boolean;
  error?: string;
  [key: string]: unknown;
}

function printUsage(): void {
  console.log(`Usage: node scripts/melview-spike.ts [options]

Reads MELVIEW_EMAIL and MELVIEW_PASSWORD from .env.local (or environment)
and inspects all units on the AU/NZ MELView API in read-only mode by default.

Options:
  --dry-run           Read-only mode (default unless --apply is passed)
  --apply             Send a test setpoint command (TS<temp>) and verify ACK
  --unit <unitid>     Target unit ID for --apply (auto-selected if only 1 unit)
  --delta <number>    Setpoint offset in °C for --apply (default: +1, or -1 at max)
  --restore           Restore original setpoint after --apply confirms
  --raw               Print sanitized raw JSON payloads
  --base-url <url>    Override API base URL (default: ${DEFAULT_BASE_URL})
  -h, --help          Show this help message
`);
}

function parseCliArgs(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      'dry-run': { type: 'boolean', default: false },
      apply: { type: 'boolean', default: false },
      unit: { type: 'string' },
      delta: { type: 'string' },
      restore: { type: 'boolean', default: false },
      raw: { type: 'boolean', default: false },
      'base-url': { type: 'string', default: DEFAULT_BASE_URL },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const dryRun = Boolean(values['dry-run']);
  const apply = Boolean(values.apply);

  if (dryRun && apply) {
    throw new Error('Cannot combine --dry-run and --apply.');
  }

  let delta: number | undefined;
  if (values.delta !== undefined) {
    const parsed = Number(values.delta);
    if (!Number.isFinite(parsed) || parsed === 0) {
      throw new Error('--delta must be a non-zero finite number (e.g. 1 or -1).');
    }
    delta = parsed;
  }

  const baseUrl = String(values['base-url'] || DEFAULT_BASE_URL).replace(
    /\/+$/,
    ''
  );

  return {
    dryRun,
    apply,
    unit: values.unit?.trim() || undefined,
    delta,
    restore: Boolean(values.restore),
    raw: Boolean(values.raw),
    baseUrl,
    help: Boolean(values.help),
  };
}

function loadLocalEnv(): void {
  const cwdEnv = path.resolve(process.cwd(), '.env.local');
  const scriptDir = import.meta.dirname;
  const repoEnv = scriptDir
    ? path.resolve(scriptDir, '..', '.env.local')
    : cwdEnv;

  const target = existsSync(cwdEnv)
    ? cwdEnv
    : existsSync(repoEnv)
      ? repoEnv
      : null;

  if (!target) {
    return;
  }

  try {
    if (typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(target);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to load .env.local: ${msg}`);
  }
}

function getCredentials(): { email: string; password: string } {
  const email = process.env.MELVIEW_EMAIL?.trim() ?? '';
  const password = process.env.MELVIEW_PASSWORD ?? '';
  const missing: string[] = [];

  if (!email) missing.push('MELVIEW_EMAIL');
  if (!password) missing.push('MELVIEW_PASSWORD');

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. Configure them in .env.local.`
    );
  }

  return { email, password };
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = sanitizeValue(val);
      }
    }
    return output;
  }
  return value;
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

async function postJson<T>(
  url: string,
  body: unknown,
  authCookie?: string
): Promise<{ status: number; data: T; setCookies: string[] }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(authCookie),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie') as string]
        : [];

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `HTTP ${res.status} from ${new URL(url).pathname}: ${text.slice(0, 200) || res.statusText}`
    );
  }

  let data: T;
  try {
    data = (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new Error(
      `Non-JSON response from ${new URL(url).pathname} (HTTP ${res.status}): ${text.slice(0, 200)}`
    );
  }

  return { status: res.status, data, setCookies };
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

async function login(
  baseUrl: string,
  email: string,
  password: string
): Promise<string> {
  const { data, setCookies } = await postJson<Record<string, unknown>>(
    `${baseUrl}/login.aspx`,
    {
      user: email,
      pass: password,
      appversion: '5.3.1330',
    }
  );

  const authCookie = extractAuthCookie(setCookies);
  if (!authCookie) {
    const errDetail =
      typeof data.error === 'string' && data.error ? ` (${data.error})` : '';
    throw new Error(
      `MELView login failed: no auth cookie returned${errDetail}.`
    );
  }

  if (
    typeof data.error === 'string' &&
    data.error &&
    data.error.toLowerCase() !== 'ok'
  ) {
    throw new Error(`MELView login returned error: ${data.error}`);
  }

  return authCookie;
}

async function fetchRooms(
  baseUrl: string,
  authCookie: string
): Promise<{ units: NormalizedUnit[]; raw: unknown }> {
  const { data } = await postJson<RawBuilding[] | Record<string, unknown>>(
    `${baseUrl}/rooms.aspx`,
    {},
    authCookie
  );

  if (!Array.isArray(data)) {
    throw new Error(
      `Unexpected rooms.aspx response shape (expected array, got ${typeof data}).`
    );
  }

  const units: NormalizedUnit[] = [];
  for (const building of data) {
    const buildingId = String(building.buildingid ?? '');
    const buildingName = String(building.building ?? 'Unknown Building');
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

  return { units, raw: data };
}

async function fetchUnitStatus(
  baseUrl: string,
  authCookie: string,
  unitId: string
): Promise<UnitStatusResponse> {
  const { data } = await postJson<UnitStatusResponse>(
    `${baseUrl}/unitcommand.aspx`,
    { unitid: unitId, v: 2 },
    authCookie
  );
  return data;
}

async function fetchUnitCapabilities(
  baseUrl: string,
  authCookie: string,
  unitId: string
): Promise<UnitCapabilitiesResponse> {
  const { data } = await postJson<UnitCapabilitiesResponse>(
    `${baseUrl}/unitcapabilities.aspx`,
    { unitid: unitId },
    authCookie
  );
  return data;
}

async function sendUnitCommand(
  baseUrl: string,
  authCookie: string,
  unitId: string,
  command: string
): Promise<UnitStatusResponse> {
  const { data } = await postJson<UnitStatusResponse>(
    `${baseUrl}/unitcommand.aspx`,
    { unitid: unitId, v: 2, commands: command },
    authCookie
  );
  return data;
}

function isTruthyFlag(val: unknown): boolean {
  return val === 1 || val === '1' || val === true;
}

function formatPower(power: unknown, standby: unknown): string {
  const on = isTruthyFlag(power);
  const off = power === 0 || power === '0' || power === false;
  const base = on ? 'On' : off ? 'Off' : `Unknown (${String(power)})`;
  return isTruthyFlag(standby) ? `${base} (Standby)` : base;
}

function formatMode(mode: unknown): string {
  const key = String(mode ?? '');
  return MODE_LABELS[key] ? `${MODE_LABELS[key]} (${key})` : `Unknown (${key})`;
}

function formatFan(fan: unknown): string {
  const key = String(fan ?? '');
  return FAN_LABELS[key] ? `${FAN_LABELS[key]} (${key})` : `Level ${key}`;
}

function formatTemp(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'N/A';
  return `${value}°C`;
}

function getTempStep(caps: UnitCapabilitiesResponse): number {
  return isTruthyFlag(caps.halfdeg) ? 0.5 : 1;
}

function getTempBounds(
  caps: UnitCapabilitiesResponse,
  mode: unknown
): { min: number; max: number } {
  const modeKey = String(mode ?? '');
  const modeEntry = caps.maxtemps?.[modeKey];
  const minRaw = modeEntry?.min ?? caps.min;
  const maxRaw = modeEntry?.max ?? caps.max;
  const min = Number(minRaw);
  const max = Number(maxRaw);

  return {
    min: Number.isFinite(min) ? min : 16,
    max: Number.isFinite(max) ? max : 31,
  };
}

function formatCapabilitiesSummary(caps: UnitCapabilitiesResponse): string {
  const step = `${getTempStep(caps)}°C`;
  const bounds = getTempBounds(caps, undefined);
  const modes: string[] = ['Cool', 'Heat', 'Fan'];
  if (isTruthyFlag(caps.hasdrymode)) modes.push('Dry');
  if (isTruthyFlag(caps.hasautomode)) modes.push('Auto');
  if (isTruthyFlag(caps.hascoolonly)) {
    return `step=${step}, range=${bounds.min}-${bounds.max}°C, coolOnly=true, fanStages=${caps.fanstage ?? '?'}, vane=${isTruthyFlag(caps.hasairdir) ? 'yes' : 'no'}, vaneAuto=${isTruthyFlag(caps.hasairauto) ? 'yes' : 'no'}`;
  }
  return `step=${step}, range=${bounds.min}-${bounds.max}°C, fanStages=${caps.fanstage ?? '?'}, modes=[${modes.join(', ')}], vane=${isTruthyFlag(caps.hasairdir) ? 'yes' : 'no'}, vaneAuto=${isTruthyFlag(caps.hasairauto) ? 'yes' : 'no'}`;
}

function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}

async function confirmSetpoint(
  baseUrl: string,
  authCookie: string,
  unitId: string,
  targetTemp: number
): Promise<{ confirmed: boolean; lastStatus: UnitStatusResponse | null }> {
  const startedAt = Date.now();
  let lastStatus: UnitStatusResponse | null = null;

  for (const waitMs of CONFIRM_POLL_INTERVALS_MS) {
    if (Date.now() - startedAt + waitMs > CONFIRM_WINDOW_MS) {
      break;
    }
    await delay(waitMs);
    lastStatus = await fetchUnitStatus(baseUrl, authCookie, unitId);
    const actual = Number(lastStatus.settemp);
    if (Number.isFinite(actual) && Math.abs(actual - targetTemp) < 0.01) {
      return { confirmed: true, lastStatus };
    }
  }

  return { confirmed: false, lastStatus };
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  loadLocalEnv();
  const { email, password } = getCredentials();

  console.log(`Authenticating with MELView (${options.baseUrl})...`);
  const authCookie = await login(options.baseUrl, email, password);
  console.log('Authenticated successfully.\n');

  const { units, raw: rawRooms } = await fetchRooms(options.baseUrl, authCookie);
  if (options.raw) {
    console.log('--- RAW rooms.aspx (sanitized) ---');
    console.log(JSON.stringify(sanitizeValue(rawRooms), null, 2));
    console.log('');
  }

  if (units.length === 0) {
    console.log('No units found on this MELView account.');
    return;
  }

  const unitDetails: Array<{
    unit: NormalizedUnit;
    status: UnitStatusResponse;
    caps: UnitCapabilitiesResponse;
  }> = [];

  for (const unit of units) {
    const status = await fetchUnitStatus(
      options.baseUrl,
      authCookie,
      unit.unitId
    );
    const caps = await fetchUnitCapabilities(
      options.baseUrl,
      authCookie,
      unit.unitId
    );
    unitDetails.push({ unit, status, caps });

    const power = formatPower(
      status.power ?? unit.roomSummary.power,
      status.standby
    );
    const roomTemp = status.roomtemp ?? unit.roomSummary.roomtemp;
    const setTemp = status.settemp ?? unit.roomSummary.settemp;
    const mode = status.setmode ?? unit.roomSummary.setmode;
    const fan = status.setfan ?? unit.roomSummary.setfan;

    console.log(
      `[${unit.unitId}] ${unit.roomName} (${unit.buildingName})`
    );
    console.log(`  Power       : ${power}`);
    console.log(`  Indoor Temp : ${formatTemp(roomTemp)}`);
    console.log(`  Setpoint    : ${formatTemp(setTemp)}`);
    console.log(`  Mode        : ${formatMode(mode)}`);
    console.log(`  Fan Speed   : ${formatFan(fan)}`);
    console.log(
      `  Vane        : airdir=${status.airdir ?? 'N/A'}, airdirh=${status.airdirh ?? 'N/A'}`
    );
    console.log(`  Capabilities: ${formatCapabilitiesSummary(caps)}`);
    if (status.fault || (status.error && status.error !== 'ok')) {
      console.log(
        `  Diagnostics : fault="${status.fault ?? ''}", error="${status.error ?? ''}"`
      );
    }
    console.log('');

    if (options.raw) {
      console.log(`--- RAW unitcommand.aspx [${unit.unitId}] (sanitized) ---`);
      console.log(JSON.stringify(sanitizeValue(status), null, 2));
      console.log(
        `--- RAW unitcapabilities.aspx [${unit.unitId}] (sanitized) ---`
      );
      console.log(JSON.stringify(sanitizeValue(caps), null, 2));
      console.log('');
    }
  }

  if (!options.apply) {
    const exampleId = unitDetails[0]?.unit.unitId ?? '<unitId>';
    console.log(
      `Read-only dry-run complete (no commands sent). To test a live setpoint change with auto-restore, run:`
    );
    console.log(
      `  node scripts/melview-spike.ts --apply --unit ${exampleId} --restore`
    );
    return;
  }

  let selected = unitDetails[0];
  if (options.unit) {
    const found = unitDetails.find((entry) => entry.unit.unitId === options.unit);
    if (!found) {
      throw new Error(
        `Unit ID "${options.unit}" not found. Available unit IDs: ${unitDetails
          .map((d) => d.unit.unitId)
          .join(', ')}`
      );
    }
    selected = found;
  } else if (unitDetails.length > 1) {
    throw new Error(
      `Multiple units found (${unitDetails
        .map((d) => `${d.unit.unitId}:${d.unit.roomName}`)
        .join(', ')}). Pass --unit <unitid> to select one.`
    );
  }

  const currentTemp = Number(
    selected.status.settemp ?? selected.unit.roomSummary.settemp
  );
  if (!Number.isFinite(currentTemp)) {
    throw new Error(
      `Unit ${selected.unit.unitId} has non-numeric current setpoint.`
    );
  }

  const step = getTempStep(selected.caps);
  const { min, max } = getTempBounds(selected.caps, selected.status.setmode);
  const delta = options.delta ?? (currentTemp + 1 > max ? -1 : 1);
  const rawTarget = roundToStep(currentTemp + delta, step);
  const targetTemp = Math.min(max, Math.max(min, rawTarget));

  if (targetTemp === currentTemp) {
    throw new Error(
      `Calculated target setpoint (${targetTemp}°C) equals current setpoint (${currentTemp}°C) within bounds [${min}, ${max}].`
    );
  }

  const command = `TS${targetTemp}`;
  console.log(
    `Applying test command "${command}" to unit ${selected.unit.unitId} (${selected.unit.roomName}): ${currentTemp}°C -> ${targetTemp}°C...`
  );
  await sendUnitCommand(
    options.baseUrl,
    authCookie,
    selected.unit.unitId,
    command
  );

  const check = await confirmSetpoint(
    options.baseUrl,
    authCookie,
    selected.unit.unitId,
    targetTemp
  );

  if (!check.confirmed) {
    const observed = check.lastStatus?.settemp ?? 'unknown';
    throw new Error(
      `Command ACK timed out after 5s: expected ${targetTemp}°C, observed ${observed}°C.`
    );
  }

  console.log(
    `Confirmed: unit ${selected.unit.unitId} setpoint is now ${check.lastStatus?.settemp}°C.`
  );

  if (options.restore) {
    const restoreCmd = `TS${currentTemp}`;
    console.log(`Restoring original setpoint (${restoreCmd})...`);
    await sendUnitCommand(
      options.baseUrl,
      authCookie,
      selected.unit.unitId,
      restoreCmd
    );
    const restoreCheck = await confirmSetpoint(
      options.baseUrl,
      authCookie,
      selected.unit.unitId,
      currentTemp
    );
    if (!restoreCheck.confirmed) {
      throw new Error(
        `Restore ACK timed out after 5s: expected ${currentTemp}°C, observed ${restoreCheck.lastStatus?.settemp ?? 'unknown'}°C.`
      );
    }
    console.log(
      `Restored: unit ${selected.unit.unitId} setpoint is back to ${restoreCheck.lastStatus?.settemp}°C.`
    );
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
