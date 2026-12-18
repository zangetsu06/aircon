import type { ConnectionBadgeMeta } from '@/lib/unit-controls';
import { SpinnerIcon } from '@/components/Icons';

const BADGE_STYLES = {
  connected: {
    pill: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  syncing: {
    pill: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
    dot: 'bg-sky-400',
  },
  unit_unreachable: {
    pill: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    dot: 'bg-amber-400',
  },
  melview_unavailable: {
    pill: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    dot: 'bg-rose-400',
  },
} as const;

export function ConnectionBadge({ meta }: { meta: ConnectionBadgeMeta }) {
  const style = BADGE_STYLES[meta.state];

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tracking-tight ${style.pill}`}
    >
      {meta.state === 'syncing' ? (
        <SpinnerIcon className="h-3 w-3 shrink-0 text-sky-300" />
      ) : (
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`}
          aria-hidden="true"
        />
      )}
      <span>{meta.label}</span>
    </span>
  );
}
