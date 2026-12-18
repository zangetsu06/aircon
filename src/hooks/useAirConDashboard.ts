'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { resolvePresetActions, type PresetConfig } from '@/lib/presets';
import type {
  AuthStatusResponse,
  CommandErrorResponse,
  CommandSuccessResponse,
  UnitCommandInput,
  UnitSnapshot,
  UnitsErrorResponse,
  UnitsResult,
} from '@/lib/types';
import { describeCommand } from '@/lib/unit-controls';

const POLL_INTERVAL_MS = 25_000;
const STALE_AFTER_MS = 20_000;

export type AuthGateState = 'checking' | 'locked' | 'unlocked';

export interface PendingCommandState {
  command: UnitCommandInput;
  description: string;
  presetId?: string;
}

export interface FailedCommandState {
  command: UnitCommandInput;
  description: string;
  message: string;
  timedOut: boolean;
  presetId?: string;
}

export interface GlobalDashboardError {
  message: string;
  isMelviewUnavailable: boolean;
}

export interface UnlockResult {
  ok: boolean;
  error?: string;
}

export function useAirConDashboard() {
  const [authState, setAuthState] = useState<AuthGateState>('checking');
  const [units, setUnits] = useState<UnitSnapshot[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAtMs, setLastUpdatedAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [globalError, setGlobalError] = useState<GlobalDashboardError | null>(
    null
  );
  const [pendingByUnitId, setPendingByUnitId] = useState<
    Record<string, PendingCommandState>
  >({});
  const [errorByUnitId, setErrorByUnitId] = useState<
    Record<string, FailedCommandState>
  >({});
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isAllOffPending, setIsAllOffPending] = useState(false);

  const pendingUnitIdsRef = useRef<Set<string>>(new Set());
  const lastUpdatedAtRef = useRef<number | null>(null);
  const isFetchingRef = useRef(false);
  const unitsRef = useRef<UnitSnapshot[]>([]);

  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

  useEffect(() => {
    lastUpdatedAtRef.current = lastUpdatedAtMs;
  }, [lastUpdatedAtMs]);

  const resetToLocked = useCallback(() => {
    pendingUnitIdsRef.current.clear();
    setAuthState('locked');
    setUnits([]);
    setIsInitialLoading(true);
    setIsRefreshing(false);
    setLastUpdatedAtMs(null);
    setGlobalError(null);
    setPendingByUnitId({});
    setErrorByUnitId({});
    setActivePresetId(null);
    setIsAllOffPending(false);
  }, []);

  const fetchUnits = useCallback(
    async (options: { bypassCache?: boolean; silent?: boolean } = {}) => {
      if (isFetchingRef.current && !options.bypassCache) {
        return;
      }
      isFetchingRef.current = true;
      if (!options.silent) {
        setIsRefreshing(true);
      }

      try {
        const url = options.bypassCache ? '/api/units?refresh=1' : '/api/units';
        const res = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
        });

        if (res.status === 401) {
          resetToLocked();
          return;
        }

        if (!res.ok) {
          let errPayload: UnitsErrorResponse | null = null;
          try {
            errPayload = (await res.json()) as UnitsErrorResponse;
          } catch {
            errPayload = null;
          }
          const isUnavailable =
            res.status === 503 ||
            errPayload?.connectionState === 'melview_unavailable';
          setGlobalError({
            message:
              errPayload?.error ||
              'AC service is currently unavailable. Please try again shortly.',
            isMelviewUnavailable: isUnavailable,
          });
          return;
        }

        const data = (await res.json()) as UnitsResult;
        const parsedTime = Date.parse(data.fetchedAt);
        const timestamp = Number.isFinite(parsedTime) ? parsedTime : Date.now();

        setUnits(data.units);
        setLastUpdatedAtMs(timestamp);
        setNowMs(Date.now());
        setGlobalError(null);
      } catch {
        setGlobalError({
          message: 'Network error while reaching Air Con server.',
          isMelviewUnavailable: true,
        });
      } finally {
        isFetchingRef.current = false;
        setIsInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [resetToLocked]
  );

  // Check existing session cookie on initial mount
  useEffect(() => {
    let cancelled = false;

    async function checkAuth() {
      try {
        const res = await fetch('/api/auth', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (cancelled) return;

        if (!res.ok) {
          setAuthState('locked');
          return;
        }

        const data = (await res.json()) as AuthStatusResponse;
        if (cancelled) return;

        if (data.authenticated) {
          setAuthState('unlocked');
        } else {
          setAuthState('locked');
        }
      } catch {
        if (!cancelled) {
          setAuthState('locked');
        }
      }
    }

    void checkAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load units immediately after unlocking
  useEffect(() => {
    if (authState !== 'unlocked') {
      return;
    }
    void fetchUnits({ bypassCache: false });
  }, [authState, fetchUnits]);

  // Visibility-aware background polling + relative "Last updated" ticker
  useEffect(() => {
    if (authState !== 'unlocked') {
      return;
    }

    let pollTimer: number | null = null;
    let clockTimer: number | null = null;

    const stopTimers = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (clockTimer !== null) {
        window.clearInterval(clockTimer);
        clockTimer = null;
      }
    };

    const startTimers = () => {
      stopTimers();
      setNowMs(Date.now());
      clockTimer = window.setInterval(() => {
        setNowMs(Date.now());
      }, 1_000);

      pollTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') {
          return;
        }
        if (pendingUnitIdsRef.current.size > 0) {
          return;
        }
        void fetchUnits({ bypassCache: false, silent: true });
      }, POLL_INTERVAL_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopTimers();
        return;
      }

      startTimers();
      const last = lastUpdatedAtRef.current;
      const isStale = last === null || Date.now() - last >= STALE_AFTER_MS;
      if (isStale && pendingUnitIdsRef.current.size === 0) {
        void fetchUnits({ bypassCache: false, silent: true });
      }
    };

    if (document.visibilityState === 'visible') {
      startTimers();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopTimers();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [authState, fetchUnits]);

  const unlock = useCallback(async (passcode: string): Promise<UnlockResult> => {
    const trimmed = passcode.trim();
    if (!trimmed) {
      return { ok: false, error: 'Please enter the household passcode.' };
    }

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ passcode: trimmed }),
      });

      const data = (await res.json().catch(() => ({}))) as AuthStatusResponse;

      if (!res.ok || !data.authenticated) {
        return {
          ok: false,
          error:
            res.status === 401
              ? 'Incorrect passcode. Please try again.'
              : data.error || 'Could not unlock. Please try again.',
        };
      }

      setIsInitialLoading(true);
      setGlobalError(null);
      setAuthState('unlocked');
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Network error while verifying passcode.',
      };
    }
  }, []);

  const refreshNow = useCallback(async () => {
    await fetchUnits({ bypassCache: true });
  }, [fetchUnits]);

  const replaceUnitSnapshot = useCallback((updated: UnitSnapshot) => {
    setUnits((prev) => {
      const idx = prev.findIndex((u) => u.id === updated.id);
      if (idx === -1) {
        return [...prev, updated];
      }
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const sendUnitCommand = useCallback(
    async (
      unitId: string,
      command: UnitCommandInput,
      options: { description?: string; presetId?: string } = {}
    ): Promise<boolean> => {
      if (pendingUnitIdsRef.current.has(unitId)) {
        return false;
      }

      const description = options.description ?? describeCommand(command);
      pendingUnitIdsRef.current.add(unitId);

      // Explicit pending state — NEVER optimistically mutate confirmed unit state
      setPendingByUnitId((prev) => ({
        ...prev,
        [unitId]: {
          command,
          description,
          presetId: options.presetId,
        },
      }));
      setErrorByUnitId((prev) => {
        if (!(unitId in prev)) return prev;
        const next = { ...prev };
        delete next[unitId];
        return next;
      });

      try {
        const res = await fetch(
          `/api/units/${encodeURIComponent(unitId)}/command`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(command),
          }
        );

        if (res.status === 401) {
          resetToLocked();
          return false;
        }

        if (res.ok) {
          const data = (await res.json()) as CommandSuccessResponse;
          if (data.unit) {
            replaceUnitSnapshot(data.unit);
          }
          const now = Date.now();
          setLastUpdatedAtMs(now);
          setNowMs(now);
          setGlobalError(null);
          return true;
        }

        let errPayload: CommandErrorResponse | null = null;
        try {
          errPayload = (await res.json()) as CommandErrorResponse;
        } catch {
          errPayload = null;
        }

        // Revert cleanly to server-provided lastConfirmedUnit on timeout/error
        if (errPayload?.lastConfirmedUnit) {
          replaceUnitSnapshot(errPayload.lastConfirmedUnit);
        }

        const isTimeout = res.status === 504 || Boolean(errPayload?.timedOut);
        const isMelviewDown =
          res.status === 503 ||
          errPayload?.connectionState === 'melview_unavailable';

        if (isMelviewDown) {
          setGlobalError({
            message:
              errPayload?.error ||
              'AC service is currently unavailable. Please retry in a moment.',
            isMelviewUnavailable: true,
          });
        }

        setErrorByUnitId((prev) => ({
          ...prev,
          [unitId]: {
            command,
            description,
            message: isTimeout
              ? `Didn't confirm within 5s — reverted to last confirmed state.`
              : errPayload?.error ||
                'Command failed — reverted to last confirmed state.',
            timedOut: isTimeout,
            presetId: options.presetId,
          },
        }));

        return false;
      } catch {
        setErrorByUnitId((prev) => ({
          ...prev,
          [unitId]: {
            command,
            description,
            message: 'Connection lost before confirmation — reverted.',
            timedOut: false,
            presetId: options.presetId,
          },
        }));
        return false;
      } finally {
        pendingUnitIdsRef.current.delete(unitId);
        setPendingByUnitId((prev) => {
          if (!(unitId in prev)) return prev;
          const next = { ...prev };
          delete next[unitId];
          return next;
        });
      }
    },
    [replaceUnitSnapshot, resetToLocked]
  );

  const retryUnitCommand = useCallback(
    async (unitId: string) => {
      const failed = errorByUnitId[unitId];
      if (!failed) return;
      await sendUnitCommand(unitId, failed.command, {
        description: failed.description,
        presetId: failed.presetId,
      });
    },
    [errorByUnitId, sendUnitCommand]
  );

  const dismissUnitError = useCallback((unitId: string) => {
    setErrorByUnitId((prev) => {
      if (!(unitId in prev)) return prev;
      const next = { ...prev };
      delete next[unitId];
      return next;
    });
  }, []);

  const triggerPreset = useCallback(
    async (preset: PresetConfig) => {
      const actions = resolvePresetActions(preset, unitsRef.current);
      if (actions.length === 0) return;

      setActivePresetId(preset.id);
      try {
        await Promise.allSettled(
          actions.map(({ unit, command }) =>
            sendUnitCommand(unit.id, command, {
              description: preset.label,
              presetId: preset.id,
            })
          )
        );
      } finally {
        setActivePresetId((current) =>
          current === preset.id ? null : current
        );
      }
    },
    [sendUnitCommand]
  );

  const turnAllOff = useCallback(async () => {
    const runningUnits = unitsRef.current.filter((u) => u.status.power);
    if (runningUnits.length === 0) return;

    setIsAllOffPending(true);
    try {
      await Promise.allSettled(
        runningUnits.map((unit) =>
          sendUnitCommand(
            unit.id,
            { power: false },
            { description: 'Power Off' }
          )
        )
      );
    } finally {
      setIsAllOffPending(false);
    }
  }, [sendUnitCommand]);

  return {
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
  };
}
