import { useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { getUsage } from '../lib/api';
import type { Usage } from '../types';
import UsageMeter from './UsageMeter';

interface Props {
  email: string;
  onSignOut: () => void;
}

/** The profile: avatar button -> email, today's usage and sign out. Used on phone and desktop. */
export default function AccountMenu({ email, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Close on navigation, on Escape, and when tapping anywhere else.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onTap = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onTap);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onTap);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Fetch each time the menu opens, so the count is fresh after tailoring. The last value stays on screen meanwhile.
  useEffect(() => {
    if (!open) return;
    let stale = false;
    getUsage()
      .then((u) => {
        if (stale) return;
        setUsage(u);
        setFailed(false);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-expanded={open}
        className="w-10 h-10 rounded-full bg-slate-800 text-amber-400 font-bold uppercase border border-slate-700 flex items-center justify-center hover:border-amber-400/60 active:scale-95 transition"
      >
        {email.charAt(0) || '?'}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 p-2">
          <div className="px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Signed in as</p>
            <p className="text-sm font-semibold truncate">{email}</p>
          </div>
          <div className="mx-3 my-1 border-t border-slate-100" />
          <div className="px-3 py-3">
            {usage ? (
              <UsageMeter usage={usage} />
            ) : failed ? (
              <p className="text-xs text-slate-500">Usage is unavailable right now.</p>
            ) : (
              <div className="space-y-2 animate-pulse" aria-label="Loading usage">
                <div className="h-3 w-24 rounded bg-slate-100" />
                <div className="h-2 rounded-full bg-slate-100" />
              </div>
            )}
          </div>
          <div className="mx-3 my-1 border-t border-slate-100" />
          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-3 py-3 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 active:bg-red-100"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
