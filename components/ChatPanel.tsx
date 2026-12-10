'use client';
// update 10 + 11: the Discussion on an item (was "Chat"). Always beside the item; one file can be attached to a message.
// update 10: chat on an opportunity. Refreshes every 5 seconds while the page is visible, so two people see each other's
// messages without reloading. @Name mentions the person (they see it in My follow-ups). Edit or delete your own messages.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chatChangeAction, chatPollAction, chatPostAction, fileCompleteAction, filePrepareAction } from '@/app/v10-actions';
import { put, size } from '@/components/FilesPanel';
import { FILE_MAX_BYTES, FILE_TYPES, type LeadMessage } from '@/lib/types';

export interface ChatMember { id: string; name: string; avatar_kind?: string | null; avatar_value?: string | null; avatar_color?: string | null }

const initials = (n: string) => n.split(/[\s.@]+/).filter(p => /^[A-Za-z]/.test(p)).slice(0, 2).map(p => p[0]!.toUpperCase()).join('') || '?';
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Av({ m }: { m?: ChatMember }) {
  if (m?.avatar_kind === 'character' && m.avatar_value) return <span className="avatar char" aria-hidden="true">{m.avatar_value}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  if (m?.avatar_kind === 'photo' && m.avatar_value?.startsWith('data:image/jpeg;base64,')) return <img className="avatar photo" src={m.avatar_value} alt="" aria-hidden="true" />;
  return <span className="avatar" aria-hidden="true" style={m?.avatar_color ? { background: m.avatar_color, color: 'var(--accent-ink)' } : undefined}>{initials(m?.name || '?')}</span>;
}

export function ChatPanel({ leadId, meId, members, initial, privateItem = false, canAttach = false }: { leadId: number; meId: string; members: ChatMember[]; initial: LeadMessage[]; privateItem?: boolean; canAttach?: boolean }) {
  const [att, setAtt] = useState<{ id: number; name: string; size: number } | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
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
    if ((!text.trim() && !att) || busy || pct !== null) return;
    setBusy(true); setErr('');
    const r = await chatPostAction(leadId, text, reply?.id ?? null, att?.id ?? null);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    if (r.data) merge([r.data]);
    setText(''); setReply(null); setAtt(null);
  };
  // Upload first (straight to private storage), then the message carries the file.
  const attach = async (f: File | undefined) => {
    setErr('');
    if (!f) return;
    const mime = f.type || 'application/octet-stream';
    if (!FILE_TYPES[mime]) return setErr('This file type is not allowed. Use PDF, Word, Excel, PowerPoint, images, CSV, text, ZIP, MP4/WebM video or MP3.');
    if (f.size > FILE_MAX_BYTES) return setErr('Files must be 50 MB or smaller.');
    setPct(0);
    const t = await filePrepareAction(leadId, { name: f.name, size: f.size, mime, restricted: false, note: 'Attached in the discussion' });
    if (!t.ok) { setPct(null); return setErr(t.error); }
    try { await put(t.url, f, t.headers, setPct); } catch (e) { setPct(null); return setErr(e instanceof Error ? e.message : 'Upload failed.'); }
    const c = await fileCompleteAction(t.id, leadId);
    setPct(null);
    if (fileIn.current) fileIn.current.value = '';
    if (!c.ok) return setErr(c.error);
    setAtt({ id: t.id, name: f.name, size: f.size });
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
    <section className="card chat thread" aria-labelledby="chat-h" data-tour="chat">
      <header><div><h2 id="chat-h">Discussion</h2><p>{privateItem ? 'Private: only people who can see this item' : 'Visible to the team'} · updates every 5 s</p></div></header>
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
                {m.file && !m.deleted_at ? <a className="att" href={`/files/${m.file.id}`} title="Download (the link works for 60 seconds)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg><span>{m.file.name}</span><small>{size(m.file.size_bytes)}</small></a> : null}
                {!m.deleted_at && editing !== m.id ? (
                  <div className="acts">
                    <button type="button" className="btn-link" onClick={() => setReply(m)}>Reply</button>
                    {mine ? <><button type="button" className="btn-link" onClick={() => { setEditing(m.id); setEditText(m.body); }}>Edit</button><button type="button" className="btn-link" onClick={() => change(m.id, 'delete')}>Delete</button></> : null}
                  </div>
                ) : null}
              </div>
            </div>
          );
        }) : <p className="muted" style={{ margin: 'auto', textAlign: 'center' }}>No messages yet. Write an update, @mention someone, or attach a file.</p>}
      </div>
      {reply ? <div className="chat-reply">Replying to {nameOf(reply.author)}: “{reply.body.slice(0, 80)}” <button type="button" className="btn-link" onClick={() => setReply(null)}>Cancel</button></div> : null}
      <div className="chat-compose">
        {att ? <div className="att pending"><span>{att.name}</span><small>{size(att.size)}</small><button type="button" className="btn-link" onClick={() => setAtt(null)} aria-label="Remove attachment">×</button></div> : null}
        {pct !== null ? <div className="upbar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Uploading"><i style={{ width: `${pct}%` }} /></div> : null}
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={4000} placeholder="Write an update. @mention to notify. Ctrl/⌘ + Enter to send."
          aria-label="Message" onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } }} />
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <details className="mentionpick">
            <summary className="btn btn-sm">@ Mention</summary>
            <div className="mentionpop">{people.map(p => <button key={p.id} type="button" onClick={e => { setText(t => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${p.name.split(' ')[0]} `); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}><Av m={p} />{p.name}</button>)}</div>
          </details>
          <span className="inline" style={{ gap: 6 }}>
            {canAttach ? <><input ref={fileIn} type="file" hidden accept={Object.keys(FILE_TYPES).join(',')} onChange={e => void attach(e.target.files?.[0])} />
              <button className="btn btn-sm" type="button" disabled={pct !== null || !!att} onClick={() => fileIn.current?.click()} data-tour="attach"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>Attach</button></> : null}
            <button className="btn btn-primary" type="button" disabled={busy || pct !== null || (!text.trim() && !att)} onClick={send}>Send</button>
          </span>
        </div>
        {err ? <p className="formerr" role="alert">{err}</p> : null}
      </div>
    </section>
  );
}
