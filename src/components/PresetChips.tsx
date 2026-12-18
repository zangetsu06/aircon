'use client';

import {
  HOUSEHOLD_PRESETS,
  resolvePresetActions,
  type PresetConfig,
} from '@/lib/presets';
import type { UnitSnapshot } from '@/lib/types';
import { ModeIcon, SpinnerIcon } from '@/components/Icons';

interface PresetChipsProps {
  units: UnitSnapshot[];
  activePresetId: string | null;
  hasAnyPending: boolean;
  onTriggerPreset: (preset: PresetConfig) => void;
}

const ACCENT_STYLES = {
  cool: 'border-sky-400/35 bg-sky-400/10 text-sky-200 hover:border-sky-400/55 hover:bg-sky-400/15',
  heat: 'border-orange-400/35 bg-orange-400/10 text-orange-200 hover:border-orange-400/55 hover:bg-orange-400/15',
  dry: 'border-violet-400/35 bg-violet-400/10 text-violet-200 hover:border-violet-400/55 hover:bg-violet-400/15',
  fan: 'border-slate-400/40 bg-slate-400/12 text-slate-200 hover:border-slate-300/60 hover:bg-slate-400/20',
  auto: 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200 hover:border-emerald-400/55 hover:bg-emerald-400/15',
} as const;

export function PresetChips({
  units,
  activePresetId,
  hasAnyPending,
  onTriggerPreset,
}: PresetChipsProps) {
  if (units.length === 0) {
    return null;
  }

  return (
    <section aria-label="Quick presets">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Quick Presets
        </h2>
      </div>
      <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {HOUSEHOLD_PRESETS.map((preset) => {
          const actions = resolvePresetActions(preset, units);
          const isSupported = actions.length > 0;
          const isThisPending = activePresetId === preset.id;
          const isDisabled = !isSupported || hasAnyPending;

          return (
            <button
              key={preset.id}
              type="button"
              disabled={isDisabled}
              onClick={() => onTriggerPreset(preset)}
              title={
                isSupported
                  ? preset.subtitle
                  : 'Mode not supported by discovered unit(s)'
              }
              className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-left text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${ACCENT_STYLES[preset.modeAccent]}`}
            >
              {isThisPending ? (
                <SpinnerIcon className="h-4 w-4 shrink-0" />
              ) : (
                <ModeIcon mode={preset.modeAccent} className="h-4 w-4 shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {isThisPending ? 'Applying...' : preset.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
