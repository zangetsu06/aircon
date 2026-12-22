import type { UnitMode } from '@/lib/types';

export type UnitVisualModelId =
  | 'split-standard'
  | 'split-designer-white'
  | 'split-designer-black'
  | 'ducted-ceiling';

export interface VisualModelOption {
  id: UnitVisualModelId;
  label: string;
  shortLabel: string;
  subtitle: string;
  kind: 'split' | 'ducted';
}

export const DEFAULT_VISUAL_MODEL_ID: UnitVisualModelId = 'split-standard';
export const VISUAL_MODEL_STORAGE_KEY = 'aircon-unit-visual-models-v1';

export const VISUAL_MODEL_OPTIONS: readonly VisualModelOption[] = [
  {
    id: 'split-standard',
    label: 'Standard White Split',
    shortLabel: 'Standard Split',
    subtitle: 'AP / GL White',
    kind: 'split',
  },
  {
    id: 'split-designer-white',
    label: 'Designer Flat (White)',
    shortLabel: 'Designer White',
    subtitle: 'EF Flat White',
    kind: 'split',
  },
  {
    id: 'split-designer-black',
    label: 'Designer Flat (Black)',
    shortLabel: 'Designer Black',
    subtitle: 'EF Matte Black',
    kind: 'split',
  },
  {
    id: 'ducted-ceiling',
    label: 'Ducted Ceiling Vent',
    shortLabel: 'Ducted Vent',
    subtitle: 'Ceiling Linear Slot',
    kind: 'ducted',
  },
] as const;

const VALID_MODEL_IDS = new Set<string>(
  VISUAL_MODEL_OPTIONS.map((option) => option.id)
);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isUnitVisualModelId(value: unknown): value is UnitVisualModelId {
  return typeof value === 'string' && VALID_MODEL_IDS.has(value);
}

function getBrowserStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readUnitVisualModel(
  unitId: string,
  storage?: StorageLike
): UnitVisualModelId {
  const store = getBrowserStorage(storage);
  if (!store) return DEFAULT_VISUAL_MODEL_ID;

  try {
    const raw = store.getItem(VISUAL_MODEL_STORAGE_KEY);
    if (!raw) return DEFAULT_VISUAL_MODEL_ID;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_VISUAL_MODEL_ID;
    }
    const candidate = (parsed as Record<string, unknown>)[unitId];
    return isUnitVisualModelId(candidate) ? candidate : DEFAULT_VISUAL_MODEL_ID;
  } catch {
    return DEFAULT_VISUAL_MODEL_ID;
  }
}

export function writeUnitVisualModel(
  unitId: string,
  modelId: UnitVisualModelId,
  storage?: StorageLike
): void {
  if (!isUnitVisualModelId(modelId)) return;
  const store = getBrowserStorage(storage);
  if (!store) return;

  try {
    let existing: Record<string, UnitVisualModelId> = {};
    const raw = store.getItem(VISUAL_MODEL_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(
          parsed as Record<string, unknown>
        )) {
          if (isUnitVisualModelId(value)) {
            existing[key] = value;
          }
        }
      }
    }
    existing = { ...existing, [unitId]: modelId };
    store.setItem(VISUAL_MODEL_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota or private-mode access errors cleanly
  }
}

export interface VisualizerModePalette {
  name: string;
  primary: string;
  glow: string;
  highlight: string;
  led: string;
  stageTint: string;
}

