// update 10: personal API tokens. A token is shown once; only its SHA-256 hash is stored. It can only do what BOTH its
// scopes and its owner's current CRM role allow, expires within 90 days, and stops working the moment it is revoked,
// the person is removed from the team list, or their role loses the permission.
import crypto from 'node:crypto';
import { isDemo } from './env';
import { demo, nextSeq, saveDemo } from './demo';
import { check, NotAllowed, requireMember } from './data';
import { supabaseServer } from './supabase/server';
import { supabaseAdmin } from './supabase/admin';
import { effectivePerms, defaultRolePerms } from './perm';
import { API_SCOPES, ORG_ROLES, SCOPE_INFO, type ApiScope, type ApiToken, type Member, type OrgRole, type RolePerm } from './types';
import type { Actor } from './actor';

export const TOKEN_DAYS = [7, 30, 60, 90] as const;
export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const missing = (e: { message: string } | null) => !!e && /does not exist|schema cache|relation/i.test(e.message);

export async function listMyTokens(): Promise<ApiToken[]> {
  const s = await requireMember();
  if (isDemo()) return (demo().apiTokens || []).filter(t => t.user_id === s.user.id).map(({ token_hash: _h, ...t }) => t).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const sb = await supabaseServer();
  const { data, error } = await sb.from('api_tokens').select('id, user_id, name, prefix, scopes, expires_at, last_used_at, revoked_at, created_at').eq('user_id', s.user.id).order('created_at', { ascending: false });
  if (missing(error)) return [];
  if (error) throw new Error(error.message);
  return data as ApiToken[];
}

/** Creates a token and returns it ONCE. Scopes the person's role does not allow are refused. */
export async function createToken(nameIn: string, scopesIn: string[], daysIn: number): Promise<{ token: string; row: ApiToken }> {
  const s = await requireMember();
  const name = nameIn.trim().slice(0, 80);
  if (!name) throw new NotAllowed('Give the token a name, e.g. “Laptop script”.');
  const scopes = [...new Set(scopesIn)].filter((x): x is ApiScope => (API_SCOPES as readonly string[]).includes(x));
  if (!scopes.length) throw new NotAllowed('Pick at least one permission for the token.');
  const denied = scopes.filter(x => !s.perms.includes(SCOPE_INFO[x].perm));
  if (denied.length) throw new NotAllowed(`Your role cannot use: ${denied.join(', ')}.`);
  const days = (TOKEN_DAYS as readonly number[]).includes(daysIn) ? daysIn : 30;
  const token = 'rmd_' + crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const row = { user_id: s.user.id, name, token_hash: hashToken(token), prefix: token.slice(0, 12), scopes, expires_at: new Date(now.getTime() + days * 864e5).toISOString() };
  if (isDemo()) {
    const st = demo();
    const full = { id: nextSeq(st), ...row, last_used_at: null, revoked_at: null, created_at: now.toISOString() };
    st.apiTokens = [...(st.apiTokens || []), full]; saveDemo(st);
    const { token_hash: _h, ...pub } = full;
    return { token, row: pub };
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.from('api_tokens').insert(row).select('id, user_id, name, prefix, scopes, expires_at, last_used_at, revoked_at, created_at');
  if (missing(error)) throw new NotAllowed('API tokens need supabase/update-10.sql. Ask an admin to run it.');
  if (error) throw new Error(error.message);
  return { token, row: (data as ApiToken[])[0]! };
}

export async function revokeToken(id: number): Promise<void> {
  const s = await requireMember();
  if (isDemo()) {
    const t = (demo().apiTokens || []).find(x => x.id === id && (x.user_id === s.user.id || s.user.role === 'admin'));
    if (t && !t.revoked_at) { t.revoked_at = new Date().toISOString(); saveDemo(); }
    return;
  }
  const sb = await supabaseServer();
  check(await sb.from('api_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', id).is('revoked_at', null).select('id'));
}

export class TokenError extends Error { constructor(msg: string, public status = 401) { super(msg); } }

/** API: turn "Authorization: Bearer rmd_…" into an Actor, or throw TokenError. Uses the server key (no session). */
export async function actorFromToken(raw: string | null): Promise<Actor> {
  if (!raw || !/^rmd_[A-Za-z0-9_-]{43}$/.test(raw)) throw new TokenError('Send a valid token: Authorization: Bearer rmd_…');
  const h = hashToken(raw);
  const now = Date.now();
  let tok: (ApiToken & { token_hash?: string }) | undefined; let member: Member | undefined; let allowed = false; let rows: RolePerm[] = [];
  if (isDemo()) {
    const st = demo();
    tok = (st.apiTokens || []).find(t => t.token_hash === h);
    member = tok ? st.members.find(m => m.id === tok!.user_id) : undefined;
    allowed = !!member;
    rows = st.rolePerms;
  } else {
    const ad = supabaseAdmin();
    const { data: t, error } = await ad.from('api_tokens').select('*').eq('token_hash', h).maybeSingle();
    if (error && missing(error)) throw new TokenError('The API is not set up yet (update-10.sql).', 503);
    tok = (t as ApiToken & { token_hash: string }) || undefined;
    if (tok) {
      member = ((await ad.from('profiles').select('*').eq('id', tok.user_id).maybeSingle()).data as Member | null) || undefined;
      if (member) {
        allowed = (await ad.rpc('is_email_allowed', { p_email: member.email })).data === true;
        const role = (member.org_role && (ORG_ROLES as readonly string[]).includes(member.org_role) ? member.org_role : 'BD Executive') as OrgRole;
        const r = await ad.from('role_permissions').select('*').eq('org_role', role);
        rows = r.error ? defaultRolePerms() : (r.data as RolePerm[]);
      }
    }
  }
  // One message for every failure, so a caller cannot tell a wrong token from a revoked one.
  if (!tok || tok.revoked_at || Date.parse(tok.expires_at) < now || !member || !allowed) throw new TokenError('This token is not valid (wrong, expired, revoked, or its owner no longer has access).');
  const role = (member.org_role && (ORG_ROLES as readonly string[]).includes(member.org_role) ? member.org_role : 'BD Executive') as OrgRole;
  const perms = effectivePerms(rows, role, member.role === 'admin');
  // Remember when it was last used (at most once a minute).
  if (!tok.last_used_at || now - Date.parse(tok.last_used_at) > 60_000) {
    const stamp = new Date(now).toISOString();
    if (isDemo()) { const t = (demo().apiTokens || []).find(x => x.id === tok!.id); if (t) { t.last_used_at = stamp; saveDemo(); } }
    else await supabaseAdmin().from('api_tokens').update({ last_used_at: stamp }).eq('id', tok.id);
  }
  return { userId: member.id, name: member.full_name || member.email, perms, via: 'api', isAdmin: member.role === 'admin', tokenId: tok.id, scopes: tok.scopes };
}
