import { PageHead } from '@/components/ui';
import { StartTourButton } from '@/components/ProductTour';
import { getSession } from '@/lib/data';
import { TOURS, tourFor, type TourKey } from '@/lib/tours';

export const metadata = { title: 'Help & tours' };
const ORDER: TourKey[] = ['everyone', 'bd', 'manager', 'leadership', 'admin'];

// The onboarding outline: every tour, step by step, so people can read it as well as take it.
export default async function HelpPage() {
  const s = (await getSession())!;
  const mine = tourFor(s.orgRole, s.user.role === 'admin');
  return (
    <>
      <PageHead eyebrow="Help" title="Help & guided tours" crumbs={[{ href: '/', label: 'Dashboard' }]}>
        One tour for everyone, and one for each role. A tour opens the right pages and points at each button as it explains it. Your role’s tour is first; you can take any of them.
      </PageHead>
      <div style={{ display: 'grid', gap: 18 }}>
        {[mine, ...ORDER.filter(k => k !== mine)].map(k => {
          const t = TOURS[k];
          const steps = t.steps.slice(1, -1);
          return (
            <section key={k} className={`card tourcard${k === mine ? ' mine' : ''}`} aria-labelledby={`t-${k}`}>
              <header>
                <div><div className="eyebrow">{k === mine ? 'Your tour · ' : ''}{t.who} · about {t.minutes} min · {steps.length} steps</div><h2 id={`t-${k}`}>{t.title}</h2><p>{t.summary}</p></div>
                <StartTourButton k={k} label={k === mine ? 'Start my tour' : 'Start tour'} />
              </header>
              <details>
                <summary className="muted" style={{ cursor: 'pointer' }}>Read the outline</summary>
                <ol className="touroutline">{steps.map((st, n) => <li key={n}><b>{st.title}</b><span>{st.body}</span></li>)}</ol>
              </details>
            </section>
          );
        })}
      </div>
    </>
  );
}
