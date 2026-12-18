import type { UnitCommandInput, UnitMode, UnitSnapshot } from '@/lib/types';
import { getTempBounds, snapTemperature } from '@/lib/unit-controls';

export interface PresetConfig {
  id: string;
  label: string;
  subtitle: string;
  modeAccent: UnitMode;
  /**
   * Optional case-insensitive room name filter (e.g. "living").
   * If no discovered room matches, falls back to the first available unit.
   */
  roomNameMatch?: string;
  command: UnitCommandInput;
}

/**
 * Editable one-tap household presets (SPEC.md §3.5).
 * Tweak labels, temperatures, modes, fan speeds, or roomNameMatch here anytime.
 */
export const HOUSEHOLD_PRESETS: readonly PresetConfig[] = [
  {
    id: 'cool-23',
    label: 'Cool 23°C',
    subtitle: 'Bedroom · Cool · 23°C · Auto fan',
    modeAccent: 'cool',
    roomNameMatch: 'bedroom',
    command: {
      power: true,
      mode: 'cool',
      setpoint: 23,
      fan: 0,
    },
  },
  {
    id: 'bedtime-quiet-21',
    label: 'Bedtime Quiet 21°C',
    subtitle: 'Bedroom · Cool · 21°C · Quiet fan',
    modeAccent: 'cool',
    roomNameMatch: 'bedroom',
    command: {
      power: true,
      mode: 'cool',
      setpoint: 21,
      fan: 1,
    },
  },
  {
    id: 'warmup-22',
    label: 'Warm-Up 22°C',
    subtitle: 'Bedroom · Heat · 22°C · High fan',
    modeAccent: 'heat',
    roomNameMatch: 'bedroom',
    command: {
      power: true,
      mode: 'heat',
      setpoint: 22,
      fan: 5,
    },
  },
];

export interface ResolvedPresetAction {
  unit: UnitSnapshot;
  command: UnitCommandInput;
}

/**
 * Maps a preset to concrete unit commands, respecting each unit's
 * supported modes, temperature bounds, and half-degree capability.
 */
export function resolvePresetActions(
  preset: PresetConfig,
  units: readonly UnitSnapshot[]
): ResolvedPresetAction[] {
  if (units.length === 0) {
    return [];
  }

  let candidateUnits: readonly UnitSnapshot[] = units;
  if (preset.roomNameMatch) {
    const needle = preset.roomNameMatch.trim().toLowerCase();
    const matched = units.filter((u) =>
      u.roomName.toLowerCase().includes(needle)
    );
    candidateUnits = matched.length > 0 ? matched : [units[0]];
  }

  const actions: ResolvedPresetAction[] = [];
  for (const unit of candidateUnits) {
    if (
      preset.command.mode &&
      !unit.capabilities.modes.includes(preset.command.mode)
    ) {
      continue;
    }

    const command: UnitCommandInput = { ...preset.command };
    if (command.setpoint !== undefined) {
      const targetMode = command.mode ?? unit.status.mode;
      const bounds = getTempBounds(unit.capabilities, targetMode);
      command.setpoint = snapTemperature(
        command.setpoint,
        unit.capabilities.tempStep,
        bounds
      );
    }

    actions.push({ unit, command });
  }

  return actions;
}
