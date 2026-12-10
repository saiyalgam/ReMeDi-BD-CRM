'use client';
// update 10: chat on an opportunity. Refreshes every 5 seconds while the page is visible, so two people see each other's
// messages without reloading. @Name mentions the person (they see it in My follow-ups). Edit or delete your own messages.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chatChangeAction, chatPollAction, chatPostAction } from '@/app/v10-actions';
import type { LeadMessage } from '@/lib/types';

export interface ChatMember { id: string; name: string; avatar_kind?: string | null; avatar_value?: string | null; avatar_color?: string | null }

const initials = (n: string) => n.split(/[\s.@]+/).filter(p => /^[A-Za-z]/.test(p)).slice(0, 2).map(p => p[0]!.toUpperCase()).join('') || '?';
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Av({ m }: { m?: ChatMember }) {
  if (m?.avatar_kind === 'character' && m.avatar_value) return <span className="avatar char" aria-hidden="true">{m.avatar_value}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  if (m?.avatar_kind === 'photo' && m.avatar_value?.startsWith('data:image/jpeg;base64,')) return <img className="avatar photo" src={m.avatar_value} alt="" aria-hidden="true" />;
  return <span className="avatar" aria-hidden="true" style={m?.avatar_color ? { background: m.avatar_color, color: 'var(--accent-ink)' } : undefined}>{initials(m?.name || '?')}</span>;
}

export function ChatPanel({ leadId, meId, members, initial }: { leadId: number; meId: string; members: ChatMember[]; initial: LeadMessage[] }) {
  const [msgs, setMsgs] = useState<LeadMessage[]>(initial);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<LeadMessage | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(initial.reduce((m, x) => Math.max(m, x.id), 0));
  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const nameOf = (id: string) => (id === meId ? 'Me' : byId.get(id)?.name.split(' ')[0] || 'Former member');

  const merge = useCallback((list: LeadMessage[]) => {
    if (!list.length) return;
    setMsgs(cur => { const map = new Map(cur.map(m => [m.id, m])); for (const m of list) map.set(m.id, m); return [...map.values()].sort((a, b) => a.id - b.id); });
    last.current = Math.max(last.current, ...list.map(m => m.id));
  }, []);
  const poll = useCallback(async () => { const r = await chatPollAction(leadId, last.current); if (r.ok && r.data) merge(r.data); }, [leadId, merge]);

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void poll(); }, 5000);
    return () => clearInterval(t);
  }, [poll]);
  // keep the newest message in view (scroll only the message list, never the page)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length]);

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true); setErr('');
    const r = await chatPostAction(leadId, text, reply?.id ?? null);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    if (r.data) merge([r.data]);
    setText(''); setReply(null);
  };
  const change = async (id: number, op: 'edit' | 'delete') => {
    if (op === 'delete' && !window.confirm('Delete this message? A “(deleted)” line stays in the chat.')) return;
    const r = await chatChangeAction(id, op, editText);
    if (!r.ok) { setErr(r.error); return; }
    setEditing(null);
    // fetch the changed row again
    const all = await chatPollAction(leadId, 0); if (all.ok && all.data) { setMsgs(all.data); }
  };
  const render = (t: string) => t.split(/(@[A-Za-z][A-Za-z.]{1,40})/g).map((p, i) => (p.startsWith('@') ? <span key={i} className="mention">{p}</span> : p));
  const people = members.filter(m => m.id !== meId);

  return (
    <section className="card chat" aria-labelledby="chat-h" data-tour="chat">
      <header><div><h2 id="chat-h">Chat</h2><p>Talk about this opportunity here instead of WhatsApp. Everyone who can see the opportunity can read it.</p></div><span className="muted" style={{ fontSize: 12 }}>Updates every 5 s</span></header>
      <div className="chat-msgs" ref={box} aria-live="polite">
        {msgs.length ? msgs.map(m => {
          const mine = m.author === meId;
          const parent = m.reply_to ? msgs.find(x => x.id === m.reply_to) : null;
          return (
            <div key={m.id} className={`chat-msg${mine ? ' mine' : ''}${m.deleted_at ? ' deleted' : ''}${m.mentions.includes(meId) ? ' tagged' : ''}`}>
              <Av m={byId.get(m.author)} />
              <div className="bubble">
                <div className="meta"><b>{nameOf(m.author)}</b><span className="muted">{time(m.created_at)}{m.edited_at ? ' · edited' : ''}{m.via_api ? ' · via API' : ''}</span></div>
                {parent ? <div className="quote">↪ {nameOf(parent.author)}: {parent.body.slice(0, 90)}</div> : null}
                {editing === m.id ? (
                  <div className="chat-edit">
                    <textarea value={editText} onChange={e => setEditText(e.target.value)} rows={2} maxLength={4000} aria-label="Edit message" />
                    <div className="inline"><button className="btn btn-sm btn-primary" type="button" onClick={() => change(m.id, 'edit')}>Save</button><button className="btn btn-sm" type="button" onClick={() => setEditing(null)}>Cancel</button></div>
                  </div>
                ) : <div className="txt">{render(m.body)}</div>}
                {!m.deleted_at && editing !== m.id ? (
                  <div className="acts">
                    <button type="button" className="btn-link" onClick={() => setReply(m)}>Reply</button>
                    {mine ? <><button type="button" className="btn-link" onClick={() => { setEditing(m.id); setEditText(m.body); }}>Edit</button><button type="button" className="btn-link" onClick={() => change(m.id, 'delete')}>Delete</button></> : null}
                  </div>
                ) : null}
              </div>
            </div>
          );
        }) : <p className="muted" style={{ margin: 'auto', textAlign: 'center' }}>No messages yet. Start the conversation — @mention someone to bring them in.</p>}
      </div>
      {reply ? <div className="chat-reply">Replying to {nameOf(reply.author)}: “{reply.body.slice(0, 80)}” <button type="button" className="btn-link" onClick={() => setReply(null)}>Cancel</button></div> : null}
      <div className="chat-compose">
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={4000} placeholder="Write a message. @Name to mention someone. Ctrl/⌘ + Enter to send."
          aria-label="Message" onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } }} />
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <details className="mentionpick">
            <summary className="btn btn-sm">@ Mention</summary>
            <div className="mentionpop">{people.map(p => <button key={p.id} type="button" onClick={e => { setText(t => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${p.name.split(' ')[0]} `); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}><Av m={p} />{p.name}</button>)}</div>
          </details>
          <button className="btn btn-primary" type="button" disabled={busy || !text.trim()} onClick={send}>Send</button>
        </div>
        {err ? <p className="formerr" role="alert">{err}</p> : null}
      </div>
    </section>
  );
}