const MODE_PALETTES: Record<UnitMode, VisualizerModePalette> = {
  cool: {
    name: 'Icy Cyan',
    primary: '#38bdf8',
    glow: '#0ea5e9',
    highlight: '#bae6fd',
    led: '#38bdf8',
    stageTint: 'rgba(56, 189, 248, 0.14)',
  },
  heat: {
    name: 'Warm Amber',
    primary: '#fb923c',
    glow: '#f97316',
    highlight: '#fed7aa',
    led: '#fb923c',
    stageTint: 'rgba(251, 146, 60, 0.14)',
  },
  dry: {
    name: 'Soft Violet',
    primary: '#a78bfa',
    glow: '#8b5cf6',
    highlight: '#ddd6fe',
    led: '#a78bfa',
    stageTint: 'rgba(167, 139, 250, 0.14)',
  },
  fan: {
    name: 'Cool Silver',
    primary: '#94a3b8',
    glow: '#64748b',
    highlight: '#e2e8f0',
    led: '#94a3b8',
    stageTint: 'rgba(148, 163, 184, 0.12)',
  },
  auto: {
    name: 'Emerald Green',
    primary: '#34d399',
    glow: '#10b981',
    highlight: '#a7f3d0',
    led: '#34d399',
    stageTint: 'rgba(52, 211, 153, 0.14)',
  },
};

const NEUTRAL_PALETTE: VisualizerModePalette = {
  name: 'Neutral',
  primary: '#94a3b8',
  glow: '#64748b',
  highlight: '#cbd5e1',
  led: '#94a3b8',
  stageTint: 'rgba(148, 163, 184, 0.08)',
};

export type AutoAirflowAction = 'cooling' | 'heating' | 'maintaining';

export const AUTO_MAINTAIN_DEADBAND_C = 0.5;

export function getVisualizerModePalette(
  mode: UnitMode | null
): VisualizerModePalette {
  if (!mode) return NEUTRAL_PALETTE;
  return MODE_PALETTES[mode] ?? NEUTRAL_PALETTE;
}

export function resolveAutoAirflowAction(
  indoorTemp: number | null | undefined,
  setpoint: number | null | undefined
): AutoAirflowAction {
  if (
    indoorTemp === null ||
    indoorTemp === undefined ||
    setpoint === null ||
    setpoint === undefined ||
    !Number.isFinite(indoorTemp) ||
    !Number.isFinite(setpoint)
  ) {
    return 'maintaining';
  }

  const delta = indoorTemp - setpoint;
  if (Math.abs(delta) <= AUTO_MAINTAIN_DEADBAND_C + 1e-9) {
    return 'maintaining';
  }
  return delta > 0 ? 'cooling' : 'heating';
}

export function getVisualizerAirflowPalette(
  mode: UnitMode | null,
  indoorTemp?: number | null,
  setpoint?: number | null
): { palette: VisualizerModePalette; autoAction: AutoAirflowAction | null } {
  if (mode !== 'auto') {
    return {
      palette: getVisualizerModePalette(mode),
      autoAction: null,
    };
  }

  const autoAction = resolveAutoAirflowAction(indoorTemp, setpoint);
  if (autoAction === 'cooling') {
    return { palette: MODE_PALETTES.cool, autoAction };
  }
  if (autoAction === 'heating') {
    return { palette: MODE_PALETTES.heat, autoAction };
  }
  return { palette: MODE_PALETTES.auto, autoAction };
}

export interface FanAirflowMetrics {
  durationSec: number;
  intensity: number;
  glowOpacity: number;
  ribbonOpacity: number;
  strokeWidth: number;
  tier: 'low' | 'medium' | 'high';
}

const FAN_METRICS_BY_STAGE: Record<number, FanAirflowMetrics> = {
  0: {
    durationSec: 2.1,
    intensity: 0.72,
    glowOpacity: 0.68,
    ribbonOpacity: 0.84,
    strokeWidth: 2.15,
    tier: 'medium',
  },
  1: {
    durationSec: 3.4,
    intensity: 0.48,
    glowOpacity: 0.5,
    ribbonOpacity: 0.68,
    strokeWidth: 1.85,
    tier: 'low',
  },
  2: {
    durationSec: 2.8,
    intensity: 0.58,
    glowOpacity: 0.58,
    ribbonOpacity: 0.76,
    strokeWidth: 2.0,
    tier: 'low',
  },
  3: {
    durationSec: 2.0,
    intensity: 0.75,
    glowOpacity: 0.72,
    ribbonOpacity: 0.86,
    strokeWidth: 2.2,
    tier: 'medium',
  },
  4: {
    durationSec: 1.55,
    intensity: 0.86,
    glowOpacity: 0.82,
    ribbonOpacity: 0.92,
    strokeWidth: 2.35,
    tier: 'high',
  },
  5: {
    durationSec: 1.25,
    intensity: 0.94,
    glowOpacity: 0.9,
    ribbonOpacity: 0.96,
    strokeWidth: 2.5,
    tier: 'high',
  },
  6: {
    durationSec: 0.95,
    intensity: 1.0,
    glowOpacity: 0.96,
    ribbonOpacity: 1.0,
    strokeWidth: 2.65,
    tier: 'high',
  },
};

