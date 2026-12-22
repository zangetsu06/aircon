import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISUAL_MODEL_ID,
  VISUAL_MODEL_OPTIONS,
  VISUAL_MODEL_STORAGE_KEY,
  deriveVisualizerState,
  getFanAirflowMetrics,
  getHorizontalVaneTransform,
  getVaneAirflowTransform,
  getVisualizerAirflowPalette,
  getVisualizerModePalette,
  readUnitVisualModel,
  resolveAutoAirflowAction,
  writeUnitVisualModel,
  type StorageLike,
} from '@/lib/visualizer';

function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('AirConVisualizer helpers', () => {
  it('maps all 5 AC modes to their distinct airflow color palettes', () => {
    expect(getVisualizerModePalette('cool').name).toBe('Icy Cyan');
    expect(getVisualizerModePalette('cool').primary).toBe('#38bdf8');

    expect(getVisualizerModePalette('heat').name).toBe('Warm Amber');
    expect(getVisualizerModePalette('heat').primary).toBe('#fb923c');

    expect(getVisualizerModePalette('dry').name).toBe('Soft Violet');
    expect(getVisualizerModePalette('dry').primary).toBe('#a78bfa');

    expect(getVisualizerModePalette('fan').name).toBe('Cool Silver');
    expect(getVisualizerModePalette('fan').primary).toBe('#94a3b8');

    expect(getVisualizerModePalette('auto').name).toBe('Emerald Green');
    expect(getVisualizerModePalette('auto').primary).toBe('#34d399');

    expect(getVisualizerModePalette(null).name).toBe('Neutral');
  });

  it('dynamically tints Auto airflow based on indoorTemp vs setpoint with a 0.5°C deadband', () => {
    // Actively cooling (indoor > setpoint + 0.5°C) -> icy cyan airflow, emerald mode identity
    const autoCooling = deriveVisualizerState({
      power: true,
      mode: 'auto',
      fan: 0,
      vaneVertical: 0,
      indoorTemp: 25,
      setpoint: 22,
      isPending: false,
    });
    expect(autoCooling.palette.primary).toBe('#34d399');
    expect(autoCooling.autoAction).toBe('cooling');
    expect(autoCooling.airflowPalette.primary).toBe('#38bdf8');

    // Actively heating (indoor < setpoint - 0.5°C) -> warm amber airflow, emerald mode identity
    const autoHeating = deriveVisualizerState({
      power: true,
      mode: 'auto',
      fan: 0,
      vaneVertical: 0,
      indoorTemp: 19,
      setpoint: 22,
      isPending: false,
    });
    expect(autoHeating.palette.primary).toBe('#34d399');
    expect(autoHeating.autoAction).toBe('heating');
    expect(autoHeating.airflowPalette.primary).toBe('#fb923c');

    // Maintaining within 0.5°C (inclusive, including floating-point boundary) -> soft emerald
    expect(resolveAutoAirflowAction(22, 22)).toBe('maintaining');
    expect(resolveAutoAirflowAction(22.5, 22)).toBe('maintaining');
    expect(resolveAutoAirflowAction(21.5, 22)).toBe('maintaining');
    expect(resolveAutoAirflowAction(22.6, 22.1)).toBe('maintaining');
    expect(resolveAutoAirflowAction(null, 22)).toBe('maintaining');

    const autoMaintaining = getVisualizerAirflowPalette('auto', 22.4, 22);
    expect(autoMaintaining.autoAction).toBe('maintaining');
    expect(autoMaintaining.palette.primary).toBe('#34d399');

    // Non-Auto modes always keep their own palette regardless of temp delta
    const coolWhileCold = getVisualizerAirflowPalette('cool', 18, 24);
    expect(coolWhileCold.autoAction).toBeNull();
    expect(coolWhileCold.palette.primary).toBe('#38bdf8');
  });

  it('scales airflow animation speed and intensity by fan speed and softens standby', () => {
    const quiet = getFanAirflowMetrics(1);
    const low = getFanAirflowMetrics(2);
    const auto = getFanAirflowMetrics(0);
    const med = getFanAirflowMetrics(3);
    const high = getFanAirflowMetrics(5);
    const max = getFanAirflowMetrics(6);

    // Faster cycle (shorter duration) as fan speed rises
    expect(quiet.durationSec).toBeGreaterThan(low.durationSec);
    expect(low.durationSec).toBeGreaterThan(med.durationSec);
    expect(med.durationSec).toBeGreaterThan(high.durationSec);
    expect(high.durationSec).toBeGreaterThan(max.durationSec);

    // Higher intensity & ribbon/glow opacity as fan speed rises, with Quiet clearly visible
    expect(quiet.ribbonOpacity).toBeGreaterThanOrEqual(0.65);
    expect(quiet.ribbonOpacity).toBeLessThan(high.ribbonOpacity);
    expect(quiet.intensity).toBeLessThan(low.intensity);
    expect(low.intensity).toBeLessThan(med.intensity);
    expect(med.intensity).toBeLessThan(high.intensity);
    expect(high.intensity).toBeLessThan(max.intensity);

    expect(auto.tier).toBe('medium');
    expect(quiet.tier).toBe('low');
    expect(high.tier).toBe('high');

    // Standby dampens intensity and slows duration while keeping unit powered
    const highStandby = getFanAirflowMetrics(5, true);
    expect(highStandby.durationSec).toBeGreaterThan(high.durationSec);
    expect(highStandby.glowOpacity).toBeLessThan(high.glowOpacity);
  });

  it('computes vertical vane tilt angles and enables Swing sweep only when powered on', () => {
    const offSwing = getVaneAirflowTransform(7, false);
    expect(offSwing.isSwinging).toBe(false);
    expect(offSwing.louverOpenDeg).toBe(0);

    const onSwing = getVaneAirflowTransform(7, true);
    expect(onSwing.isSwinging).toBe(true);
    expect(onSwing.positionLabel).toBe('Swing');

    const highest = getVaneAirflowTransform(1, true);
    const middle = getVaneAirflowTransform(3, true);
    const lowest = getVaneAirflowTransform(5, true);

    expect(highest.louverOpenDeg).toBeLessThan(middle.louverOpenDeg);
    expect(middle.louverOpenDeg).toBeLessThan(lowest.louverOpenDeg);
    expect(highest.airflowSpreadScale).toBeGreaterThan(
      lowest.airflowSpreadScale
    );
    expect(highest.airflowSkewDeg).not.toBe(lowest.airflowSkewDeg);
  });

  it('computes horizontal (wide) vane shift, spread, and swing only when powered on', () => {
    const offSwing = getHorizontalVaneTransform(12, false);
    expect(offSwing.isSwinging).toBe(false);
    expect(offSwing.positionLabel).toBe('Closed');
    expect(offSwing.airflowShiftX).toBe(0);

    const onSwing = getHorizontalVaneTransform(12, true);
    expect(onSwing.isSwinging).toBe(true);
    expect(onSwing.positionLabel).toBe('Swing');
    expect(onSwing.airflowSpreadScaleX).toBeGreaterThan(1);

    const wide = getHorizontalVaneTransform(8, true);
    expect(wide.isSwinging).toBe(false);
    expect(wide.positionLabel).toBe('Wide');
    expect(wide.airflowSpreadScaleX).toBe(1.14);

    const farLeft = getHorizontalVaneTransform(1, true);
    const farRight = getHorizontalVaneTransform(5, true);
    expect(farLeft.airflowShiftX).toBeLessThan(0);
    expect(farRight.airflowShiftX).toBeGreaterThan(0);

    const derived = deriveVisualizerState({
      power: true,
      mode: 'cool',
      fan: 3,
      vaneVertical: 7,
      vaneHorizontal: 8,
      isPending: false,
    });
    expect(derived.horizontalVane.positionLabel).toBe('Wide');
    expect(derived.horizontalVane.airflowSpreadScaleX).toBe(1.14);
  });

  it('never opens louver or shows airflow optimistically while a command is pending', () => {
    const pendingWhileOff = deriveVisualizerState({
      power: false,
      mode: 'cool',
      fan: 5,
      vaneVertical: 7,
      isPending: true,
    });

    expect(pendingWhileOff.isLouverOpen).toBe(false);
    expect(pendingWhileOff.isAirflowVisible).toBe(false);
    expect(pendingWhileOff.isLedPulsing).toBe(true);
    expect(pendingWhileOff.vane.isSwinging).toBe(false);

    const pendingWhileOn = deriveVisualizerState({
      power: true,
      mode: 'heat',
      fan: 2,
      vaneVertical: 3,
      isPending: true,
    });

    expect(pendingWhileOn.isLouverOpen).toBe(true);
    expect(pendingWhileOn.isAirflowVisible).toBe(true);
    expect(pendingWhileOn.isLedPulsing).toBe(true);
  });

  it('persists selectable Mitsubishi unit silhouettes per room in storage with safe fallbacks', () => {
    expect(VISUAL_MODEL_OPTIONS.map((o) => o.id)).toEqual([
      'split-standard',
      'split-designer-white',
      'split-designer-black',
      'ducted-ceiling',
    ]);

    const storage = makeMemoryStorage();
    expect(readUnitVisualModel('unit-1', storage)).toBe(DEFAULT_VISUAL_MODEL_ID);

    writeUnitVisualModel('unit-1', 'split-designer-black', storage);
    writeUnitVisualModel('unit-2', 'ducted-ceiling', storage);

    expect(readUnitVisualModel('unit-1', storage)).toBe('split-designer-black');
    expect(readUnitVisualModel('unit-2', storage)).toBe('ducted-ceiling');
    expect(readUnitVisualModel('unit-3', storage)).toBe('split-standard');

    // Corrupt JSON or invalid values gracefully fall back to default
    const corrupt = makeMemoryStorage({
      [VISUAL_MODEL_STORAGE_KEY]: '{not-valid-json',
    });
    expect(readUnitVisualModel('unit-1', corrupt)).toBe(DEFAULT_VISUAL_MODEL_ID);

    const invalidModel = makeMemoryStorage({
      [VISUAL_MODEL_STORAGE_KEY]: JSON.stringify({ 'unit-1': 'unknown-model' }),
    });
    expect(readUnitVisualModel('unit-1', invalidModel)).toBe(
      DEFAULT_VISUAL_MODEL_ID
    );

    // Storage access errors (e.g. Safari private mode) never throw
    const throwingStorage: StorageLike = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    expect(readUnitVisualModel('unit-1', throwingStorage)).toBe(
      DEFAULT_VISUAL_MODEL_ID
    );
    expect(() =>
      writeUnitVisualModel('unit-1', 'split-designer-white', throwingStorage)
    ).not.toThrow();
  });
});
