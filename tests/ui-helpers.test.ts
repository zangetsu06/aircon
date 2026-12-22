import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_PRESETS, resolvePresetActions } from '@/lib/presets';
import type { UnitCapabilities, UnitSnapshot } from '@/lib/types';
import {
  computeSteppedSetpoint,
  describeCommand,
  formatRelativeAge,
  getHorizontalVaneLabel,
  getSupportedFanOptions,
  getSupportedHorizontalVaneOptions,
  getSupportedVaneOptions,
  resolveDisplayConnectionState,
} from '@/lib/unit-controls';

function makeUnit(overrides: Partial<UnitSnapshot> = {}): UnitSnapshot {
  const defaultCaps: UnitCapabilities = {
    tempStep: 0.5,
    minTemp: 16,
    maxTemp: 31,
    tempBoundsByMode: {
      cool: { min: 16, max: 31 },
      heat: { min: 16, max: 30 },
    },
    modes: ['cool', 'heat', 'fan', 'dry', 'auto'],
    fanStages: 5,
    hasVaneVertical: true,
    hasVaneHorizontal: true,
    hasVaneAuto: true,
    coolOnly: false,
  };

  return {
    id: '1001',
    buildingId: '50',
    buildingName: 'Home',
    roomName: 'Living Room',
    connectionState: 'connected',
    status: {
      power: true,
      standby: false,
      indoorTemp: 24.5,
      outdoorTemp: 29,
      setpoint: 22,
      mode: 'cool',
      modeCode: 3,
      fan: 0,
      vaneVertical: 0,
      vaneHorizontal: 0,
      fault: null,
    },
    capabilities: defaultCaps,
    ...overrides,
  };
}

