'use client';

import { useState } from 'react';
import { AirConVisualizer } from '@/components/AirConVisualizer';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ModeIcon,
  PowerIcon,
  SpinnerIcon,
} from '@/components/Icons';
import type {
  FailedCommandState,
  PendingCommandState,
} from '@/hooks/useAirConDashboard';
import type { UnitCommandInput, UnitMode, UnitSnapshot } from '@/lib/types';
import {
  MODE_LABELS,
  computeSteppedSetpoint,
  formatTemperature,
  getFanLabel,
  getHorizontalVaneLabel,
  getSupportedFanOptions,
  getSupportedHorizontalVaneOptions,
  getSupportedVaneOptions,
  getVaneLabel,
  resolveDisplayConnectionState,
} from '@/lib/unit-controls';

interface UnitCardProps {
  unit: UnitSnapshot;
  isRefreshing: boolean;
  isMelviewUnavailable: boolean;
  pendingCommand?: PendingCommandState;
  failedCommand?: FailedCommandState;
  onSendCommand: (unitId: string, command: UnitCommandInput) => void;
  onRetryCommand: (unitId: string) => void;
  onDismissError: (unitId: string) => void;
}

const MODE_ACCENT: Record<
  UnitMode,
  {
    cardBorder: string;
    pill: string;
    powerActive: string;
    selectedBtn: string;
  }
> = {
  cool: {
    cardBorder: 'border-sky-400/35',
    pill: 'border-sky-400/35 bg-sky-400/12 text-sky-200',
    powerActive:
      'border-sky-300/60 bg-[#38bdf8] text-slate-950 shadow-lg shadow-sky-400/20',
    selectedBtn: 'border-sky-400 bg-sky-400/20 text-sky-100',
  },
  heat: {
    cardBorder: 'border-orange-400/35',
    pill: 'border-orange-400/35 bg-orange-400/12 text-orange-200',
    powerActive:
      'border-orange-300/60 bg-[#fb923c] text-slate-950 shadow-lg shadow-orange-400/20',
    selectedBtn: 'border-orange-400 bg-orange-400/20 text-orange-100',
  },
  dry: {
    cardBorder: 'border-violet-400/35',
    pill: 'border-violet-400/35 bg-violet-400/12 text-violet-200',
    powerActive:
      'border-violet-300/60 bg-[#a78bfa] text-slate-950 shadow-lg shadow-violet-400/20',
    selectedBtn: 'border-violet-400 bg-violet-400/20 text-violet-100',
  },
  fan: {
    cardBorder: 'border-slate-400/40',
    pill: 'border-slate-400/40 bg-slate-400/15 text-slate-200',
    powerActive:
      'border-slate-300/60 bg-[#94a3b8] text-slate-950 shadow-lg shadow-slate-400/20',
    selectedBtn: 'border-slate-400 bg-slate-400/20 text-slate-100',
  },
  auto: {
    cardBorder: 'border-emerald-400/35',
    pill: 'border-emerald-400/35 bg-emerald-400/12 text-emerald-200',
    powerActive:
      'border-emerald-300/60 bg-[#34d399] text-slate-950 shadow-lg shadow-emerald-400/20',
    selectedBtn: 'border-emerald-400 bg-emerald-400/20 text-emerald-100',
  },
};

