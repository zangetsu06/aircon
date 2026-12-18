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
  cool: 'border-sky-500/30 bg-sky-500/10 text-sky-200 hover:border-sky-400/50 hover:bg-sky-500/15',
  heat: 'border-orange-500/30 bg-orange-500/10 text-orange-200 hover:border-orange-400/50 hover:bg-orange-500/15',
  dry: 'border-teal-500/30 bg-teal-500/10 text-teal-200 hover:border-teal-400/50 hover:bg-teal-500/15',
  fan: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200 hover:border-indigo-400/50 hover:bg-indigo-500/15',
  auto: 'border-pink-500/30 bg-pink-500/10 text-pink-200 hover:border-pink-400/50 hover:bg-pink-500/15',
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
