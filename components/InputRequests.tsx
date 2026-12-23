// update 9: Request input on an opportunity. Server-rendered forms (no client state needed).
import { answerInputAction, requestInputAction, withdrawInputAction } from '@/app/v9-actions';
import { Badge, Icon, Who } from '@/components/ui';
import { ago, fmtDate, nameOf, todayIST } from '@/lib/format';
import { isOverdue } from '@/lib/requests';
import { ANSWERS, type InputRequest, type Member } from '@/lib/types';

const plusDays = (n: number) => { const d = new Date(todayIST() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** "Request input" form: one or more people, a question, an optional due date (default two days ahead). */
export function RequestInputForm({ leadId, members, meId, ret, open }: { leadId: number; members: Member[]; meId: string; ret: string; open?: boolean }) {
  const people = members.filter(m => m.id !== meId);
  return (
    <details className="reqform" open={open}>
      <summary className="btn"><Icon name="ask" />Request input</summary>
      <form action={requestInputAction} className="reqform-body">
        <input type="hidden" name="lead_id" value={leadId} /><input type="hidden" name="return" value={ret} />
        <fieldset className="pickpeople">
          <legend>Ask who? <span className="hint-text">(one or more)</span></legend>
          {people.map(m => (
            <label key={m.id} className="pick"><input type="checkbox" name="to" value={m.id} /><Who name={m.full_name || m.email} m={m} /><span className="muted">{m.org_role || ''}</span></label>
          ))}
        </fieldset>
        <label className="fld">Question<textarea name="question" required maxLength={1000} rows={3} placeholder="e.g. Should we pursue this, or is our turnover too low?" /></label>
        <div className="inline">
          <label className="inline" style={{ fontWeight: 500 }}><input type="checkbox" name="has_due" defaultChecked /> Answer needed by</label>
          <input type="date" name="due_on" defaultValue={plusDays(2)} aria-label="Due date" />
        </div>
        <p className="hint-text" style={{ margin: 0 }}>They see it on their Dashboard under “Awaiting your input”. Their answer is advice, not a Go approval.</p>
        <div><button className="btn btn-primary" type="submit"><Icon name="ask" />Send request</button></div>
      </form>
    </details>
  );
}

/** One request with each person's answer. The person asked answers right here. */
export function RequestCard({ r, members, meId, ret, title }: { r: InputRequest; members: Member[]; meId: string; ret: string; title?: React.ReactNode }) {
  const mine = r.recipients.find(x => x.user_id === meId);
  const done = r.recipients.every(x => x.status === 'Answered');
  const overdue = isOverdue(r);
  const asker = members.find(m => m.id === r.asked_by);
  return (
    <article className={`reqcard${done ? ' done' : ''}`}>
      {title ? <div className="reqtitle">{title}</div> : null}
      <header>
        <span className="inline"><Icon name="ask" /><b>Input requested</b> by <Who name={nameOf(members, r.asked_by)} m={asker} meId={meId} /> · <span className="muted">{ago(r.created_at)}</span></span>
        {r.due_on ? <span className={overdue ? 'due overdue' : 'muted'}>{overdue ? 'Overdue · ' : 'Due '}{fmtDate(r.due_on)}</span> : <span className="muted">No due date</span>}
      </header>
      <p className="q">{r.question}</p>
      <ul className="rcp">
        {r.recipients.map(x => {
          const m = members.find(y => y.id === x.user_id);
          return (
            <li key={x.user_id}>
              <Who name={nameOf(members, x.user_id)} m={m} meId={meId} />
              {x.status === 'Pending' ? <Badge tone="neu">Pending</Badge> : <span><Badge tone={x.answer === 'Yes, pursue' ? 'ok' : x.answer === 'No' ? 'bad' : 'q'}>{x.answer}</Badge>{x.note ? <span className="note"> {x.note}</span> : null} <span className="muted">{x.answered_at ? ago(x.answered_at) : ''}</span></span>}
            </li>
          );
        })}
      </ul>
      {mine && mine.status === 'Pending' ? (
        <form action={answerInputAction} className="answer">
          <input type="hidden" name="request_id" value={r.id} /><input type="hidden" name="return" value={ret} />
          <div className="radios" role="radiogroup" aria-label="Your answer">
            {ANSWERS.map(a => <label key={a}><input type="radio" name="answer" value={a} required />{a}</label>)}
          </div>
          <input type="text" name="note" maxLength={1000} placeholder="Add a note (required for “Need more info”)" aria-label="Note" />
          <div className="inline"><button className="btn btn-primary btn-sm" type="submit">Send answer</button><span className="advice">Advice, not Go approval.</span></div>
        </form>
      ) : null}
      {r.asked_by === meId && !done ? (
        <form action={withdrawInputAction}><input type="hidden" name="request_id" value={r.id} /><input type="hidden" name="return" value={ret} /><button className="btn-link" type="submit">Withdraw request</button></form>
      ) : null}
    </article>
  );
}

/** The panel on an opportunity: open requests first, then answered ones. */
export function InputPanel({ leadId, requests, members, meId, ret, showForm }: { leadId: number; requests: InputRequest[]; members: Member[]; meId: string; ret: string; showForm?: boolean }) {
  const open = requests.filter(r => r.recipients.some(x => x.status === 'Pending'));
  const answered = requests.filter(r => !open.includes(r));
  return (
    <section className="card" aria-labelledby="input-h" data-tour="input-panel">
      <header><div><h2 id="input-h">Input requests</h2><p>Ask people for their view before you propose Go / No-go. Answers are advice.</p></div>{open.length ? <Badge tone="q">{open.length} open</Badge> : null}</header>
      <RequestInputForm open={showForm || undefined} leadId={leadId} members={members} meId={meId} ret={ret} />
      {open.map(r => <RequestCard key={r.id} r={r} members={members} meId={meId} ret={ret} />)}
      {answered.length ? (
        <details><summary className="muted" style={{ cursor: 'pointer' }}>{answered.length} answered request{answered.length === 1 ? '' : 's'}</summary>
          <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>{answered.slice().reverse().map(r => <RequestCard key={r.id} r={r} members={members} meId={meId} ret={ret} />)}</div>
        </details>
      ) : null}
      {!requests.length ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>No requests yet.</p> : null}
    </section>
  );
}
