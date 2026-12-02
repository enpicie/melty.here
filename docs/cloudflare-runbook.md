# Going live: the Cloudflare steps (and the two AWS commands that need them)

Everything on AWS is deployed by the release pipeline (a `v*` tag). What is left needs your
Cloudflare account, so it is yours to do once. Follow it top to bottom; each step says how
to check it worked.

The site runs as a **Cloudflare Worker with static assets**, built from GitHub by Workers
Builds (Cloudflare's current Git flow). `wrangler.jsonc` in the repo holds its configuration.
All data lives in **one private R2 bucket**, `melty-here`: the publisher writes
`events.json` and `invites.json` there; the Worker serves `events.json` at
`melty.here/events.json` and never serves `invites.json`.

| Thing | Value | Where it's set |
|---|---|---|
| Worker name | `melty-here` | `wrangler.jsonc` `name` (must match the dashboard) |
| R2 bucket | `melty-here` (private) | `.github/deployment.env`, `wrangler.jsonc` |
| R2 secret in AWS | `meltyhere/r2` | `.github/deployment.env` |
| Turnstile site key | `0x4AAAAAAGcvKNuZX6buSon6` | `.env.production` |
| Site domain | `melty.here` | Worker custom domain (step 6) |

Dashboard labels move around; the steps follow Cloudflare's docs as of 2026-12-02 (links
inline). Where a step is from memory, it says so.

---

## 1. The R2 bucket ✔

`melty-here`, created 2026-12-02. Keep it private: never add a custom domain or `r2.dev`
access to it. `wrangler.jsonc` binds it, so it must exist before the Worker's first deploy.

## 2. Make the R2 API token the publisher uses

[R2 docs: Authentication](https://developers.cloudflare.com/r2/api/tokens/)

1. R2 → Overview → API tokens (**Manage**) → **Create Account API token** (an account token,
   not a user one: it keeps working whoever is logged in).
2. Permissions: **Object Read & Write**. **Apply to specific buckets only**: `melty-here`.
   No expiry.
3. Create, then copy before leaving the page (the secret is shown once):
   - **Access Key ID**
   - **Secret Access Key**
   - your **Account ID**: the part before `.r2.cloudflarestorage.com` in the bucket's
     **S3 API** address (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com/melty-here`)

## 3. Give the token to the publisher, and publish

The secret `meltyhere/r2` already exists in AWS (empty). From PowerShell with your AWS login
(writing it to a file keeps it out of your shell history; the last line deletes the file):

```powershell
@{ account_id = "PASTE_ACCOUNT_ID"; access_key_id = "PASTE_ACCESS_KEY_ID"; secret_access_key = "PASTE_SECRET_ACCESS_KEY" } | ConvertTo-Json -Compress | Set-Content -NoNewline -Encoding ascii r2-secret.json
aws secretsmanager put-secret-value --region us-east-2 --secret-id meltyhere/r2 --secret-string file://r2-secret.json
Remove-Item r2-secret.json
```

Then publish once:

```powershell
'{}' | Set-Content -NoNewline -Encoding ascii payload.json
aws lambda invoke --region us-east-2 --function-name meltyhere-publisher-prod --cli-binary-format raw-in-base64-out --payload file://payload.json out.json; Get-Content out.json; Remove-Item payload.json, out.json
```

**Check:** `"dryRun":false` and `"events":3`; the bucket now holds `events.json` and
`invites.json`. From here on, every teatime change publishes by itself within seconds.

## 4. Have the Turnstile secret key ready

The widget exists and its site key is in `.env.production`. Keep its **Secret Key** for step 5.
Its hostnames need `melty.here` (and the `*.workers.dev` address from step 5, to test before
the domain is on). From memory: Dashboard → **Turnstile** → the widget → **Settings** /
hostname management.

## 5. Create the Worker from the repo

1. **Workers & Pages** → **Create application** → import `enpicie/melty.here` from GitHub.
   First time only: authorize **Cloudflare Workers & Pages** for your GitHub user and install
   it on the `enpicie` org. [GitHub integration docs](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/)
2. **Set up your application:**

| Field | Value |
|---|---|
| Project name | `melty-here` (must match `wrangler.jsonc`) |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | leave the default |
| Advanced settings → Build variables | `NODE_VERSION` = `22` (the only one) |

3. **Deploy.** The log shows `npm run build`, then Wrangler uploading the assets and listing
   the `DATA` (melty-here) and `ASSETS` bindings. There's nothing to bind in the dashboard;
   `wrangler.jsonc` does it.
4. Worker → **Settings → Variables and Secrets → Add** → type **Secret**, name
   `TURNSTILE_SECRET_KEY`, value the widget's Secret Key → save / deploy. Secrets survive
   later deploys.
5. **Settings → Domains & Routes** shows `melty-here.<something>.workers.dev`. Add that
   hostname to the Turnstile widget (step 4) to test there.

**Check:** `https://melty-here.<something>.workers.dev/events.json` shows `{"events":[...`
with no `discord.gg` in it; `/aacc` shows the three events; Midweek Melting → **Discord** →
**Open Discord** appears.

## 6. Put it on melty.here

Worker `melty-here` → **Settings → Domains & Routes** → **Add** → **Custom domain** →
`melty.here`. Cloudflare adds the DNS record; wait for it to be active.

**Check:** https://melty.here opens `/aacc`; https://melty.here/lumina opens Lumina.

From then on, every push to `main` builds and deploys the site.

## 7. Optional: rate-limit the invite endpoint

From memory: **Security → WAF → Rate limiting rules** → URI path equals `/api/invite`,
e.g. 10 requests per minute per IP, action Block. The free plan allows one such rule.

## 8. Tell the meltysite session it can redirect

Once https://melty.here works, its events nav item can point to `https://melty.here/aacc`.

---

## When something is wrong

- **First deploy fails on the R2 binding:** the bucket isn't named `melty-here`, or the
  Worker isn't named `melty-here`.
- **Page says events couldn't load:** open `/events.json` on the site. A 503 ("not published
  yet") means step 3 hasn't run; see the publisher log.
- **Publisher log:** CloudWatch → `/aws/lambda/meltyhere-publisher-prod`. One line of counts
  per run, never an invite. To check without writing, invoke with `{"dryRun": true}` in
  `payload.json` (step 3).
- **Worker log:** Worker `melty-here` → **Observability**.
- **Discord button says it couldn't check you're not a bot:** the widget's hostnames don't
  include the address you're on (step 4).
- **Discord button says the invite isn't available:** `TURNSTILE_SECRET_KEY` is missing
  (step 5), or step 3 hasn't run.
