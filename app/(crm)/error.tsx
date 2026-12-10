'use client';

export default function CrmError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const denied = /role|not allow|permission|approved email/i.test(error.message || '');
  // Next.js shows this when a button's request came back as a page instead of a result: usually the PIN lock or the
  // sign-in session expired while this page was open, or a new version was deployed. Reloading fixes it.
  const stale = /unexpected response was received from the server|failed to find server action/i.test(error.message || '');
  if (stale) return (
    <div className="card" role="alert">
      <h2>Please reload the page</h2>
      <p className="muted" style={{ margin: 0 }}>Your PIN lock or sign-in expired, or a new version of the CRM was released while this page was open.</p>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Your last change was probably not saved. Reload, enter your PIN if asked, and do it again.</p>
      <div className="inline"><button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button><a className="btn" href="/">Dashboard</a></div>
    </div>
  );
  return (
    <div className="card" role="alert">
      <h2>{denied ? 'You do not have access to this' : 'Something went wrong'}</h2>
      <p className="muted" style={{ margin: 0 }}>{error.message || 'The page could not load.'}</p>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{denied ? 'Ask an admin to check your organisation role on Settings → Roles & permissions.' : 'Your last change may not have been saved. If this keeps happening, check that schema.sql, update-2.sql and update-3.sql have been run in Supabase.'}</p>
      <div className="inline"><button className="btn btn-primary" onClick={reset}>Try again</button><a className="btn" href="/">Dashboard</a></div>
    </div>
  );
}
