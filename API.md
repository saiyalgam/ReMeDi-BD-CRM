# ReMeDi CRM API (v1)

A small, token-protected API for scripts and tools (for example an n8n flow, a chat bot, or a laptop script) that need to read opportunities, read or post chat messages, upload or download files, and answer input requests **as a person**.

Nothing is public. Every call needs a personal token.

## 1. Get a token

1. In the CRM click your picture (top right) → **Profile** → **API tokens** → **+ New token**.
2. Name it, tick only what it needs, pick an expiry (7, 30, 60 or 90 days).
3. Copy the token (`rmd_…`). It is shown **once**; the CRM stores only a SHA-256 hash.
4. Revoke it any time from the same page. An admin can revoke anyone's token.

### What a token can do

A call is allowed only when **both** are true:

- the token has the route's **scope**, and
- the token's owner **still** has the matching CRM permission (Settings → Roles & permissions), is on the access list, and the token is not expired or revoked.

| Scope | Lets the token… | Owner needs |
|---|---|---|
| `opportunities:read` | list and read opportunities | `opp.read` |
| `chat:read` | read chat messages | `opp.read` |
| `chat:write` | post, edit and delete **its owner's** messages | `opp.read` |
| `files:read` | list files, get 60-second download links | `docs.read` (+ `docs.read_restricted` for restricted files) |
| `files:write` | upload files | `docs.edit` (+ `docs.read_restricted` to mark a file restricted) |
| `requests:read` | read input requests sent to the owner | `opp.read` |
| `requests:write` | answer input requests sent to the owner | `opp.read` |

Contact details, money fields, partner-sensitive data and the knowledge base are **not** available through the API.

## 2. Calling it

```
Base URL:  https://<your-crm>/api/v1
Header:    Authorization: Bearer rmd_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Body:      JSON, with Content-Type: application/json
```

- Never put the token in the URL (`?token=` is refused with `400 token_in_url`).
- Responses: `{"data": …}` on success, `{"error": {"code": "…", "message": "…"}}` on failure.
- Limit: 120 calls a minute per token (`429 rate_limited`).

| Status | Code | Meaning |
|---|---|---|
| 400 | `bad_request` | Missing or invalid input (message says what) |
| 401 | `unauthorized` | No token, or it is wrong, expired, revoked, or its owner lost access |
| 403 | `missing_scope` | The token lacks the scope for this route |
| 403 | `forbidden` | The owner's role does not allow it |
| 404 | `not_found` | No such endpoint, opportunity, message or file (or you may not see it) |
| 405 | `method_not_allowed` | Wrong HTTP method |
| 429 | `rate_limited` | Too many calls |

## 3. Endpoints

### Who am I
`GET /me` (`opportunities:read`) → `{ id, name, scopes, permissions }`

### Opportunities
`GET /opportunities?status=open|new|all&mine=1&q=text&limit=50` (`opportunities:read`)
- `status=open` (default): not closed, not incorrect or duplicate. `new`: waiting in New Opportunities. `all`: everything.
- Fields: `id, ref_code, title, lead_type, category, funder_buyer, country, deadline, url, stage, verification, eligibility_status, decision, approval_status, assigned_to, our_role, our_role_other, lead_applicant, next_step, summary, visibility, updated_at` (+ `fit_score`, `priority` for new ones).

`GET /opportunities/{id}` (`opportunities:read`)

`visibility` is `Team` or `Private`. A private opportunity appears only for its owner, creator, invitees and admins. Other users receive `404 not_found` when requesting the item, its messages or files by ID.

### Chat
`GET /opportunities/{id}/messages?after={messageId}` (`chat:read`): oldest first; pass the last id you have to get only newer ones (poll every few seconds at most).

`POST /opportunities/{id}/messages` (`chat:write`)
```json
{ "body": "Checked: EMD is ₹7.5 lakh. @Anita", "reply_to": 123, "file_id": 456 }
```
Both `reply_to` and `file_id` are optional. For an attachment, pass the ID of a ready file you uploaded to that same opportunity. One file is supported per message. A message with an attachment can omit `body`. The message includes attachment metadata only for a reader who can access the file.

`@FirstName` mentions are resolved automatically. Messages posted through the API are marked "via API" in the CRM.

`PATCH /messages/{id}` (`chat:write`): `{"body": "new text"}` to edit, `{"delete": true}` to delete. Only the token owner's own messages.

### Files (private storage)
`GET /opportunities/{id}/files` (`files:read`)

`GET /files/{id}/download` (`files:read`) → `{ url, expires_in: 60, name, size_bytes }`. Fetch `url` within 60 seconds.

Upload, in three steps (`files:write`):
1. `POST /opportunities/{id}/files`
   ```json
   { "name": "Corrigendum-2.pdf", "size": 182734, "mime_type": "application/pdf", "restricted": false, "note": "From GeM" }
   ```
   → `{ file: {id, …}, upload: { method: "PUT", url, headers, expires_in } }`
2. `PUT` the raw file bytes to `upload.url` with **exactly** `upload.headers`. Do not send your CRM token there.
3. `POST /files/{file.id}/complete` → the CRM checks the stored size matches, then the file appears in the CRM.

Allowed types: PDF, Word, Excel, PowerPoint, PNG, JPG, WebP, CSV, text, ZIP, MP4, WebM, MP3. Up to 50 MB. HTML, SVG and scripts are refused.

### Input requests
`GET /requests?pending=1` (`requests:read`): requests sent to the token owner.

`POST /requests/{id}/answer` (`requests:write`)
```json
{ "answer": "Yes, pursue", "note": "Fine as tech partner" }
```
`answer` is `Yes, pursue`, `No` or `Need more info` (a note is required for the last). One answer per person. It is advice, not a Go approval.

## 4. Examples

PowerShell:
```powershell
$h = @{ Authorization = "Bearer $env:REMEDI_TOKEN" }
Invoke-RestMethod -Uri "https://<your-crm>/api/v1/opportunities?mine=1" -Headers $h
Invoke-RestMethod -Method Post -Uri "https://<your-crm>/api/v1/opportunities/42/messages" -Headers $h -ContentType "application/json" -Body '{"body":"Uploaded the BOQ"}'
```

curl:
```bash
curl -H "Authorization: Bearer $REMEDI_TOKEN" https://<your-crm>/api/v1/requests?pending=1
```

Keep the token in an environment variable or a password manager, not in a script you share or commit.

## 5. How it is protected (for reviewers)

- Tokens: 256-bit random, `rmd_` prefix, stored as SHA-256 only; max 90 days; revocable; `last_used_at` recorded.
- Every request re-reads the owner's profile, access-list membership and role permissions, so removing someone or changing a permission takes effect on the next call.
- Routes are a fixed table in `app/api/v1/[...path]/route.ts`; each declares one scope. The data functions in `lib/chat.ts`, `lib/files.ts` and `lib/requests.ts` check the CRM permission again before every read or write, and the database tables have row-level security for the web app (`supabase/update-10.sql`).
- Files live in a private bucket with no public access; downloads are 60-second signed links; uploads are one-time signed links bound to a path the server chose; file names are cleaned; types are allow-listed.
- No CORS headers: browsers on other sites cannot call the API with someone's token.
