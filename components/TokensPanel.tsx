'use client';
// update 10: personal API tokens on the Profile page. The token is shown ONCE after creating it; copy it then.
import { useActionState, useState } from 'react';
import { tokenCreateAction, tokenRevokeAction } from '@/app/v10-actions';
import { API_SCOPES, SCOPE_INFO, type ApiToken } from '@/lib/types';

const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function TokensPanel({ tokens, perms }: { tokens: ApiToken[]; perms: string[] }) {
  const [state, create, pending] = useActionState(tokenCreateAction, null);
  const [copied, setCopied] = useState(false);
  const usable = API_SCOPES.filter(s => perms.includes(SCOPE_INFO[s].perm));
  const now = Date.now();
  return (
    <section className="card" aria-labelledby="tok-h" data-tour="tokens" style={{ maxWidth: 820 }}>
      <header><div><h2 id="tok-h">API tokens</h2><p>For scripts and other tools that read or post to the CRM as you. A token can only do what you can do, and only what you tick below. Keep it secret like a password.</p></div></header>
      {state?.ok && state.token ? (
        <div className="tokenonce" role="status">
          <b>Copy your token now. It will not be shown again.</b>
          <code>{state.token}</code>
          <div className="inline"><button type="button" className="btn btn-primary btn-sm" onClick={() => { void navigator.clipboard?.writeText(state.token!); setCopied(true); }}>{copied ? 'Copied' : 'Copy token'}</button>
            <span className="muted" style={{ fontSize: 12.5 }}>Send it as the header <code>Authorization: Bearer …</code>. Never put it in a URL, email or chat.</span></div>
        </div>
      ) : null}
      {state && !state.ok ? <p className="formerr" role="alert">{state.error}</p> : null}
      <details className="reqform">
        <summary className="btn">+ New token</summary>
        <form action={create} className="reqform-body">
          <label className="fld">Name<input type="text" name="name" required maxLength={80} placeholder="e.g. Laptop script, n8n chat bot" /></label>
          <fieldset className="pickpeople scopes"><legend>What it may do</legend>
            {API_SCOPES.map(s => {
              const ok = usable.includes(s);
              return <label key={s} className="pick" style={ok ? undefined : { opacity: 0.5 }}><input type="checkbox" name="scopes" value={s} disabled={!ok} defaultChecked={ok && s.endsWith(':read')} /><span><code>{s}</code> · {SCOPE_INFO[s].label}</span>{ok ? null : <span className="muted">Not allowed for your role</span>}</label>;
            })}
          </fieldset>
          <label className="fld">Expires after<select name="days" defaultValue="30"><option value="7">7 days</option><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days (maximum)</option></select></label>
          <div><button className="btn btn-primary" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create token'}</button></div>
        </form>
      </details>
      {tokens.length ? (
        <div className="tbl-wrap"><table className="tbl plain">
          <thead><tr><th>Name</th><th>Scopes</th><th>Created · expires</th><th>Last used</th><th /></tr></thead>
          <tbody>{tokens.map(t => {
            const state = t.revoked_at ? 'Revoked' : Date.parse(t.expires_at) < now ? 'Expired' : 'Active';
            return (
              <tr key={t.id}>
                <td><b>{t.name}</b><div className="sub mono">{t.prefix}…</div></td>
                <td className="sub">{t.scopes.join(', ')}</td>
                <td className="sub">{d(t.created_at)} · {d(t.expires_at)}</td>
                <td className="sub">{t.last_used_at ? d(t.last_used_at) : 'Never'}</td>
                <td className="acts">{state === 'Active' ? <form action={tokenRevokeAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm btn-bad" type="submit">Revoke</button></form> : <span className={`badge ${state === 'Revoked' ? 'b-bad' : 'b-neu'}`}>{state}</span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <p className="muted" style={{ margin: 0 }}>No tokens yet.</p>}
      <p className="hint-text" style={{ margin: 0 }}>The full list of API calls is in API.md in the CRM code folder (ask the admin).</p>
    </section>
  );
}