export function getFanAirflowMetrics(
  fan: number | null,
  standby = false
): FanAirflowMetrics {
  const base =
    fan !== null && fan in FAN_METRICS_BY_STAGE
      ? FAN_METRICS_BY_STAGE[fan]
      : FAN_METRICS_BY_STAGE[0];

  if (!standby) {
    return base;
  }

  return {
    ...base,
    durationSec: Number((base.durationSec * 1.35).toFixed(2)),
    intensity: Number((base.intensity * 0.55).toFixed(2)),
    glowOpacity: Number((base.glowOpacity * 0.55).toFixed(2)),
    ribbonOpacity: Number((base.ribbonOpacity * 0.55).toFixed(2)),
  };
}

export interface VaneAirflowTransform {
  isSwinging: boolean;
  louverOpenDeg: number;
  louverDropPx: number;
  louverScaleY: number;
  airflowSkewDeg: number;
  airflowSpreadScale: number;
  airflowDepthScale: number;
  positionLabel: string;
}

export function getVaneAirflowTransform(
  vaneVertical: number | null,
  power: boolean
): VaneAirflowTransform {
  if (!power) {
    return {
      isSwinging: false,
      louverOpenDeg: 0,
      louverDropPx: 0,
      louverScaleY: 0.3,
      airflowSkewDeg: 0,
      airflowSpreadScale: 0.88,
      airflowDepthScale: 0.55,
      positionLabel: 'Closed',
    };
  }

  switch (vaneVertical) {
    case 7:
      return {
        isSwinging: true,
        louverOpenDeg: 42,
        louverDropPx: 5.5,
        louverScaleY: 1,
        airflowSkewDeg: 0,
        airflowSpreadScale: 1.04,
        airflowDepthScale: 1,
        positionLabel: 'Swing',
      };
    case 1:
      return {
        isSwinging: false,
        louverOpenDeg: 22,
        louverDropPx: 3.2,
        louverScaleY: 0.72,
        airflowSkewDeg: 5,
        airflowSpreadScale: 1.14,
        airflowDepthScale: 0.86,
        positionLabel: 'Highest',
      };
    case 2:
      return {
        isSwinging: false,
        louverOpenDeg: 30,
        louverDropPx: 4.2,
        louverScaleY: 0.84,
        airflowSkewDeg: 2.5,
        airflowSpreadScale: 1.07,
        airflowDepthScale: 0.92,
        positionLabel: 'High',
      };
    case 4:
      return {
        isSwinging: false,
        louverOpenDeg: 54,
        louverDropPx: 6.6,
        louverScaleY: 1.12,
        airflowSkewDeg: -2.5,
        airflowSpreadScale: 0.92,
        airflowDepthScale: 1.06,
        positionLabel: 'Low',
      };
    case 5:
      return {
        isSwinging: false,
        louverOpenDeg: 64,
        louverDropPx: 7.4,
        louverScaleY: 1.22,
        airflowSkewDeg: -5,
        airflowSpreadScale: 0.85,
        airflowDepthScale: 1.12,
        positionLabel: 'Lowest',
      };
    case 3:
      return {
        isSwinging: false,
        louverOpenDeg: 42,
        louverDropPx: 5.5,
        louverScaleY: 1,
        airflowSkewDeg: 0,
        airflowSpreadScale: 1,
        airflowDepthScale: 1,
        positionLabel: 'Middle',
      };
    case 0:
    default:
      return {
        isSwinging: false,
        louverOpenDeg: 42,
        louverDropPx: 5.5,
        louverScaleY: 1,
        airflowSkewDeg: 0,
        airflowSpreadScale: 1,
        airflowDepthScale: 1,
        positionLabel: 'Auto',
      };
  }
}

