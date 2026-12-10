# Release v2 through Update 11: staging first, then production

One codebase, two levels. The **code is the same**; only the settings (`.env.local` on your computer, Environment Variables in Vercel) decide which database it talks to.

| | Level 1: STAGING (test with real data) | Level 2: PRODUCTION (the live CRM) |
|---|---|---|
| Where it runs | Your computer (`npm run build` + `npm start`), optionally also Vercel **Preview** | Vercel **Production** (your current URL) |
| Database | A **second** Supabase project, `remedi-crm-staging`, holding a **copy** of the live data | Your current Supabase project |
| Settings | `.env.local` made from `env.staging.example`, with `APP_ENV=staging` | Vercel → Production env vars (unchanged), **no** `APP_ENV`, **no** `DEMO_MODE` |
| Banner | Blue **STAGING** bar on every page | None |
| Git branch | `staging` | `main` |

Nothing you do on staging can reach the live CRM: different project, different keys, and the copy script opens the live database read-only.

---

## What is in this release

- **New Opportunities** (was *Crawler intake*): sorted by fit, filters (Domestic / International tenders, Grants, EOI / RFI, CSR, Private / SI; Possible duplicate, Corrigendum, Red flag), crawler text labelled *Crawler suggestion, not verified*, and **Add to Work** (owner, our role, lead organization, note). Views: To review / Added to Work / Set aside.
- **Request input** on every opportunity: ask one or more people, with an optional due date (default two days ahead). Each answers *Yes, pursue / No / Need more info* with a note. It shows on their Dashboard (**Awaiting your input**) and in My follow-ups. Answers are advice, not Go approval. Only the asker can withdraw.
- **Our role** (Lead → *Lead Bidder* on tenders and RFP/EOIs, *Lead Applicant* on grants and CSR; Consortium member; OEM / sub-supplier; Technology partner; Supporting a partner (partner leads); Other with text) and **Lead Applicant / Lead Bidder Organization** (NCPL, ReMeDi Foundation, or another organization with its type).
- **Profile pictures**: initials with a colour, an illustrated character, or a photo (shrunk to 256 px in the browser). You see yourself as **Me**.
- **Fit and priority** now show only on New Opportunities (and on an opportunity while it is still unverified). They are kept in the data.
- **Graphite & Lavender 2.0** design system: dark by default (the sun icon switches to light), Manrope + Inter, flat surfaces, lavender accent.
- **Chat** on every opportunity (@mentions, replies, edit/delete your own; refreshes every 5 seconds; mentions appear in My follow-ups).
- **Files** on every opportunity (Documents tab): private storage, up to 50 MB, 60-second download links, restricted files hidden from roles without access.
- **Guided tours**: one for everyone and one per role (BD Executive, Manager, Leadership, Admin). Each tour opens the pages and points at the buttons. Everyone sees their role's tour once; all tours are under **Help & tours** in the menu.
- **API with personal tokens** (Profile → API tokens): scoped, expiring, revocable; see `API.md`.
- Includes the earlier unpushed fixes (Private lead type, System integrator / Private company categories, NA link, declarations) and `update-8.sql`.

Database changes are rerunnable and preserve existing CRM records.
- `supabase/update-9.sql`: new columns on `leads` and `profiles`; tables `input_requests`, `input_request_recipients`.
- `supabase/update-10.sql`: tables `lead_messages` (chat), `lead_files` (files), `api_tokens` and the private `opportunity-files` bucket.
- `supabase/update-11.sql`: private opportunities, invitations and Discussion attachments. The app adds Home by tier, Work, the Team board and Company Documents. Existing opportunities default to Team.

---

## Level 1: STAGING on your computer (do this first)

### 1. Create the staging database (once)
1. Supabase → **New project** → name `remedi-crm-staging`, same region as live. Note the database password.
2. Staging project → **SQL Editor** → run these files from the `supabase` folder, in order, one at a time: `schema.sql`, `update-2.sql`, `update-3.sql`, `update-4.sql`, `update-5.sql`, `update-6.sql`, `update-7.sql`, `update-8.sql`, `update-9.sql`, `update-10.sql`, `update-11.sql`.
3. Staging project → **Authentication → URL Configuration** → Site URL `http://localhost:3000`, and add `http://localhost:3000/**` to Redirect URLs.

### 2. Copy the live data into staging (repeat whenever you want fresh data)
In each Supabase project: **Project Settings → Database → Connection string → Session pooler → URI** (replace `[YOUR-PASSWORD]`).

Windows PowerShell, in the CRM folder:
```powershell
npm install --no-save pg
$env:PROD_DB_URL    = "postgresql://postgres.<LIVE-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
$env:STAGING_DB_URL = "postgresql://postgres.<STAGING-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
node scripts/copy-prod-to-staging.mjs
```
The script copies Discussion messages without their attachment links. API tokens and stored files belong to each environment. Upload fresh test files on staging. It asks you to type the staging project ref, empties the CRM tables in **staging only**, copies users and all CRM tables, and continues the reference numbers. Close the PowerShell window afterwards so the passwords are gone.