export function UnitCard({
  unit,
  isRefreshing,
  isMelviewUnavailable,
  pendingCommand,
  failedCommand,
  onSendCommand,
  onRetryCommand,
  onDismissError,
}: UnitCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const { status, capabilities } = unit;
  const isPending = Boolean(pendingCommand);
  const isSyncing = isPending || isRefreshing;

  const badgeMeta = resolveDisplayConnectionState({
    unitConnectionState: unit.connectionState,
    isSyncing,
    isMelviewUnavailable,
  });

  const activeMode: UnitMode = status.mode ?? 'cool';
  const accent = MODE_ACCENT[activeMode];

  const nextDown = computeSteppedSetpoint(
    status.setpoint,
    -1,
    capabilities,
    status.mode
  );
  const nextUp = computeSteppedSetpoint(
    status.setpoint,
    1,
    capabilities,
    status.mode
  );

  const isFanOnlyMode = status.mode === 'fan';
  const canStepDown = !isPending && !isFanOnlyMode && nextDown !== null;
  const canStepUp = !isPending && !isFanOnlyMode && nextUp !== null;

  const fanOptions = getSupportedFanOptions(capabilities, status.fan);
  const vaneOptions = getSupportedVaneOptions(
    capabilities,
    status.vaneVertical
  );
  const horizontalVaneOptions = getSupportedHorizontalVaneOptions(
    capabilities,
    status.vaneHorizontal
  );

  const indoorDisplay = formatTemperature(status.indoorTemp);
  const setpointDisplay = formatTemperature(
    status.setpoint,
    capabilities.tempStep
  );

  return (
    <article
      data-testid={`unit-card-${unit.id}`}
      className={`overflow-hidden rounded-3xl border bg-slate-900/90 shadow-xl shadow-black/30 transition-colors ${
        status.power ? accent.cardBorder : 'border-slate-800/90'
      }`}
    >
      {/* Animated SVG + CSS AC Hero Visualizer (strictly confirmed state) */}
      <AirConVisualizer
        unitId={unit.id}
        roomName={unit.roomName}
        power={status.power}
        standby={status.standby}
        mode={status.mode}
        fan={status.fan}
        vaneVertical={status.vaneVertical}
        vaneHorizontal={status.vaneHorizontal}
        indoorTemp={status.indoorTemp}
        setpoint={status.setpoint}
        isPending={isPending}
      />

      <div className="p-4">
        {/* Card Header: Room name + Explicit Connection Badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold tracking-tight text-white">
              {unit.roomName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {status.power
                ? status.standby
                  ? 'On · Standby'
                  : 'Running'
                : 'Off'}
              {status.outdoorTemp !== null
                ? ` · Outside ${formatTemperature(status.outdoorTemp)}°C`
                : ''}
            </p>
          </div>
          <div className="shrink-0">
            <ConnectionBadge meta={badgeMeta} />
          </div>
        </div>

        {/* Unit Unreachable inline diagnostic helper */}
        {badgeMeta.state === 'unit_unreachable' && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-medium">
                Indoor Wi-Fi adapter is not responding.
              </p>
              <p className="mt-0.5 text-amber-200/80">
                {status.fault
                  ? `Reported fault: ${status.fault}`
                  : 'Check indoor unit power or Wi-Fi connection.'}
              </p>
            </div>
          </div>
        )}

        {/* Primary Temperature & Mode Readout */}
        <div className="mt-3 flex items-end justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/70 px-4 py-3">
          <div>
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Indoor
            </p>
            <p className="mt-0.5 text-3xl font-semibold tracking-tight text-white tabular-nums">
              {indoorDisplay}
              <span className="ml-0.5 text-lg font-normal text-slate-400">
                °C
              </span>
            </p>
          </div>

          <div className="h-10 w-px bg-slate-800" aria-hidden="true" />

          <div>
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Target
            </p>
            <p
              data-testid={`unit-setpoint-${unit.id}`}
              className={`mt-0.5 text-3xl font-semibold tracking-tight tabular-nums ${
                status.power ? 'text-white' : 'text-slate-400'
              }`}
            >
              {isFanOnlyMode ? '—' : setpointDisplay}
              {!isFanOnlyMode && (
                <span className="ml-0.5 text-lg font-normal text-slate-400">
                  °C
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                status.power
                  ? accent.pill
                  : 'border-slate-700/80 bg-slate-800/60 text-slate-400'
              }`}
            >
              <ModeIcon mode={status.mode} className="h-3.5 w-3.5" />
              <span>{status.mode ? MODE_LABELS[status.mode] : 'Unknown'}</span>
            </span>
            <span className="text-[11px] text-slate-400">
              Fan: {getFanLabel(status.fan, capabilities.fanStages)}
            </span>
          </div>
        </div>

        {/* One-Tap Power Toggle & Compact Temperature Stepper (all >= 44px) */}
        <div className="mt-3.5 flex items-center gap-2.5">
          <button
            type="button"
            disabled={isPending}
            aria-pressed={status.power}
            aria-label={
              status.power
                ? `Turn off ${unit.roomName}`
                : `Turn on ${unit.roomName}`
            }
            onClick={() =>
              onSendCommand(unit.id, { power: !status.power })
            }
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border px-3.5 font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${
              status.power
                ? accent.powerActive
                : 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            {pendingCommand?.command.power !== undefined ? (
              <SpinnerIcon className="h-5 w-5" />
            ) : (
              <PowerIcon className="h-5 w-5" />
            )}
            <span className="text-sm">{status.power ? 'On' : 'Off'}</span>
          </button>

          <div className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-950/75 p-1">
            <button
              type="button"
              disabled={!canStepDown}
              aria-label={`Decrease ${unit.roomName} temperature by ${capabilities.tempStep}°C`}
              onClick={() => {
                if (nextDown !== null) {
                  onSendCommand(unit.id, { setpoint: nextDown });
                }
              }}
              className="flex min-h-[44px] min-w-[52px] items-center justify-center rounded-xl bg-slate-800/90 text-xl font-semibold text-white transition hover:bg-slate-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-900 disabled:text-slate-600"
            >
              −
            </button>

            <button
              type="button"
              disabled={!canStepUp}
              aria-label={`Increase ${unit.roomName} temperature by ${capabilities.tempStep}°C`}
              onClick={() => {
                if (nextUp !== null) {
                  onSendCommand(unit.id, { setpoint: nextUp });
                }
              }}
              className="flex min-h-[44px] min-w-[52px] items-center justify-center rounded-xl bg-slate-800/90 text-xl font-semibold text-white transition hover:bg-slate-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-900 disabled:text-slate-600"
            >
              +
            </button>
          </div>
        </div>

        {/* Explicit Pending ACK Status (No Optimistic Lies) */}
        {pendingCommand && (
          <div
            role="status"
            aria-live="polite"
            data-testid={`unit-pending-${unit.id}`}
            className="mt-3 flex items-center gap-2.5 rounded-2xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200"
          >
            <SpinnerIcon className="h-4 w-4 shrink-0 text-sky-300" />
            <div className="min-w-0">
              <p className="font-medium text-sky-100">
                Pending: {pendingCommand.description}
              </p>
              <p className="text-sky-200/80">
                Waiting for AC confirmation...
              </p>
            </div>
          </div>
        )}

        {/* Inline Timeout / Error Revert Banner with Retry */}
        {failedCommand && !pendingCommand && (
          <div
            role="alert"
            data-testid={`unit-error-${unit.id}`}
            className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-100"
          >
            <div className="flex items-start gap-2">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-rose-100">
                  {failedCommand.timedOut
                    ? `Confirmation timed out (${failedCommand.description})`
                    : `Command failed (${failedCommand.description})`}
                </p>
                <p className="mt-0.5 text-rose-200/85">
                  {failedCommand.message}
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRetryCommand(unit.id)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-500 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-rose-400 active:scale-[0.98]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => onDismissError(unit.id)}
                className="flex min-h-[44px] items-center justify-center rounded-xl border border-rose-400/30 bg-rose-950/50 px-3.5 py-2 text-sm font-medium text-rose-200 transition hover:bg-rose-950"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Expandable Unit Controls Accordion */}
      <div className="border-t border-slate-800/80">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={`unit-controls-${unit.id}`}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-slate-300 transition hover:bg-slate-800/40 sm:px-5"
        >
          <span>
            {isExpanded ? 'Hide controls' : 'Mode, fan & airflow controls'}
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isExpanded && (
          <div
            id={`unit-controls-${unit.id}`}
            className="space-y-4 border-t border-slate-800/70 bg-slate-950/45 px-4 py-4 sm:px-5"
          >
            {/* Mode Selector (supported modes only) */}
            <div>
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Mode
              </p>
              <div className="grid grid-cols-3 gap-2">
                {capabilities.modes.map((modeOption) => {
                  const isSelected = status.mode === modeOption;
                  const isRequested = pendingCommand?.command.mode === modeOption;
                  const optAccent = MODE_ACCENT[modeOption];

                  return (
                    <button
                      key={modeOption}
                      type="button"
                      disabled={isPending || isSelected}
                      aria-pressed={isSelected}
                      onClick={() =>
                        onSendCommand(unit.id, { mode: modeOption })
                      }
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed ${
                        isSelected
                          ? optAccent.selectedBtn
                          : isRequested
                            ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80 disabled:opacity-50'
                      }`}
                    >
                      {isRequested ? (
                        <SpinnerIcon className="h-4 w-4 shrink-0" />
                      ) : (
                        <ModeIcon mode={modeOption} className="h-4 w-4 shrink-0" />
                      )}
                      <span>{MODE_LABELS[modeOption]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fan Speed Selector (adapted to capabilities.fanStages) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Fan Speed
                </p>
                <span className="text-xs text-slate-400">
                  {getFanLabel(status.fan, capabilities.fanStages)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {fanOptions.map((option) => {
                  const isSelected = status.fan === option.value;
                  const isRequested = pendingCommand?.command.fan === option.value;

                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={isPending || isSelected}
                      aria-pressed={isSelected}
                      onClick={() =>
                        onSendCommand(unit.id, { fan: option.value })
                      }
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed ${
                        isSelected
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : isRequested
                            ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80 disabled:opacity-50'
                      }`}
                    >
                      {isRequested && <SpinnerIcon className="h-3.5 w-3.5" />}
                      <span>{option.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Up / Down Airflow Selector (only if supported by unit) */}
            {vaneOptions.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Up / Down Airflow
                  </p>
                  <span className="text-xs text-slate-400">
                    {getVaneLabel(status.vaneVertical)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {vaneOptions.map((option) => {
                    const isSelected = status.vaneVertical === option.value;
                    const isRequested =
                      pendingCommand?.command.vaneVertical === option.value;

                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={isPending || isSelected}
                        aria-pressed={isSelected}
                        onClick={() =>
                          onSendCommand(unit.id, { vaneVertical: option.value })
                        }
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed ${
                          isSelected
                            ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                            : isRequested
                              ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                              : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80 disabled:opacity-50'
                        }`}
                      >
                        {isRequested && <SpinnerIcon className="h-3.5 w-3.5" />}
                        <span>{option.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Wide / Horizontal Airflow Selector (only if supported by unit) */}
            {horizontalVaneOptions.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Wide Airflow (Left / Right)
                  </p>
                  <span className="text-xs text-slate-400">
                    {getHorizontalVaneLabel(status.vaneHorizontal)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {horizontalVaneOptions.map((option) => {
                    const isSelected = status.vaneHorizontal === option.value;
                    const isRequested =
                      pendingCommand?.command.vaneHorizontal === option.value;

                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={isPending || isSelected}
                        aria-pressed={isSelected}
                        onClick={() =>
                          onSendCommand(unit.id, {
                            vaneHorizontal: option.value,
                          })
                        }
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed ${
                          isSelected
                            ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                            : isRequested
                              ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                              : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80 disabled:opacity-50'
                        }`}
                      >
                        {isRequested && <SpinnerIcon className="h-3.5 w-3.5" />}
                        <span>{option.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
