'use client';
/** Ticks or clears every box that belongs to one form. */
export function TickAll({ form }: { form: string }) {
  return <label className="inline tickall"><input type="checkbox" className="tick" onChange={e => document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${form}"]`).forEach(b => { b.checked = e.target.checked; })} />Tick all</label>;
}
