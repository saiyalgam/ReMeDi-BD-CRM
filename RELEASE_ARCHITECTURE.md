# ReMeDi CRM release architecture

Use the local demo for quick feature testing, a separate writable Supabase project for realistic testing, and the live Supabase project for production. The same CRM code moves through all three.

```mermaid
flowchart LR
    Feature["Feature branch"]
    Demo["Local sample demo"]
    Checks["GitHub build and tests"]
    Staging["Staging review"]
    Main["Production release"]
    Feature --> Demo --> Checks --> Staging
    Staging -->|QA passed| Main
    Staging -->|Fix needed| Feature
```

| Environment | Code and app | Database and users | Use it for |
| --- | --- | --- | --- |
| Local demo | Feature branch on your PC with `DEMO_MODE=1` | Sample records and the demo role switcher | Fast checks on screens and workflows from all four roles |
| Staging | `staging` on a restricted Vercel Preview, or the CRM on your PC with `APP_ENV=staging` | Separate writable project `remedi-crm-staging`, with a masked copy of approved CRM records, staging Storage and staging logins | Real sign-in, permissions, updates and uploads |
| Production | `main` on the live Vercel deployment | Live Supabase project, live Storage and real users | Daily CRM work |

## Test with a copy of users' work

Use a point-in-time copy. Keep ownership, teammate relationships, role assignments, private sharing, opportunity states and activity history representative of production. Map user IDs across the imported rows to staging-only accounts. Mask personal contact details and any sensitive notes or documents that the tests do not require. A test admin can check the copied pipeline, and separate BDO, Manager and CXO test accounts can verify the same permissions through actual sign-in. Use staging-only test files for uploads and downloads.

A Supabase **Read Replica** follows the primary and serves read-only queries. A separate writable project supports real sign-ins and lets you create, change and delete test records. [Supabase Read Replicas](https://supabase.com/docs/guides/platform/read-replicas)

The existing `scripts/copy-prod-to-staging.mjs` is a full refresh tool. It empties matching staging tables, copies production Auth user and identity records, and compares connection endpoints to check the project. The safe default for this architecture is a selective export with staging test identities and project references checked independently. Keep real passwords, PINs, CRM and provider tokens, production integration credentials and sensitive attachments out of the test copy. Keep Git and GitHub Actions free of CRM exports and secrets.

Avoid a full physical clone for routine testing. Supabase documents that a restore to a new project can carry over authentication data, an encryption root key and scheduled outbound database jobs. Storage objects still need separate handling. [Supabase restore guidance](https://supabase.com/docs/guides/platform/clone-project)

## From feature to production

1. **Build locally.** Start a `feature/<name>` branch from the shared `staging` branch. Run the demo and test the main user flow using sample data.

   ```cmd
   set "DEMO_MODE=1"
   npm run dev -- --hostname 127.0.0.1 --port 3351
   ```

2. **Push the feature and open a pull request to `staging`.** The CRM checks workflow installs the pinned dependencies, runs tests and builds the app. Require the **Test and build CRM** check on pull requests into `staging` and `main`. [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
3. **Test on staging.** For a schema change, apply the migration to staging first. Use branch-specific Preview settings for `staging` and verify the Supabase project reference before testing. Use its own API keys, Auth redirect URLs and Storage bucket. Restrict access to the Preview URL and use test destinations for outbound integrations. Feature branches can use the local demo for review. [Vercel staging by Git branch](https://vercel.com/docs/git)
4. **Release the tested changes.** After staging sign-off, open a pull request from `staging` to `main`. For an additive database change, confirm the live backup and apply the tested migration before enabling the code that depends on it. Merge after the checks pass. Vercel deploys the configured production branch with production settings. Smoke-test the release. [Vercel Git deployments](https://vercel.com/docs/git)
5. **Recover if needed.** Roll back the app to the last healthy deployment when the newer schema is still compatible. Fix a database issue in a reviewed migration. Keep staging edits and tested sample records in staging.

`APP_ENV=staging` displays a banner. The Supabase URL and credentials determine which database receives requests. Check the project reference whenever you set up a local staging app or change Preview settings.

## DaanVeda from your PC

The CRM has server-side DaanVeda configuration. A lookup or grant import still needs its own feature work. The local check verifies that DaanVeda accepts the key on its free fundraising dataset catalogue. It sends no CRM records and prints only the check result. [DaanVeda API reference](https://api.daanveda.com/docs/)

1. Rotate the key shared in chat. Set the replacement as `DAANVEDA_API_KEY` in the checkout's private `.env.local`.
2. From that checkout, run `npm run check:daanveda` with Node.js 22 or later. A successful check confirms connectivity and authentication only.
3. For the eventual CRM feature, start in **New Opportunities** with grant and CSR discovery. Let a reviewer select results to import. Exercise the UI with sample responses locally. Use a staging key for a controlled live check before enabling the feature in production.

## Current setup

The local demo and the configuration template for staging already exist. This architecture adds an automated check workflow and a DaanVeda connectivity command in Git. Confirm the separate Supabase staging project, staging test identities, restricted Preview settings and GitHub branch protection before relying on a hosted staging release. The connectivity checker has no dependency on a Supabase project.

The original repository on this PC has the GitHub remote. The Update 11 work is in its separate local checkout. Import the local branch into the original repository before opening the first release pull request.

    git fetch "Claude outputs/update-11" refs/heads/update-11:refs/heads/update-11
    git log --oneline staging..update-11
