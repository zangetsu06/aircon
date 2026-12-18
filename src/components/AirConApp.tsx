'use client';

import { Dashboard } from '@/components/Dashboard';
import { PasscodeGate } from '@/components/PasscodeGate';
import { useAirConDashboard } from '@/hooks/useAirConDashboard';

function BootSkeleton() {
  return (
    <main
      aria-label="Loading Air Con Control"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10"
    >
      <div className="animate-pulse rounded-3xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="h-12 w-12 rounded-2xl bg-slate-800" />
        <div className="mt-5 h-6 w-40 rounded-lg bg-slate-800" />
        <div className="mt-2 h-4 w-56 rounded bg-slate-800/80" />
        <div className="mt-6 h-12 w-full rounded-xl bg-slate-800" />
        <div className="mt-4 h-12 w-full rounded-xl bg-slate-800/70" />
      </div>
    </main>
  );
}

export function AirConApp() {
  const {
    authState,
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
    unlock,
    refreshNow,
    sendUnitCommand,
    retryUnitCommand,
    dismissUnitError,
    triggerPreset,
    turnAllOff,
  } = useAirConDashboard();

  if (authState === 'checking') {
    return <BootSkeleton />;
  }

  if (authState === 'locked') {
    return <PasscodeGate onUnlock={unlock} />;
  }

  return (
    <Dashboard
      units={units}
      isInitialLoading={isInitialLoading}
      isRefreshing={isRefreshing}
      lastUpdatedAtMs={lastUpdatedAtMs}
      nowMs={nowMs}
      globalError={globalError}
      pendingByUnitId={pendingByUnitId}
      errorByUnitId={errorByUnitId}
      activePresetId={activePresetId}
      isAllOffPending={isAllOffPending}
      onRefresh={refreshNow}
      onSendCommand={sendUnitCommand}
      onRetryCommand={retryUnitCommand}
      onDismissError={dismissUnitError}
      onTriggerPreset={triggerPreset}
      onTurnAllOff={turnAllOff}
    />
  );
}
