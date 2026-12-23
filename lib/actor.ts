// update 10: who is acting. The same chat / file / request functions serve the web app (signed-in person, row-level
// security applies through their own Supabase session) and the API (personal token, checked in lib/api.ts; the server
// key is used and every rule is re-checked here in code before any read or write).
import { requireMember, NotAllowed } from './data';
import { supabaseServer } from './supabase/server';
import { supabaseAdmin } from './supabase/admin';

export interface Actor { userId: string; name: string; perms: string[]; via: 'web' | 'api'; isAdmin: boolean; tokenId?: number; scopes?: string[] }

export async function webActor(): Promise<Actor> {
  const s = await requireMember();
  return { userId: s.user.id, name: s.user.full_name || s.user.email, perms: s.perms, via: 'web', isAdmin: s.user.role === 'admin' };
}

/** The web uses the person's own session (RLS); the API uses the server key after its own checks. */
export async function dbFor(a: Actor) {
  return a.via === 'api' ? supabaseAdmin() : supabaseServer();
}

export const has = (a: Actor, perm: string) => a.perms.includes(perm);
export function need(a: Actor, perm: string, what: string): void {
  if (!has(a, perm)) throw new NotAllowed(`Your role cannot ${what}. Ask an admin if you need access.`);
}

export class NotFound extends Error {}
export class BadInput extends Error {}
