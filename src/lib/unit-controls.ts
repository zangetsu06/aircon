import type {
  DisplayConnectionState,
  UnitCapabilities,
  UnitCommandInput,
  UnitMode,
  UnitSnapshot,
} from '@/lib/types';

export interface FanOption {
  value: number;
  label: string;
  shortLabel: string;
}

export interface VaneOption {
  value: number;
  label: string;
  shortLabel: string;
}

export interface ConnectionBadgeMeta {
  state: DisplayConnectionState;
  label: string;
  helperText?: string;
}

export const MODE_LABELS: Record<UnitMode, string> = {
  cool: 'Cool',
  heat: 'Heat',
  dry: 'Dry',
  fan: 'Fan',
  auto: 'Auto',
};

const FAN_LABEL_MAP: Record<number, { label: string; shortLabel: string }> = {
  0: { label: 'Auto', shortLabel: 'Auto' },
  1: { label: 'Quiet', shortLabel: 'Quiet' },
  2: { label: 'Low', shortLabel: 'Low' },
  3: { label: 'Medium', shortLabel: 'Med' },
  4: { label: 'Med-High', shortLabel: 'Med+' },
  5: { label: 'High', shortLabel: 'High' },
  6: { label: 'Super High', shortLabel: 'Max' },
};

const VANE_LABEL_MAP: Record<number, { label: string; shortLabel: string }> = {
  0: { label: 'Auto', shortLabel: 'Auto' },
  1: { label: 'Highest', shortLabel: 'Highest' },
  2: { label: 'High', shortLabel: 'High' },
  3: { label: 'Middle', shortLabel: 'Middle' },
  4: { label: 'Low', shortLabel: 'Low' },
  5: { label: 'Lowest', shortLabel: 'Lowest' },
  7: { label: 'Swing', shortLabel: 'Swing' },
};

const HORIZONTAL_VANE_LABEL_MAP: Record<
  number,
  { label: string; shortLabel: string }
> = {
  0: { label: 'Auto', shortLabel: 'Auto' },
  1: { label: 'Far Left', shortLabel: 'Far Left' },
  2: { label: 'Left', shortLabel: 'Left' },
  3: { label: 'Center', shortLabel: 'Center' },
  4: { label: 'Right', shortLabel: 'Right' },
  5: { label: 'Far Right', shortLabel: 'Far Right' },
  8: { label: 'Wide', shortLabel: 'Wide' },
  12: { label: 'Swing', shortLabel: 'Swing' },
};

export function getTempBounds(
  capabilities: UnitCapabilities,
  mode: UnitMode | null
): { min: number; max: number } {
  if (mode && capabilities.tempBoundsByMode[mode]) {
    return capabilities.tempBoundsByMode[mode];
  }
  return {
    min: capabilities.minTemp,
    max: capabilities.maxTemp,
  };
}

export function snapTemperature(
  value: number,
  step: 0.5 | 1,
  bounds: { min: number; max: number }
): number {
  const clamped = Math.min(bounds.max, Math.max(bounds.min, value));
  if (step === 0.5) {
    return Math.round(clamped * 2) / 2;
  }
  return Math.round(clamped);
}

export function computeSteppedSetpoint(
  currentSetpoint: number | null,
  direction: -1 | 1,
  capabilities: UnitCapabilities,
  mode: UnitMode | null
): number | null {
  if (currentSetpoint === null) {
    return null;
  }
  const bounds = getTempBounds(capabilities, mode);
  const next = currentSetpoint + direction * capabilities.tempStep;
  const snapped = snapTemperature(next, capabilities.tempStep, bounds);
  return Math.abs(snapped - currentSetpoint) < 0.01 ? null : snapped;
}

export function formatTemperature(
  value: number | null,
  step?: 0.5 | 1
): string {
  if (value === null || !Number.isFinite(value)) {
    return '--';
  }
  if (step === 0.5 || !Number.isInteger(value)) {
    return value.toFixed(1);
  }
  return String(Math.round(value));
}

export function getSupportedFanOptions(
  capabilities: UnitCapabilities,
  currentFan: number | null
): FanOption[] {
  const stages = capabilities.fanStages;
  let values: number[];

  if (stages !== null && stages <= 3) {
    values = [0, 1, 3, 5];
  } else if (stages === 4) {
    values = [0, 1, 2, 3, 5];
  } else if (stages !== null && stages >= 5) {
    values = [0, 1, 2, 3, 5, 6];
  } else {
    values = [0, 1, 3, 5];
  }

  if (currentFan !== null && !values.includes(currentFan)) {
    values = [...values, currentFan].sort((a, b) => a - b);
  }

  return values.map((value) => {
    const fallback = { label: `Speed ${value}`, shortLabel: `S${value}` };
    if (value === 1 && (stages === null || stages <= 3)) {
      return { value, label: 'Quiet / Low', shortLabel: 'Low' };
    }
    const meta = FAN_LABEL_MAP[value] ?? fallback;
    return { value, label: meta.label, shortLabel: meta.shortLabel };
  });
}