describe('Milestone 2 UI Helpers & Presets', () => {
  it('steps temperatures by 0.5°C or 1°C respecting mode bounds', () => {
    const halfDegUnit = makeUnit();
    expect(
      computeSteppedSetpoint(22, 1, halfDegUnit.capabilities, 'cool')
    ).toBe(22.5);
    expect(
      computeSteppedSetpoint(31, 1, halfDegUnit.capabilities, 'cool')
    ).toBeNull();
    expect(
      computeSteppedSetpoint(30, 1, halfDegUnit.capabilities, 'heat')
    ).toBeNull();

    const wholeDegCaps: UnitCapabilities = {
      ...halfDegUnit.capabilities,
      tempStep: 1,
    };
    expect(computeSteppedSetpoint(22, -1, wholeDegCaps, 'cool')).toBe(21);
  });

  it('omits vane controls when unit does not support vertical vane', () => {
    const noVane = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        hasVaneVertical: false,
        hasVaneAuto: false,
      },
    });
    expect(getSupportedVaneOptions(noVane.capabilities, null)).toEqual([]);

    const manualVaneOnly = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        hasVaneVertical: true,
        hasVaneAuto: false,
      },
    });
    const values = getSupportedVaneOptions(
      manualVaneOnly.capabilities,
      7
    ).map((o) => o.value);
    expect(values).not.toContain(0);
    expect(values).toContain(7);
  });

  it('exposes horizontal (wide) vane options based on hasVaneHorizontal and preserves reported values', () => {
    const noHorizontal = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        hasVaneHorizontal: false,
      },
    });
    expect(
      getSupportedHorizontalVaneOptions(noHorizontal.capabilities, 12)
    ).toEqual([]);

    const fullHorizontal = makeUnit();
    expect(
      getSupportedHorizontalVaneOptions(fullHorizontal.capabilities, 12).map(
        (o) => o.value
      )
    ).toEqual([0, 12, 8, 1, 2, 3, 4, 5]);

    const manualHorizontalOnly = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        hasVaneHorizontal: true,
        hasVaneAuto: false,
      },
    });
    const values = getSupportedHorizontalVaneOptions(
      manualHorizontalOnly.capabilities,
      9
    ).map((o) => o.value);
    expect(values).not.toContain(0);
    expect(values).toContain(9);

    expect(getHorizontalVaneLabel(0)).toBe('Auto');
    expect(getHorizontalVaneLabel(1)).toBe('Far Left');
    expect(getHorizontalVaneLabel(2)).toBe('Left');
    expect(getHorizontalVaneLabel(3)).toBe('Center');
    expect(getHorizontalVaneLabel(4)).toBe('Right');
    expect(getHorizontalVaneLabel(5)).toBe('Far Right');
    expect(getHorizontalVaneLabel(8)).toBe('Wide');
    expect(getHorizontalVaneLabel(12)).toBe('Swing');
    expect(getHorizontalVaneLabel(null)).toBe('Unknown');

    expect(
      describeCommand({ vaneVertical: 7, vaneHorizontal: 12 })
    ).toBe('Up/Down Swing · Wide Swing');
  });

  it('adapts fan options to fanStages and includes current reported value', () => {
    const threeStage = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        fanStages: 3,
      },
    });
    expect(
      getSupportedFanOptions(threeStage.capabilities, 0).map((o) => o.value)
    ).toEqual([0, 1, 3, 5]);

    const fiveStage = makeUnit({
      capabilities: {
        ...makeUnit().capabilities,
        fanStages: 5,
      },
    });
    expect(
      getSupportedFanOptions(fiveStage.capabilities, 0).map((o) => o.value)
    ).toEqual([0, 1, 2, 3, 5, 6]);
  });

  it('resolves bedroom presets to matching rooms and skips unsupported modes', () => {
    const living = makeUnit({ id: '1', roomName: 'Living Room' });
    const bedroom = makeUnit({
      id: '2',
      roomName: 'Bedroom',
    });
    const coolOnlyBedroom = makeUnit({
      id: '3',
      roomName: 'Bedroom',
      capabilities: {
        ...makeUnit().capabilities,
        modes: ['cool', 'fan'],
        coolOnly: true,
        tempStep: 1,
        minTemp: 24,
        tempBoundsByMode: { cool: { min: 24, max: 30 } },
      },
    });

    expect(HOUSEHOLD_PRESETS.map((p) => p.label)).toEqual([
      'Cool 23°C',
      'Bedtime Quiet 21°C',
      'Warm-Up 22°C',
    ]);

    const coolPreset = HOUSEHOLD_PRESETS[0];
    const bedroomActions = resolvePresetActions(coolPreset, [living, bedroom]);
    expect(bedroomActions).toHaveLength(1);
    expect(bedroomActions[0]?.unit.id).toBe('2');
    expect(bedroomActions[0]?.command.setpoint).toBe(23);

    // Falls back to first unit if no room name contains "bedroom"
    const fallbackActions = resolvePresetActions(coolPreset, [living]);
    expect(fallbackActions).toHaveLength(1);
    expect(fallbackActions[0]?.unit.id).toBe('1');

    const warmup = HOUSEHOLD_PRESETS[2];
    const warmupActions = resolvePresetActions(warmup, [coolOnlyBedroom]);
    expect(warmupActions).toEqual([]);

    const bedtime = HOUSEHOLD_PRESETS[1];
    const clampedActions = resolvePresetActions(bedtime, [coolOnlyBedroom]);
    expect(clampedActions).toHaveLength(1);
    // Clamped up to bedroom's minTemp of 24
    expect(clampedActions[0]?.command.setpoint).toBe(24);
  });

  it('maps all 4 explicit connection diagnostic badges with right priority and no MELView copy', () => {
    expect(
      resolveDisplayConnectionState({
        unitConnectionState: 'connected',
        isSyncing: true,
        isMelviewUnavailable: true,
      }).label
    ).toBe('Syncing...');

    expect(
      resolveDisplayConnectionState({
        unitConnectionState: 'connected',
        isSyncing: false,
        isMelviewUnavailable: true,
      }).label
    ).toBe('Unavailable');

    expect(
      resolveDisplayConnectionState({
        unitConnectionState: 'unit_unreachable',
        isSyncing: false,
        isMelviewUnavailable: false,
      }).label
    ).toBe('Unit Unreachable');

    expect(
      resolveDisplayConnectionState({
        unitConnectionState: 'connected',
        isSyncing: false,
        isMelviewUnavailable: false,
      }).label
    ).toBe('Connected');
  });

  it('formats relative update ages cleanly', () => {
    const base = 1_700_000_000_000;
    expect(formatRelativeAge(null, base)).toBe('Not synced yet');
    expect(formatRelativeAge(base - 1_000, base)).toBe('Last updated just now');
    expect(formatRelativeAge(base - 14_000, base)).toBe('Last updated 14s ago');
    expect(formatRelativeAge(base - 125_000, base)).toBe('Last updated 2m ago');
  });
});
