'use client';

import {
  type CSSProperties,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { CheckIcon, PencilIcon } from '@/components/Icons';
import type { UnitMode } from '@/lib/types';
import {
  DEFAULT_VISUAL_MODEL_ID,
  VISUAL_MODEL_OPTIONS,
  deriveVisualizerState,
  readUnitVisualModel,
  writeUnitVisualModel,
  type UnitVisualModelId,
} from '@/lib/visualizer';

export interface AirConVisualizerProps {
  unitId: string;
  roomName: string;
  /** Strictly confirmed power state from MELView (never optimistic). */
  power: boolean;
  standby?: boolean;
  mode: UnitMode | null;
  fan: number | null;
  vaneVertical: number | null;
  vaneHorizontal?: number | null;
  indoorTemp?: number | null;
  setpoint: number | null;
  isPending: boolean;
}

const SPLIT_RIBBON_PATHS = [
  {
    d: 'M 68 72 C 63 94, 54 114, 42 136',
    delayFactor: 0,
    widthScale: 0.88,
  },
  {
    d: 'M 99 72 C 95 95, 89 116, 82 138',
    delayFactor: -0.42,
    widthScale: 0.96,
  },
  {
    d: 'M 130 72 C 128 96, 125 117, 122 139',
    delayFactor: -0.14,
    widthScale: 1.02,
  },
  {
    d: 'M 160 72 C 160 96, 160 118, 160 140',
    delayFactor: -0.58,
    widthScale: 1.08,
  },
  {
    d: 'M 190 72 C 192 96, 195 117, 198 139',
    delayFactor: -0.28,
    widthScale: 1.02,
  },
  {
    d: 'M 221 72 C 225 95, 231 116, 238 138',
    delayFactor: -0.72,
    widthScale: 0.96,
  },
  {
    d: 'M 252 72 C 257 94, 266 114, 278 136',
    delayFactor: -0.86,
    widthScale: 0.88,
  },
] as const;

const DUCTED_RIBBON_PATHS = [
  {
    d: 'M 68 50 C 64 80, 58 108, 48 136',
    delayFactor: -0.08,
    widthScale: 0.88,
  },
  {
    d: 'M 99 50 C 96 80, 92 108, 86 138',
    delayFactor: -0.46,
    widthScale: 0.96,
  },
  {
    d: 'M 130 50 C 129 81, 126 109, 124 139',
    delayFactor: -0.20,
    widthScale: 1.02,
  },
  {
    d: 'M 160 50 C 160 82, 160 110, 160 140',
    delayFactor: -0.62,
    widthScale: 1.08,
  },
  {
    d: 'M 190 50 C 191 81, 194 109, 196 139',
    delayFactor: -0.34,
    widthScale: 1.02,
  },
  {
    d: 'M 221 50 C 224 80, 228 108, 234 138',
    delayFactor: -0.76,
    widthScale: 0.96,
  },
  {
    d: 'M 252 50 C 256 80, 262 108, 272 136',
    delayFactor: -0.90,
    widthScale: 0.88,
  },
] as const;

function ModelPreviewThumb({ modelId }: { modelId: UnitVisualModelId }) {
  if (modelId === 'ducted-ceiling') {
    return (
      <svg
        viewBox="0 0 64 28"
        className="h-6 w-12 shrink-0"
        aria-hidden="true"
      >
        <line
          x1="4"
          y1="14"
          x2="60"
          y2="14"
          stroke="#475569"
          strokeWidth="1"
        />
        <rect
          x="10"
          y="7"
          width="44"
          height="14"
          rx="2.5"
          fill="#e2e8f0"
          stroke="#94a3b8"
          strokeWidth="1"
        />
        <rect x="15" y="10.5" width="34" height="7" rx="1" fill="#0f172a" />
        <line
          x1="17"
          y1="13"
          x2="47"
          y2="13"
          stroke="#cbd5e1"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1="17"
          y1="15.5"
          x2="47"
          y2="15.5"
          stroke="#94a3b8"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (modelId === 'split-designer-black') {
    return (
      <svg
        viewBox="0 0 64 28"
        className="h-6 w-12 shrink-0"
        aria-hidden="true"
      >
        <rect
          x="7"
          y="4"
          width="50"
          height="19"
          rx="2"
          fill="#1e2432"
          stroke="#475569"
          strokeWidth="1"
        />
        <line
          x1="8"
          y1="17"
          x2="56"
          y2="17"
          stroke="#475569"
          strokeWidth="0.9"
        />
        <rect x="12" y="20" width="40" height="3" rx="1" fill="#090d16" />
        <circle cx="51" cy="14" r="1.4" fill="#38bdf8" />
      </svg>
    );
  }

  if (modelId === 'split-designer-white') {
    return (
      <svg
        viewBox="0 0 64 28"
        className="h-6 w-12 shrink-0"
        aria-hidden="true"
      >
        <rect
          x="7"
          y="4"
          width="50"
          height="19"
          rx="2"
          fill="#f1f5f9"
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <line
          x1="8"
          y1="17"
          x2="56"
          y2="17"
          stroke="#94a3b8"
          strokeWidth="0.9"
        />
        <rect x="12" y="20" width="40" height="3" rx="1" fill="#1e293b" />
        <circle cx="51" cy="14" r="1.4" fill="#38bdf8" />
      </svg>
    );
  }

  // Standard White Split (AP / GL)
  return (
    <svg
      viewBox="0 0 64 28"
      className="h-6 w-12 shrink-0"
      aria-hidden="true"
    >
      <rect
        x="8"
        y="4"
        width="48"
        height="19"
        rx="5"
        fill="#e2e8f0"
        stroke="#cbd5e1"
        strokeWidth="0.9"
      />
      <line
        x1="14"
        y1="6.5"
        x2="50"
        y2="6.5"
        stroke="#94a3b8"
        strokeWidth="0.8"
      />
      <path
        d="M 10 16 Q 32 18 54 16"
        fill="none"
        stroke="#94a3b8"
        strokeWidth="0.8"
      />
      <rect x="14" y="20" width="36" height="3" rx="1.2" fill="#1e293b" />
      <circle cx="50" cy="14" r="1.4" fill="#38bdf8" />
    </svg>
  );
}

export function AirConVisualizer({
  unitId,
  roomName,
  power,
  standby = false,
  mode,
  fan,
  vaneVertical,
  vaneHorizontal = null,
  indoorTemp = null,
  setpoint,
  isPending,
}: AirConVisualizerProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const [modelId, setModelId] = useState<UnitVisualModelId>(
    DEFAULT_VISUAL_MODEL_ID
  );
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Hydrate saved silhouette per room from localStorage after mount (SSR-safe)
  useEffect(() => {
    setModelId(readUnitVisualModel(unitId));
  }, [unitId]);

  // Close silhouette picker on Escape or outside pointer tap
  useEffect(() => {
    if (!isPickerOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsPickerOpen(false);
      }
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setIsPickerOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, {
      passive: true,
    });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isPickerOpen]);

  const handleSelectModel = (nextModel: UnitVisualModelId) => {
    setModelId(nextModel);
    writeUnitVisualModel(unitId, nextModel);
    setIsPickerOpen(false);
  };

  const derived = deriveVisualizerState({
    power,
    standby,
    mode,
    fan,
    vaneVertical,
    vaneHorizontal,
    indoorTemp,
    setpoint,
    isPending,
  });

  const {
    isLouverOpen,
    isAirflowVisible,
    isLedPulsing,
    palette,
    airflowPalette,
    autoAction,
    fanMetrics,
    vane,
    horizontalVane,
  } = derived;

  const isDucted = modelId === 'ducted-ceiling';
  const isMatteBlack = modelId === 'split-designer-black';
  const isDesignerWhite = modelId === 'split-designer-white';

  // CSS custom properties bridge React state directly into GPU-friendly SVG animations
  const cssVars = {
    '--ac-flow-duration': `${fanMetrics.durationSec}s`,
    '--ac-glow-opacity': String(fanMetrics.glowOpacity),
    '--ac-ribbon-opacity': String(fanMetrics.ribbonOpacity),
    '--ac-airflow-skew': `${vane.airflowSkewDeg}deg`,
    '--ac-airflow-spread': String(vane.airflowSpreadScale),
    '--ac-airflow-depth': String(vane.airflowDepthScale),
    '--ac-airflow-shift-x': `${horizontalVane.airflowShiftX}px`,
    '--ac-airflow-h-spread': String(horizontalVane.airflowSpreadScaleX),
    '--ac-louver-drop': `${vane.louverDropPx}px`,
    '--ac-louver-scale-y': String(vane.louverScaleY),
  } as CSSProperties;

  // Unique SVG defs IDs per card instance so multiple UnitCards never collide
  const glowGradId = `ac-glow-${uid}`;
  const coreGlowGradId = `ac-core-${uid}`;
  const ribbonGradId = `ac-ribbon-${uid}`;
  const blurFilterId = `ac-blur-${uid}`;
  const chassisGradId = `ac-chassis-${uid}`;
  const louverGradId = `ac-louver-${uid}`;
  const ductedFrameGradId = `ac-ducted-${uid}`;

  const ledFill = isLedPulsing
    ? '#38bdf8'
    : isLouverOpen
      ? palette.led
      : '#64748b';
  const ledOpacity = isLedPulsing ? 1 : isLouverOpen ? 0.96 : 0.32;

  const ribbonPaths = isDucted ? DUCTED_RIBBON_PATHS : SPLIT_RIBBON_PATHS;

  const displayTemp =
    isLouverOpen && setpoint !== null && mode !== 'fan'
      ? Number.isInteger(setpoint)
        ? String(setpoint)
        : setpoint.toFixed(1)
      : null;

  const selectedModelMeta =
    VISUAL_MODEL_OPTIONS.find((item) => item.id === modelId) ??
    VISUAL_MODEL_OPTIONS[0];

  const autoActionSuffix =
    mode === 'auto' && autoAction ? ` (${autoAction})` : '';
  const ariaSummary = `${roomName} ${selectedModelMeta.label} visualizer: ${
    isLouverOpen
      ? `Running in ${mode ?? 'active'} mode${autoActionSuffix}`
      : 'Off, louver closed'
  }${isLedPulsing ? ', syncing command' : ''}`;

  return (
    <div
      ref={containerRef}
      data-testid={`unit-visualizer-${unitId}`}
      data-power={isLouverOpen ? 'on' : 'off'}
      data-mode={mode ?? 'unknown'}
      data-auto-action={autoAction ?? undefined}
      data-airflow-color={airflowPalette.primary}
      data-pending={isLedPulsing ? 'true' : 'false'}
      data-model={modelId}
      data-swing={vane.isSwinging ? 'true' : 'false'}
      data-h-swing={horizontalVane.isSwinging ? 'true' : 'false'}
      data-fan-tier={fanMetrics.tier}
      style={cssVars}
      className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-b from-slate-950/90 via-slate-900/70 to-slate-900/20 px-1.5 pt-5 pb-2"
    >
      {/* Subtle ambient wall tint behind the unit when confirmed power is On */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: isAirflowVisible ? 1 : 0,
          background: `radial-gradient(ellipse 75% 65% at 50% 60%, ${airflowPalette.stageTint}, transparent 75%)`,
        }}
      />

      {/* Subtle top-right edit trigger (44x44px tap target, unobtrusive visual) */}
      <button
        type="button"
        data-testid={`unit-model-edit-${unitId}`}
        aria-label={`Change AC visual model for ${roomName}`}
        aria-expanded={isPickerOpen}
        aria-controls={`unit-model-picker-${unitId}`}
        onClick={() => setIsPickerOpen((prev) => !prev)}
        className="absolute top-1 right-1 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
      >
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-sm transition ${
            isPickerOpen
              ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
              : 'border-slate-700/60 bg-slate-950/55 text-slate-400 hover:border-slate-600 hover:bg-slate-900/80'
          }`}
        >
          <PencilIcon className="h-3.5 w-3.5" />
        </span>
      </button>

      {/* Main layered SVG hero stage */}
      <div className="relative flex items-center justify-center">
        <svg
          role="img"
          aria-label={ariaSummary}
          viewBox="14 6 292 140"
          className="h-[176px] w-full max-w-[380px] select-none overflow-visible sm:h-[188px]"
        >
          <defs>
            {/* Outer soft trapezoidal airflow glow gradient */}
            <linearGradient id={glowGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={airflowPalette.primary}
                stopOpacity="0.62"
              />
              <stop
                offset="42%"
                stopColor={airflowPalette.glow}
                stopOpacity="0.28"
              />
              <stop
                offset="85%"
                stopColor={airflowPalette.glow}
                stopOpacity="0.06"
              />
              <stop
                offset="100%"
                stopColor={airflowPalette.glow}
                stopOpacity="0"
              />
            </linearGradient>

            {/* Focused inner glow beam directly under discharge bay */}
            <linearGradient id={coreGlowGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={airflowPalette.highlight}
                stopOpacity="0.52"
              />
              <stop
                offset="55%"
                stopColor={airflowPalette.primary}
                stopOpacity="0.16"
              />
              <stop
                offset="100%"
                stopColor={airflowPalette.primary}
                stopOpacity="0"
              />
            </linearGradient>

            {/* Ribbon stroke gradient (userSpaceOnUse so straight vertical center path renders) */}
            <linearGradient
              id={ribbonGradId}
              gradientUnits="userSpaceOnUse"
              x1="160"
              y1={isDucted ? 50 : 72}
              x2="160"
              y2="140"
            >
              <stop
                offset="0%"
                stopColor={airflowPalette.highlight}
                stopOpacity="1"
              />
              <stop
                offset="68%"
                stopColor={airflowPalette.primary}
                stopOpacity="0.84"
              />
              <stop
                offset="100%"
                stopColor={airflowPalette.glow}
                stopOpacity="0.2"
              />
            </linearGradient>

            {/* Soft Gaussian blur for luminous airflow cone */}
            <filter
              id={blurFilterId}
              x="-20%"
              y="-15%"
              width="140%"
              height="145%"
            >
              <feGaussianBlur stdDeviation="5.5" />
            </filter>

            {/* Split chassis gradients */}
            {isMatteBlack ? (
              <>
                <linearGradient id={chassisGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#353e4f" />
                  <stop offset="12%" stopColor="#252c3a" />
                  <stop offset="76%" stopColor="#171c26" />
                  <stop offset="100%" stopColor="#0f131b" />
                </linearGradient>
                <linearGradient id={louverGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b4559" />
                  <stop offset="100%" stopColor="#1b212d" />
                </linearGradient>
              </>
            ) : isDesignerWhite ? (
              <>
                <linearGradient id={chassisGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="18%" stopColor="#f4f7fb" />
                  <stop offset="82%" stopColor="#e2e8f0" />
                  <stop offset="100%" stopColor="#cbd5e1" />
                </linearGradient>
                <linearGradient id={louverGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="100%" stopColor="#cbd5e1" />
                </linearGradient>
              </>
            ) : (
              <>
                <linearGradient id={chassisGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="28%" stopColor="#eef2f6" />
                  <stop offset="78%" stopColor="#dbe3ec" />
                  <stop offset="100%" stopColor="#b8c4d4" />
                </linearGradient>
                <linearGradient id={louverGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f1f5f9" />
                  <stop offset="100%" stopColor="#b9c6d6" />
                </linearGradient>
              </>
            )}

            {/* Ducted ceiling frame gradient */}
            <linearGradient id={ductedFrameGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="55%" stopColor="#dbe4ee" />
              <stop offset="100%" stopColor="#b9c5d5" />
            </linearGradient>
          </defs>

          {/* ---------------------------------------------------------------- */}
          {/* LAYER 1 & 2: Airflow Glow Cone + Flowing Air Ribbons             */}
          {/* ---------------------------------------------------------------- */}
          <g
            data-testid={`unit-airflow-${unitId}`}
            className="ac-viz-airflow-shell"
            data-active={isAirflowVisible ? 'true' : 'false'}
            data-swing={vane.isSwinging ? 'true' : 'false'}
          >
            <g
              className="ac-viz-airflow-h"
              data-active={isAirflowVisible ? 'true' : 'false'}
              data-h-swing={horizontalVane.isSwinging ? 'true' : 'false'}
            >
              {/* Outer diffused glow cone */}
              <path
                className="ac-viz-glow-cone"
                d={
                  isDucted
                    ? 'M 54 48 L 266 48 L 298 140 L 22 140 Z'
                    : 'M 54 71 L 266 71 L 302 142 L 18 142 Z'
                }
                fill={`url(#${glowGradId})`}
                filter={`url(#${blurFilterId})`}
              />

              {/* Inner focused glow sheen right below discharge slot */}
              <path
                className="ac-viz-glow-cone"
                d={
                  isDucted
                    ? 'M 74 48 L 246 48 L 268 130 L 52 130 Z'
                    : 'M 74 71 L 246 71 L 272 132 L 48 132 Z'
                }
                fill={`url(#${coreGlowGradId})`}
                filter={`url(#${blurFilterId})`}
              />

              {/* Staggered flowing air ribbons across left, center, and right */}
              {ribbonPaths.map((ribbon, index) => (
                <path
                  key={index}
                  d={ribbon.d}
                  fill="none"
                  stroke={`url(#${ribbonGradId})`}
                  strokeWidth={Number(
                    (fanMetrics.strokeWidth * ribbon.widthScale).toFixed(2)
                  )}
                  strokeLinecap="round"
                  className="ac-viz-ribbon"
                  style={{
                    animationDelay: `calc(var(--ac-flow-duration, 2s) * ${ribbon.delayFactor})`,
                  }}
                />
              ))}
            </g>
          </g>

          {/* ---------------------------------------------------------------- */}
          {/* LAYER 3 & 4: Selected Mitsubishi Unit Silhouette + Flap + LED    */}
          {/* ---------------------------------------------------------------- */}
          {isDucted ? (
            <g data-testid={`unit-silhouette-ducted-${unitId}`}>
              {/* Subtle ceiling plane line */}
              <line
                x1="14"
                y1="26"
                x2="306"
                y2="26"
                stroke="#334155"
                strokeOpacity="0.65"
                strokeWidth="1"
              />
              {/* Soft recessed ceiling shadow */}
              <rect
                x="34"
                y="24"
                width="252"
                height="34"
                rx="6"
                fill="#020617"
                opacity="0.55"
              />
              {/* Anodized white flush ceiling diffuser frame */}
              <rect
                x="36"
                y="22"
                width="248"
                height="32"
                rx="5"
                fill={`url(#${ductedFrameGradId})`}
                stroke="#ffffff"
                strokeOpacity="0.5"
                strokeWidth="0.8"
              />
              {/* Inner recessed dark linear slot plenum */}
              <rect
                x="50"
                y="30"
                width="208"
                height="16"
                rx="2.5"
                fill="#070b14"
              />
              {/* Subtle airflow-colored plenum illumination when on */}
              <rect
                x="52"
                y="31"
                width="204"
                height="14"
                rx="2"
                fill={airflowPalette.primary}
                opacity={isAirflowVisible ? 0.16 : 0}
                className="transition-opacity duration-500"
              />
              {/* Animated linear diffuser slats */}
              <g
                data-testid={`unit-louver-${unitId}`}
                data-open={isLouverOpen ? 'true' : 'false'}
                data-swing={vane.isSwinging ? 'true' : 'false'}
                className="ac-viz-ducted-slat"
              >
                <rect
                  x="54"
                  y="33"
                  width="200"
                  height="2.6"
                  rx="1.3"
                  fill="#cbd5e1"
                />
                <rect
                  x="54"
                  y="38.5"
                  width="200"
                  height="2.6"
                  rx="1.3"
                  fill="#94a3b8"
                />
              </g>
              {/* Corner Status LED + Pending pulse halo */}
              <circle
                cx="271"
                cy="38"
                r="5"
                fill={ledFill}
                data-pending={isLedPulsing ? 'true' : 'false'}
                className="ac-viz-led-halo"
              />
              <circle
                data-testid={`unit-led-${unitId}`}
                cx="271"
                cy="38"
                r="2.6"
                fill={ledFill}
                opacity={ledOpacity}
                data-pending={isLedPulsing ? 'true' : 'false'}
                className="ac-viz-led-dot"
              />
            </g>
          ) : (
            <g data-testid={`unit-silhouette-split-${unitId}`}>
              {/* Wall drop shadow behind unit */}
              <rect
                x="38"
                y="22"
                width="244"
                height="58"
                rx={isMatteBlack || isDesignerWhite ? 4 : 11}
                fill="#020617"
                opacity="0.58"
              />

              {/* Top intake grille (Standard AP/GL rounded silhouette only) */}
              {modelId === 'split-standard' && (
                <g opacity="0.72">
                  <rect
                    x="48"
                    y="12"
                    width="224"
                    height="9"
                    rx="3.5"
                    fill="#cbd5e1"
                  />
                  <line
                    x1="56"
                    y1="15"
                    x2="264"
                    y2="15"
                    stroke="#64748b"
                    strokeWidth="0.9"
                    strokeDasharray="6 3"
                  />
                  <line
                    x1="56"
                    y1="17.5"
                    x2="264"
                    y2="17.5"
                    stroke="#64748b"
                    strokeWidth="0.9"
                    strokeDasharray="6 3"
                  />
                </g>
              )}

              {/* Main split unit front fascia */}
              <rect
                x="34"
                y="16"
                width="252"
                height="60"
                rx={isMatteBlack || isDesignerWhite ? 3.5 : 11}
                fill={`url(#${chassisGradId})`}
                stroke={
                  isMatteBlack
                    ? '#475569'
                    : isDesignerWhite
                      ? '#ffffff'
                      : '#e2e8f0'
                }
                strokeOpacity={isMatteBlack ? 0.55 : 0.7}
                strokeWidth="0.9"
              />

              {/* Specular top edge highlight */}
              <line
                x1={isMatteBlack || isDesignerWhite ? 38 : 46}
                y1="17.2"
                x2={isMatteBlack || isDesignerWhite ? 282 : 274}
                y2="17.2"
                stroke="#ffffff"
                strokeOpacity={isMatteBlack ? 0.2 : 0.85}
                strokeWidth="1"
              />

              {/* Model-specific front panel detail */}
              {isMatteBlack || isDesignerWhite ? (
                /* Crisp flat horizontal designer accent strip (MSZ-EF) */
                <line
                  x1="35"
                  y1="57"
                  x2="285"
                  y2="57"
                  stroke={isMatteBlack ? '#475569' : '#94a3b8'}
                  strokeOpacity={isMatteBlack ? 0.65 : 0.45}
                  strokeWidth="1"
                />
              ) : (
                /* Gentle contoured lower fascia seam (MSZ-AP / MSZ-GL) */
                <path
                  d="M 38 56 Q 160 61 282 56"
                  fill="none"
                  stroke="#94a3b8"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
              )}

              {/* Minimalist subtle emblem on left side */}
              <g
                transform="translate(52, 34)"
                opacity={isMatteBlack ? 0.5 : 0.35}
              >
                <polygon
                  points="4,0 6.5,3.5 4,7 1.5,3.5"
                  fill={isMatteBlack ? '#94a3b8' : '#475569'}
                />
                <polygon
                  points="1.5,4.2 4,7.5 1.5,10.5 -1,7.5"
                  fill={isMatteBlack ? '#94a3b8' : '#475569'}
                />
                <polygon
                  points="6.5,4.2 9,7.5 6.5,10.5 4,7.5"
                  fill={isMatteBlack ? '#94a3b8' : '#475569'}
                />
              </g>

              {/* Subtle illuminated setpoint readout on fascia (confirmed power On) */}
              {displayTemp && (
                <text
                  x="266"
                  y="37"
                  textAnchor="end"
                  fontSize="12.5"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill={isMatteBlack ? palette.highlight : palette.glow}
                  opacity={isMatteBlack ? 0.92 : 0.85}
                  letterSpacing="0.04em"
                >
                  {displayTemp}°
                </text>
              )}

              {/* Status LED (steady mode-tinted when On; pulses when Pending ACK) */}
              <circle
                cx="266"
                cy="49"
                r="5.2"
                fill={ledFill}
                data-pending={isLedPulsing ? 'true' : 'false'}
                className="ac-viz-led-halo"
              />
              <circle
                data-testid={`unit-led-${unitId}`}
                cx="266"
                cy="49"
                r="2.6"
                fill={ledFill}
                opacity={ledOpacity}
                data-pending={isLedPulsing ? 'true' : 'false'}
                className="ac-viz-led-dot"
              />

              {/* Recessed bottom vent discharge bay */}
              <rect
                x="48"
                y="65"
                width="224"
                height="10.5"
                rx="3"
                fill="#070b14"
              />

              {/* Subtle airflow-colored inner bay reflection when confirmed power is On */}
              <rect
                x="52"
                y="66.5"
                width="216"
                height="3"
                rx="1.5"
                fill={airflowPalette.primary}
                opacity={isAirflowVisible ? 0.35 : 0}
                className="transition-opacity duration-500"
              />

              {/* Animated bottom louver flap (strictly driven by confirmed power + vane) */}
              <g
                data-testid={`unit-louver-${unitId}`}
                data-open={isLouverOpen ? 'true' : 'false'}
                data-swing={vane.isSwinging ? 'true' : 'false'}
                className="ac-viz-louver"
              >
                <rect
                  x="50"
                  y="68"
                  width="220"
                  height="6.5"
                  rx="2.2"
                  fill={`url(#${louverGradId})`}
                  stroke={isMatteBlack ? '#475569' : '#94a3b8'}
                  strokeOpacity="0.6"
                  strokeWidth="0.7"
                />
                {/* Crisp leading lip on flap */}
                <line
                  x1="54"
                  y1="73.5"
                  x2="266"
                  y2="73.5"
                  stroke={isMatteBlack ? '#090d16' : '#64748b'}
                  strokeOpacity="0.55"
                  strokeWidth="0.8"
                />
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Inline compact silhouette model picker (persisted per room in localStorage) */}
      {isPickerOpen && (
        <div
          id={`unit-model-picker-${unitId}`}
          data-testid={`unit-model-picker-${unitId}`}
          role="region"
          aria-label={`Select AC visual model for ${roomName}`}
          className="relative z-10 mt-1 mb-2 rounded-2xl border border-slate-700/80 bg-slate-950/92 p-2.5 shadow-xl shadow-black/40 backdrop-blur-md"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Unit Silhouette
            </span>
            <span className="text-[11px] text-slate-500">Saved per room</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {VISUAL_MODEL_OPTIONS.map((option) => {
              const isSelected = option.id === modelId;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`unit-model-option-${unitId}-${option.id}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectModel(option.id)}
                  className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center transition active:scale-[0.98] ${
                    isSelected
                      ? 'border-sky-400/80 bg-sky-500/15 text-sky-100'
                      : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80'
                  }`}
                >
                  {isSelected && (
                    <CheckIcon className="absolute top-2 right-2 h-3.5 w-3.5 text-sky-300" />
                  )}
                  <ModelPreviewThumb modelId={option.id} />
                  <div className="w-full min-w-0">
                    <p className="truncate text-xs font-medium leading-tight">
                      {option.shortLabel}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-slate-400">
                      {option.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
