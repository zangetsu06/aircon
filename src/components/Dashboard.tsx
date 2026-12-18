'use client';

import { ConnectionBadge } from '@/components/ConnectionBadge';
import {
  AlertTriangleIcon,
  PowerIcon,
  RefreshIcon,
  SpinnerIcon,
} from '@/components/Icons';
import { PresetChips } from '@/components/PresetChips';
import { UnitCard } from '@/components/UnitCard';
import type {
  FailedCommandState,
  GlobalDashboardError,
  PendingCommandState,
} from '@/hooks/useAirConDashboard';
import type { PresetConfig } from '@/lib/presets';
import type { UnitCommandInput, UnitSnapshot } from '@/lib/types';
import { formatRelativeAge } from '@/lib/unit-controls';

interface DashboardProps {
  units: UnitSnapshot[];
  isInitialLoading: boolean;
  isRefreshing: boolean;
  lastUpdatedAtMs: number | null;
  nowMs: number;
  globalError: GlobalDashboardError | null;
  pendingByUnitId: Record<string, PendingCommandState>;
  errorByUnitId: Record<string, FailedCommandState>;
  activePresetId: string | null;
  isAllOffPending: boolean;
  onRefresh: () => void;
  onSendCommand: (unitId: string, command: UnitCommandInput) => void;
  onRetryCommand: (unitId: string) => void;
  onDismissError: (unitId: string) => void;
  onTriggerPreset: (preset: PresetConfig) => void;
  onTurnAllOff: () => void;
}

function UnitCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="animate-pulse overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/80"
    >
      <div className="flex h-[204px] items-center justify-center border-b border-slate-800/80 bg-slate-950/70 px-6">
        <div className="h-16 w-64 rounded-2xl bg-slate-800/80" />
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="h-5 w-32 rounded-lg bg-slate-800" />
            <div className="h-3 w-20 rounded bg-slate-800/80" />
          </div>
          <div className="h-6 w-32 rounded-full bg-slate-800" />
        </div>

        <div className="mt-3 h-20 rounded-2xl bg-slate-950/70" />

        <div className="mt-3.5 flex gap-2.5">
          <div className="h-12 flex-1 rounded-2xl bg-slate-800" />
          <div className="h-12 w-32 rounded-2xl bg-slate-800/80" />
        </div>
      </div>
    </div>
  );
}

export function Dashboard({
  units,
  isInitialLoading,
  isRefreshing,
  lastUpdatedAtMs,
  nowMs,
  globalError,
  pendingByUnitId,
  errorByUnitId,
  activePresetId,
  isAllOffPending,
  onRefresh,
  onSendCommand,
  onRetryCommand,
  onDismissError,
  onTriggerPreset,
  onTurnAllOff,
}: DashboardProps) {
  const runningCount = units.filter((u) => u.status.power).length;
  const hasAnyPending = Object.keys(pendingByUnitId).length > 0;
  const showAllOffBar = !isInitialLoading && units.length > 1;
  const relativeAge = formatRelativeAge(lastUpdatedAtMs, nowMs);

  return (
    <div
      className={`mx-auto flex min-h-dvh w-full max-w-md flex-col ${
        showAllOffBar ? 'pb-24' : 'pb-8'
      }`}
    >
      {/* Compact Header with Refresh & "Last updated" */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#090d16]/92 px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Air Con
            </h1>
            <p
              data-testid="last-updated"
              className="text-xs text-slate-400 tabular-nums"
            >
              {isRefreshing ? 'Refreshing...' : relativeAge}
            </p>
          </div>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={onRefresh}
            aria-label="Refresh unit status"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 active:scale-95 disabled:opacity-60"
          >
            <RefreshIcon
              className={`h-4 w-4 text-sky-400 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-5 px-4 pt-4">
        {/* Global Service Unavailable Diagnostics Banner */}
        {globalError && (
          <section
            role="alert"
            className="rounded-3xl border border-rose-500/40 bg-rose-500/10 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <ConnectionBadge
                meta={{
                  state: 'melview_unavailable',
                  label: 'Unavailable',
                }}
              />
              <button
                type="button"
                disabled={isRefreshing}
                onClick={onRefresh}
                className="flex min-h-[44px] items-center justify-center rounded-xl bg-rose-500/20 px-3.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-50"
              >
                Retry
              </button>
            </div>
            <p className="mt-2.5 flex items-start gap-2 text-xs leading-relaxed text-rose-200">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{globalError.message}</span>
            </p>
          </section>
        )}

        {/* Top One-Tap Preset Chips */}
        {!isInitialLoading && units.length > 0 && (
          <PresetChips
            units={units}
            activePresetId={activePresetId}
            hasAnyPending={hasAnyPending}
            onTriggerPreset={onTriggerPreset}
          />
        )}

        {/* Room Cards or Initial Skeletons */}
        <section aria-label="Air conditioner units" className="space-y-4">
          {isInitialLoading ? (
            <>
              <UnitCardSkeleton />
              <UnitCardSkeleton />
            </>
          ) : units.length === 0 ? (
            <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 text-center">
              <p className="text-base font-medium text-white">
                No AC units found
              </p>
              <p className="mt-1.5 text-sm text-slate-400">
                {globalError
                  ? 'Could not load rooms while the service is unavailable.'
                  : 'No rooms were returned for this account.'}
              </p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-sky-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                Try Refreshing
              </button>
            </div>
          ) : (
            units.map((unit) => (
              <UnitCard
                key={unit.id}
                unit={unit}
                isRefreshing={isRefreshing}
                isMelviewUnavailable={Boolean(
                  globalError?.isMelviewUnavailable
                )}
                pendingCommand={pendingByUnitId[unit.id]}
                failedCommand={errorByUnitId[unit.id]}
                onSendCommand={onSendCommand}
                onRetryCommand={onRetryCommand}
                onDismissError={onDismissError}
              />
            ))
          )}
        </section>
      </main>

      {/* Bottom Thumb-Zone Master Action: All Off (shown only for 2+ units) */}
      {showAllOffBar && (
        <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800/80 bg-[#090d16]/94 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto max-w-md">
            <button
              type="button"
              disabled={runningCount === 0 || isAllOffPending || hasAnyPending}
              onClick={onTurnAllOff}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900/90 disabled:text-slate-500"
            >
              {isAllOffPending ? (
                <>
                  <SpinnerIcon className="h-4 w-4 text-rose-200" />
                  <span>Turning All Off...</span>
                </>
              ) : (
                <>
                  <PowerIcon className="h-4 w-4" />
                  <span>
                    {runningCount > 0
                      ? `All Off (${runningCount} running)`
                      : 'All Units Off'}
                  </span>
                </>
              )}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
