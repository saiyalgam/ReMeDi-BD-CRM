'use client';
// Guided tours (update 7, extended in update 10): one tour per role plus one for everyone.
// A step can open a page first (href) and then spotlight an element marked data-tour="…". The tour keeps going across
// pages because it lives in the CRM layout. The role's tour shows once per TOURS_VERSION (finishing or skipping is saved
// on the server); any tour can be replayed from Help or the account menu.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { finishTourAction } from '@/app/onboarding-actions';
import type { Tour, TourKey, TourStep } from '@/lib/tours';

export type { TourStep };
const PAD = 6;
const EVT = 'remedi:tour';

/** Start a tour from anywhere (Help page, account menu). */
export function startTour(key?: TourKey) { window.dispatchEvent(new CustomEvent(EVT, { detail: key })); }

export function ProductTour({ tours, autoKey, name, leadId }: { tours: Record<TourKey, Tour>; autoKey: TourKey | null; name: string; leadId: number | null }) {
  const router = useRouter();
  const [key, setKey] = useState<TourKey | null>(autoKey);
  const [isAuto, setIsAuto] = useState(!!autoKey);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const fallback = autoKey || 'everyone';
  const tour = key ? tours[key] : null;
  // Steps that need an opportunity are skipped when there is none yet.
  const steps: TourStep[] = (tour?.steps || []).filter(s => !(s.href || '').includes('{lead}') || leadId);
  const step = steps[i];
  const hrefOf = (s?: TourStep) => (s?.href ? s.href.replace('{lead}', String(leadId)) : null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const go = (e: Event) => { const k = (e as CustomEvent).detail as TourKey | undefined; setKey(k && tours[k] ? k : fallback); setIsAuto(false); setI(0); };
    window.addEventListener(EVT, go);
    return () => window.removeEventListener(EVT, go);
  }, [tours, fallback]);

  // Open the step's page (if it is not the current one), then wait for its element to appear.
  useEffect(() => {
    if (!step) return;
    setReady(false); setRect(null);
    const href = hrefOf(step);
    if (href) {
      const [p, q] = href.split('?');
      const here = window.location.pathname === p && (!q || window.location.search.includes(q));
      if (!here) router.push(href);
    }
    let tries = 0;
    const look = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
      const [path, query] = href?.split('?') ?? [];
      const onPage = !href || (window.location.pathname === path && (!query || window.location.search.includes(query)));
      const group = el?.closest<HTMLDetailsElement>('details.nav-disclosure');
      if (onPage && group && !group.open) group.open = true;
      const r = el?.getBoundingClientRect();
      if ((el && r && r.width > 0 && onPage) || tries > 30 || (!step.target && onPage)) {
        if (el && r && r.width > 0) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); setRect(el.getBoundingClientRect()); }
        setReady(true); return;
      }
      tries++; timer.current = window.setTimeout(look, 150);
    };
    look();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [key, i]); // eslint-disable-line react-hooks/exhaustive-deps

  const measure = useCallback(() => {
    if (!step?.target) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const r = el?.getBoundingClientRect();
    setRect(el && r && r.width > 0 ? r : null);
  }, [step?.target]);
  useLayoutEffect(() => { if (ready) measure(); }, [ready, measure]);
  useEffect(() => {
    if (!key) return;
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [key, measure]);

  const close = useCallback(() => { setKey(null); if (isAuto) void finishTourAction(); }, [isAuto]);
  const next = useCallback(() => { if (i >= steps.length - 1) close(); else setI(i + 1); }, [i, steps.length, close]);
  const back = useCallback(() => setI(Math.max(0, i - 1)), [i]);

  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [key, close, next, back]);

  if (!key || !tour || !step) return null;
  const first = i === 0, last = i === steps.length - 1;
  const corner = !rect && !!step.href && !first && !last; // a page to look at: keep it visible, card in the corner

  let cardStyle: React.CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  if (rect) {
    const vw = window.innerWidth, vh = window.innerHeight, cw = Math.min(380, vw - 32);
    if (rect.right + 16 + cw < vw && rect.left < vw / 3) cardStyle = { left: rect.right + 16, top: Math.min(Math.max(16, rect.top - 8), vh - 300) };
    else if (rect.bottom + 300 < vh) cardStyle = { left: Math.min(Math.max(16, rect.left + rect.width / 2 - cw / 2), vw - cw - 16), top: rect.bottom + 14 };
    else cardStyle = { left: Math.min(Math.max(16, rect.left + rect.width / 2 - cw / 2), vw - cw - 16), top: Math.max(16, rect.top - 300) };
  } else if (corner) cardStyle = { right: 20, bottom: 20 };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body">
      {rect
        ? <div className="tour-spot" style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }} aria-hidden="true" />
        : corner ? null : <div className="tour-dim" aria-hidden="true" />}
      <div className={`tour-card${rect || corner ? '' : ' center'}`} style={cardStyle}>
        <div className="tour-top">
          <span className="tour-tag">{tour.title} · {first ? 'start' : last ? 'done' : `${i} of ${steps.length - 2}`}</span>
          <button type="button" className="tour-x" onClick={close} aria-label="Close the tour">×</button>
        </div>
        <h3 id="tour-title">{step.title.replace('{name}', name.split(' ')[0] || name)}</h3>
        <p id="tour-body">{step.body}</p>
        {!ready ? <p className="muted" style={{ fontSize: 12, margin: 0 }}>Opening the page…</p> : null}
        <div className="tour-progress" aria-hidden="true"><i style={{ width: `${Math.round(((i + 1) / steps.length) * 100)}%` }} /></div>
        <div className="tour-actions">
          {first ? <button type="button" className="btn" onClick={close}>Skip for now</button> : <button type="button" className="btn" onClick={back}>Back</button>}
          <button type="button" className="btn btn-primary" onClick={next} autoFocus>{first ? 'Show me around' : last ? 'Finish' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}

/** Account-menu item that replays your role's tour. */
export function ReplayTourButton() {
  return <button type="button" onClick={() => { (document.activeElement as HTMLElement | null)?.closest('details')?.removeAttribute('open'); startTour(); }}>Take my role’s tour again</button>;
}

/** Button used on the Help page. */
export function StartTourButton({ k, label = 'Start tour' }: { k: TourKey; label?: string }) {
  return <button type="button" className="btn btn-primary" onClick={() => startTour(k)}>{label}</button>;
}
