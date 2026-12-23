// update 12: the one filter on Team and Insights. The choice lives in the URL (?p=month or ?from=&to=), so it can be
// shared and it carries over between Insights, Team and Work. Plain links and a GET form: no client code needed.
import Link from 'next/link';
import type { Period } from '@/lib/insights';

const OPTIONS = [['week', 'This week'], ['month', 'This month'], ['quarter', 'This quarter']] as const;

export function PeriodPicker({ base, period, today }: { base: string; period: Period; today: string }) {
  return (
    <div className="period" role="group" aria-label="Period">
      <div className="seg">
        {OPTIONS.map(([k, label]) => (
          <Link key={k} href={k === 'week' ? base : `${base}?p=${k}`} aria-current={period.key === k ? 'true' : undefined}>{label}</Link>
        ))}
        <details className="period-custom" open={period.key === 'custom' || undefined}>
          <summary aria-current={period.key === 'custom' ? 'true' : undefined}>Pick dates</summary>
          <form action={base} method="get" className="inline">
            <label className="sr-only" htmlFor="pf">From</label><input id="pf" type="date" name="from" defaultValue={period.from} max={today} required />
            <label className="sr-only" htmlFor="pt">To</label><input id="pt" type="date" name="to" defaultValue={period.to} max={today} required />
            <button className="btn btn-sm" type="submit">Show</button>
          </form>
        </details>
      </div>
      <span className="muted period-label">{period.label}</span>
    </div>
  );
}
