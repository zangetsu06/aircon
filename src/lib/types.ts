export type UnitMode = 'heat' | 'dry' | 'cool' | 'fan' | 'auto';

export type ConnectionState =
  | 'connected'
  | 'unit_unreachable'
  | 'melview_unavailable';

export type DisplayConnectionState = ConnectionState | 'syncing';

export interface UnitStatus {
  power: boolean;
  standby: boolean;
  indoorTemp: number | null;
  outdoorTemp: number | null;
  setpoint: number | null;
  mode: UnitMode | null;
  modeCode: number | null;
  fan: number | null;
  vaneVertical: number | null;
  vaneHorizontal: number | null;
  fault: string | null;
}

export interface UnitCapabilities {
  tempStep: 0.5 | 1;
  minTemp: number;
  maxTemp: number;
  tempBoundsByMode: Record<string, { min: number; max: number }>;
  modes: UnitMode[];
  fanStages: number | null;
  hasVaneVertical: boolean;
  hasVaneHorizontal: boolean;
  hasVaneAuto: boolean;
  coolOnly: boolean;
}

export interface UnitSnapshot {
  id: string;
  buildingId: string;
  buildingName: string;
  roomName: string;
  connectionState: 'connected' | 'unit_unreachable';
  status: UnitStatus;
  capabilities: UnitCapabilities;
}

export interface UnitsResult {
  units: UnitSnapshot[];
  fetchedAt: string;
  cached: boolean;
  ttlSeconds: number;
  connectionState: 'connected';
}

export interface UnitCommandInput {
  power?: boolean;
  setpoint?: number;
  mode?: UnitMode;
  fan?: number;
  vaneVertical?: number;
  vaneHorizontal?: number;
}

export interface CommandResult {
  confirmed: boolean;
  timedOut: boolean;
  unit: UnitSnapshot | null;
  commandTokens: string[];
}

export interface AuthStatusResponse {
  authenticated: boolean;
  error?: string;
}

export interface UnitsErrorResponse {
  error: string;
  connectionState?: ConnectionState;
}

export interface CommandSuccessResponse {
  confirmed: true;
  unit: UnitSnapshot | null;
}

export interface CommandErrorResponse {
  confirmed: false;
  timedOut?: boolean;
  error: string;
  lastConfirmedUnit?: UnitSnapshot | null;
  connectionState?: ConnectionState;
}
