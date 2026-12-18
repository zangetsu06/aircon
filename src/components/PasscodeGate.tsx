'use client';

import { useState, type FormEvent } from 'react';
import {
  AlertTriangleIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  SpinnerIcon,
} from '@/components/Icons';
import type { UnlockResult } from '@/hooks/useAirConDashboard';

interface PasscodeGateProps {
  onUnlock: (passcode: string) => Promise<UnlockResult>;
}

export function PasscodeGate({ onUnlock }: PasscodeGateProps) {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await onUnlock(passcode);
    setIsSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Incorrect passcode.');
    } else {
      setPasscode('');
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl shadow-black/40">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/10 text-sky-300">
          <LockIcon className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">
          Air Con Control
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
          Enter your household passcode to view and control your Mitsubishi AC
          units.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="household-passcode"
              className="block text-xs font-medium tracking-wide text-slate-300 uppercase"
            >
              Passcode
            </label>
            <div className="relative mt-2">
              <input
                id="household-passcode"
                name="passcode"
                type={showPasscode ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                disabled={isSubmitting}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Enter passcode"
                className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pr-12 pl-4 text-base text-white placeholder:text-slate-500 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/30 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                className="absolute top-1/2 right-1 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:text-slate-200 focus:ring-2 focus:ring-sky-400/50 focus:outline-none"
              >
                {showPasscode ? (
                  <EyeOffIcon className="h-5 w-5" />
                ) : (
                  <EyeIcon className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-200"
            >
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || passcode.trim().length === 0}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-base font-semibold text-slate-950 transition hover:bg-sky-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {isSubmitting ? (
              <>
                <SpinnerIcon className="h-5 w-5 text-slate-950" />
                <span>Unlocking...</span>
              </>
            ) : (
              <span>Unlock Dashboard</span>
            )}
          </button>
        </form>
      </section>
    </main>
  );
}