### 3. Run the new code against staging
```powershell
git checkout -b staging          # first time; later: git checkout staging
copy env.staging.example .env.local
notepad .env.local               # paste the STAGING project URL and keys, make up new INGEST_TOKEN, CRON_SECRET, PIN_COOKIE_SECRET
npm install
npm run build
npm start                        # http://localhost:3000
```
Sign in with your usual email (the link comes from the staging project). You should see the blue **STAGING** bar.

### 4. Test checklist (staging)

- [ ] Confirm who should be CXO, Manager, BDO and Admin in **Users & access** before go-live.
- [ ] Open Home as each tier. Check the Work filters, verified items, the Board link, Team access and Company Documents. Expand **More** to find older views and Help.
- [ ] Create a Private opportunity. Its creator, owner, invitee and an Admin can open it. An uninvited Manager sees no item, title, messages or counts in Home, Work, Team, search or the API.
- [ ] Ask for input on a private item. Confirm that the recipient can open it and respond. Remove their invitation and confirm access is withdrawn.
- [ ] In two browser sessions, send a Discussion message with a sample file. Confirm the second user sees it, downloads it and can find the file in **Tasks & Documents**. Confirm an outside user gets 404 and only a permitted user sees restricted files.
- [ ] Check the three item tabs and **More** in dark and light themes at desktop and phone widths.
- [ ] STAGING bar shows on every page.
- [ ] **New Opportunities**: list sorted by fit; each filter chip narrows the list; *Crawler suggestion, not verified* box shows.
- [ ] **Add to Work** with *Other* role and no text → browser stops you; with text → "Added to Work", it moves to *Added to Work*, stage *Screening*, owner set, history shows "Our role: …".
- [ ] Open an opportunity → **Request input** to two people → both *Pending*. Sign in as one of them (second browser) → Dashboard *Awaiting your input* → *Need more info* without a note is refused → answer *Yes, pursue* → it leaves their Dashboard and shows on the opportunity and in Activity.
- [ ] Asker can **Withdraw**; nobody else sees a Withdraw link.
- [ ] Overview → **Our role and lead organization** → save *Other* organization with name + type.
- [ ] **Profile** (click your initials) → character → Save → shows in the top bar; photo over 1 MB is refused.
- [ ] Lead Tracker, Pipeline, Review queue, Reports, Events and exports still work.
- [ ] Sun / moon icon switches light and dark.
- [ ] First sign-in shows your role's tour; it walks across pages and points at each button; Finish / Skip stops it coming back. **Help & tours** lists all five tours and replays any of them.
- [ ] **Chat** tab: post with an @mention; the other person (second browser) sees it within 5 seconds and in My follow-ups; edit and delete your own; you cannot edit theirs.
- [ ] **Documents → Files**: upload a PDF (progress bar), download it, delete it. As a BD Executive the "Restricted" box is absent and restricted files are not listed.
- [ ] **Profile → API tokens**: create a read-only token; it shows once. `curl -H "Authorization: Bearer <token>" http://localhost:3000/api/v1/me` works; posting a chat message with it gives `403 missing_scope`; after Revoke it gives `401`.
- [ ] As a BD Executive: no assign controls on other people's leads (unchanged rules).

Optional: Vercel → Settings → Environment Variables → add the **staging** values for the **Preview** environment only (plus `APP_ENV=staging`), then `git push origin staging`. Vercel gives you a preview URL connected to staging that colleagues can test. Add that preview URL to the staging project's Redirect URLs.

---

## Level 2: PRODUCTION (only after staging passes)

1. [ ] Supabase **live** project → Database → Backups: a backup or point-in-time restore is available.
2. [ ] Vercel → Production env vars: **no** `DEMO_MODE`, **no** `APP_ENV`.
3. [ ] Live project → SQL Editor → run `supabase/update-8.sql` (if not run yet), then `supabase/update-9.sql`, `supabase/update-10.sql`, and `supabase/update-11.sql`.
   Check: Table Editor shows `input_requests`, `input_request_recipients`, `lead_messages`, `lead_files` and `api_tokens` with RLS enabled; Storage shows the private bucket `opportunity-files`; `leads` has `our_role`, `our_role_other`, `lead_applicant`; `profiles` has `avatar_kind`.
4. [ ] Push the code:
   ```powershell
   git checkout main
   git merge staging
   git push origin main
   ```
   Vercel builds and deploys.
5. [ ] Open the live CRM: no STAGING bar; New Opportunities and Request input work; the product tour shows once with the new steps.
6. [ ] Tell the team: questions for them now appear at the top of the Dashboard; click your initials to set a picture.

**Order matters:** run `update-9.sql` and `update-10.sql` before the deploy. Without them the pages still open, but Add to Work, Request input, chat, files, tokens, saving a role and saving a picture show a database error.

**Rollback:** redeploy the previous deployment in Vercel (Deployments → … → Promote). `update-9.sql` and `update-10.sql` only add columns, tables and a bucket, so the old code keeps working with them in place.
