'use client';
// update 10: files on an opportunity. Upload goes straight to private storage with a one-time link (with a progress bar);
// download opens a 60-second link after the CRM checks you may see the file. Restricted files are hidden from roles
// without "See restricted tender documents".
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fileCompleteAction, fileDeleteAction, filePrepareAction } from '@/app/v10-actions';
import { FILE_MAX_BYTES, FILE_TYPES, type LeadFile } from '@/lib/types';

export const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b > 1024 ? `${Math.round(b / 1024)} kB` : `${b} B`);

export function put(url: string, file: File, headers: Record<string, string>, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Upload failed (${x.status}).`)));
    x.onerror = () => reject(new Error('Upload failed: check your connection.'));
    x.send(file);
  });
}

export function FilesPanel({ leadId, files, names, canEdit, canRestricted }: { leadId: number; files: LeadFile[]; names: Record<string, string>; canEdit: boolean; canRestricted: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [restricted, setRestricted] = useState(false);
  const [note, setNote] = useState('');
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const accept = Object.keys(FILE_TYPES).join(',');

  const upload = async (f: File | undefined) => {
    setErr('');
    if (!f) return;
    const mime = f.type || 'application/octet-stream';
    if (!FILE_TYPES[mime]) return setErr('This file type is not allowed. Use PDF, Word, Excel, PowerPoint, images, CSV, text, ZIP, MP4/WebM video or MP3.');
    if (f.size > FILE_MAX_BYTES) return setErr('Files must be 50 MB or smaller.');
    setPct(0);
    const t = await filePrepareAction(leadId, { name: f.name, size: f.size, mime, restricted, note });
    if (!t.ok) { setPct(null); return setErr(t.error); }
    try { await put(t.url, f, t.headers, setPct); }
    catch (e) { setPct(null); return setErr(e instanceof Error ? e.message : 'Upload failed.'); }
    const c = await fileCompleteAction(t.id, leadId);
    setPct(null);
    if (!c.ok) return setErr(c.error);
    setNote(''); setRestricted(false);
    if (input.current) input.current.value = '';
    router.refresh();
  };
  const remove = async (id: number, name: string) => {
    if (!window.confirm(`Delete “${name}”? It is removed from storage; the history keeps a line that it was deleted.`)) return;
    const r = await fileDeleteAction(id, leadId);
    if (!r.ok) setErr(r.error); else router.refresh();
  };

  return (
    <section className="card" aria-labelledby="files-h" data-tour="files">
      <header><div><h2 id="files-h">Files</h2><p>Tender PDFs, annexures, proposals, photos or short videos, kept in private storage. Up to 50 MB each.{canRestricted ? '' : ' Restricted files are hidden for your role.'}</p></div></header>
      {files.length ? (
        <div className="tbl-wrap"><table className="tbl plain">
          <thead><tr><th>File</th><th>Type · size</th><th>Added</th><th /></tr></thead>
          <tbody>{files.map(f => (
            <tr key={f.id}>
              <td style={{ minWidth: 200 }}><a href={`/files/${f.id}`} rel="noopener"><b>{f.name}</b></a>{f.restricted ? <> <span className="badge b-neu">Restricted</span></> : null}{f.via_api ? <> <span className="badge b-out">via API</span></> : null}{f.note ? <div className="sub">{f.note}</div> : null}</td>
              <td>{FILE_TYPES[f.mime_type] || f.mime_type} · {size(f.size_bytes)}</td>
              <td className="sub">{names[f.uploaded_by || ''] || '—'}<br />{new Date(f.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              <td className="acts"><a className="btn btn-sm" href={`/files/${f.id}`}>Download</a>{canEdit ? <button type="button" className="btn btn-sm btn-bad" onClick={() => remove(f.id, f.name)}>Delete</button> : null}</td>
            </tr>))}</tbody>
        </table></div>
      ) : <p className="muted" style={{ margin: 0 }}>No files yet.</p>}
      {canEdit ? (
        <div className="upload-row" data-tour="file-upload">
          <label className="fld">Add a file<input ref={input} type="file" accept={accept} disabled={pct !== null} onChange={e => upload(e.target.files?.[0])} /></label>
          <input type="text" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Note (optional), e.g. Corrigendum 2 from GeM" aria-label="Note for the file" />
          {canRestricted ? <label className="inline" style={{ fontWeight: 500 }}><input type="checkbox" checked={restricted} onChange={e => setRestricted(e.target.checked)} /> Restricted (financial, banking, personal)</label> : null}
          {pct !== null ? <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /><span>{pct}%</span></div> : null}
          {err ? <p className="formerr" role="alert">{err}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