export interface HorizontalVaneTransform {
  isSwinging: boolean;
  airflowShiftX: number;
  airflowSpreadScaleX: number;
  positionLabel: string;
}

export function getHorizontalVaneTransform(
  vaneHorizontal: number | null | undefined,
  power: boolean
): HorizontalVaneTransform {
  if (!power) {
    return {
      isSwinging: false,
      airflowShiftX: 0,
      airflowSpreadScaleX: 1,
      positionLabel: 'Closed',
    };
  }

  switch (vaneHorizontal) {
    case 12:
      return {
        isSwinging: true,
        airflowShiftX: 0,
        airflowSpreadScaleX: 1.04,
        positionLabel: 'Swing',
      };
    case 8:
      return {
        isSwinging: false,
        airflowShiftX: 0,
        airflowSpreadScaleX: 1.14,
        positionLabel: 'Wide',
      };
    case 1:
      return {
        isSwinging: false,
        airflowShiftX: -14,
        airflowSpreadScaleX: 0.92,
        positionLabel: 'Far Left',
      };
    case 2:
      return {
        isSwinging: false,
        airflowShiftX: -7,
        airflowSpreadScaleX: 0.96,
        positionLabel: 'Left',
      };
    case 4:
      return {
        isSwinging: false,
        airflowShiftX: 7,
        airflowSpreadScaleX: 0.96,
        positionLabel: 'Right',
      };
    case 5:
      return {
        isSwinging: false,
        airflowShiftX: 14,
        airflowSpreadScaleX: 0.92,
        positionLabel: 'Far Right',
      };
    case 3:
      return {
        isSwinging: false,
        airflowShiftX: 0,
        airflowSpreadScaleX: 1,
        positionLabel: 'Center',
      };
    case 0:
    default:
      return {
        isSwinging: false,
        airflowShiftX: 0,
        airflowSpreadScaleX: 1,
        positionLabel: 'Auto',
      };
  }
}

export interface DerivedVisualizerState {
  isLouverOpen: boolean;
  isAirflowVisible: boolean;
  isLedPulsing: boolean;
  palette: VisualizerModePalette;
  airflowPalette: VisualizerModePalette;
  autoAction: AutoAirflowAction | null;
  fanMetrics: FanAirflowMetrics;
  vane: VaneAirflowTransform;
  horizontalVane: HorizontalVaneTransform;
}

export function deriveVisualizerState(input: {
  power: boolean;
  standby?: boolean;
  mode: UnitMode | null;
  fan: number | null;
  vaneVertical: number | null;
  vaneHorizontal?: number | null;
  indoorTemp?: number | null;
  setpoint?: number | null;
  isPending: boolean;
}): DerivedVisualizerState {
  // Strictly confirmed power drives the mechanical flap and airflow—never optimistic.
  const isLouverOpen = input.power;
  const isAirflowVisible = input.power;
  const airflow = getVisualizerAirflowPalette(
    input.mode,
    input.indoorTemp,
    input.setpoint
  );

  return {
    isLouverOpen,
    isAirflowVisible,
    isLedPulsing: input.isPending,
    palette: getVisualizerModePalette(input.mode),
    airflowPalette: airflow.palette,
    autoAction: airflow.autoAction,
    fanMetrics: getFanAirflowMetrics(input.fan, Boolean(input.standby)),
    vane: getVaneAirflowTransform(input.vaneVertical, input.power),
    horizontalVane: getHorizontalVaneTransform(
      input.vaneHorizontal,
      input.power
    ),
  };
}
