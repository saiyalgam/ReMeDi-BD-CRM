import { Notes, PageHead } from '@/components/ui';
import { ProfilePicker } from '@/components/ProfilePicker';
import { getSession } from '@/lib/data';
import { initials } from '@/lib/format';
import { TokensPanel } from '@/components/TokensPanel';
import { listMyTokens } from '@/lib/tokens';

export const metadata = { title: 'Profile' };
type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ProfilePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = (await getSession())!;
  const name = s.user.full_name || s.user.email;
  const tokens = await listMyTokens().catch(() => []);
  return (
    <>
      <PageHead eyebrow="Account" title="Profile" crumbs={[{ href: '/', label: 'Dashboard' }]}>
        How you appear to the team. In lists you see yourself as “Me”; others see your first name and picture.
      </PageHead>
      <Notes sp={sp} />
      <section className="card" style={{ maxWidth: 640 }} data-tour="profile-picture">
        <header><div><h2>{name}</h2><p>{s.orgRole}{s.user.role === 'admin' ? ' · admin' : ''} · {s.user.email}</p></div></header>
        <ProfilePicker initials={initials(name)} kind={s.user.avatar_kind || 'initials'} value={s.user.avatar_value || null} color={s.user.avatar_color || null} />
      </section>
      <TokensPanel tokens={tokens} perms={s.perms} />
    </>
  );
}