export function getFanLabel(fan: number | null, fanStages: number | null): string {
  if (fan === null) return 'Unknown';
  if (fan === 1 && (fanStages === null || fanStages <= 3)) {
    return 'Quiet / Low';
  }
  return FAN_LABEL_MAP[fan]?.label ?? `Speed ${fan}`;
}

export function getSupportedVaneOptions(
  capabilities: UnitCapabilities,
  currentVane: number | null
): VaneOption[] {
  if (!capabilities.hasVaneVertical) {
    return [];
  }

  const values: number[] = [];
  if (capabilities.hasVaneAuto) {
    values.push(0);
  }
  values.push(7, 1, 2, 3, 4, 5);

  if (currentVane !== null && !values.includes(currentVane)) {
    values.push(currentVane);
  }

  return values.map((value) => {
    const meta = VANE_LABEL_MAP[value] ?? {
      label: `Position ${value}`,
      shortLabel: `Pos ${value}`,
    };
    return { value, label: meta.label, shortLabel: meta.shortLabel };
  });
}

export function getVaneLabel(vane: number | null): string {
  if (vane === null) return 'Unknown';
  return VANE_LABEL_MAP[vane]?.label ?? `Pos ${vane}`;
}

export function getSupportedHorizontalVaneOptions(
  capabilities: UnitCapabilities,
  currentVane: number | null
): VaneOption[] {
  if (!capabilities.hasVaneHorizontal) {
    return [];
  }

  const values: number[] = [];
  if (capabilities.hasVaneAuto) {
    values.push(0);
  }
  values.push(12, 8, 1, 2, 3, 4, 5);

  if (currentVane !== null && !values.includes(currentVane)) {
    values.push(currentVane);
  }

  return values.map((value) => {
    const meta = HORIZONTAL_VANE_LABEL_MAP[value] ?? {
      label: `Position ${value}`,
      shortLabel: `Pos ${value}`,
    };
    return { value, label: meta.label, shortLabel: meta.shortLabel };
  });
}

export function getHorizontalVaneLabel(vane: number | null): string {
  if (vane === null) return 'Unknown';
  return HORIZONTAL_VANE_LABEL_MAP[vane]?.label ?? `Pos ${vane}`;
}

export function resolveDisplayConnectionState(options: {
  unitConnectionState: UnitSnapshot['connectionState'];
  isSyncing: boolean;
  isMelviewUnavailable: boolean;
}): ConnectionBadgeMeta {
  if (options.isSyncing) {
    return {
      state: 'syncing',
      label: 'Syncing...',
    };
  }
  if (options.isMelviewUnavailable) {
    return {
      state: 'melview_unavailable',
      label: 'Unavailable',
      helperText: 'Service auth, rate limit, or upstream outage.',
    };
  }
  if (options.unitConnectionState === 'unit_unreachable') {
    return {
      state: 'unit_unreachable',
      label: 'Unit Unreachable',
      helperText: 'Check indoor unit power or Wi-Fi adapter.',
    };
  }
  return {
    state: 'connected',
    label: 'Connected',
  };
}

export function describeCommand(command: UnitCommandInput): string {
  const parts: string[] = [];
  if (command.power !== undefined) {
    parts.push(command.power ? 'Power On' : 'Power Off');
  }
  if (command.mode !== undefined) {
    parts.push(MODE_LABELS[command.mode]);
  }
  if (command.setpoint !== undefined) {
    parts.push(`${formatTemperature(command.setpoint)}°C`);
  }
  if (command.fan !== undefined) {
    parts.push(`Fan ${FAN_LABEL_MAP[command.fan]?.shortLabel ?? command.fan}`);
  }
  if (command.vaneVertical !== undefined) {
    parts.push(`Up/Down ${VANE_LABEL_MAP[command.vaneVertical]?.shortLabel ?? command.vaneVertical}`);
  }
  if (command.vaneHorizontal !== undefined) {
    parts.push(`Wide ${HORIZONTAL_VANE_LABEL_MAP[command.vaneHorizontal]?.shortLabel ?? command.vaneHorizontal}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Update unit';
}

export function formatRelativeAge(
  fetchedAtMs: number | null,
  nowMs: number
): string {
  if (fetchedAtMs === null) {
    return 'Not synced yet';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));
  if (diffSec < 3) {
    return 'Last updated just now';
  }
  if (diffSec < 60) {
    return `Last updated ${diffSec}s ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `Last updated ${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  return `Last updated ${diffHr}h ago`;
}
