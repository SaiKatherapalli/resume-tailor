import type { Usage } from '../types';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "Resumes today: 3 / 20" with a bar. Turns orange when few are left and red at the limit. */
export default function UsageMeter({ usage }: { usage: Usage }) {
  const { used_today: used, daily_limit: limit, next_slot_at: nextSlot } = usage;
  const left = Math.max(limit - used, 0);
  const percent = limit > 0 ? Math.min((used / limit) * 100, 100) : 100;
  const full = left === 0;
  const low = !full && left <= Math.ceil(limit * 0.2);
  const barColor = full ? 'bg-red-500' : low ? 'bg-orange-500' : 'bg-amber-500';

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Resumes today</p>
        <p className="text-sm font-semibold tabular-nums">
          {used} <span className="text-slate-400">/ {limit}</span>
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Resumes tailored today"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden"
      >
        <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${percent}%` }} />
      </div>
      <p className={`mt-2 text-xs ${full ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
        {full
          ? nextSlot
            ? `Limit reached. You can tailor again at ${time(nextSlot)}.`
            : 'Limit reached. Try again later.'
          : `${left} left in the last 24 hours.`}
      </p>
    </div>
  );
}
