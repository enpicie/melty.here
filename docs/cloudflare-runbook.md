# Going live: the Cloudflare steps (and the two AWS commands that need them)

Everything on AWS is deployed by the release pipeline (a `v*` tag). What is left needs your
Cloudflare account, so it is yours to do once. Follow it top to bottom; each step says how
to check it worked.

The site runs as a **Cloudflare Worker with static assets**, built from GitHub by Workers
Builds (Cloudflare's current flow; Pages projects are created through the same screen now).
`wrangler.jsonc` in the repo holds its configuration.

Defaults, all changeable:

| Thing | Default | Where it's set |
|---|---|---|
| Worker name | `melty-here` | `wrangler.jsonc` `name` (must match the dashboard) |
| Site domain | `melty.here` | Worker custom domain (step 8) |
| Data domain | `data.melty.here` | R2 public bucket (step 4), `.env.production` |
| Public bucket | `meltyhere-public` (holds `events.json`) | `.github/deployment.env` |
| Private bucket | `meltyhere-private` (holds `invites.json`) | `.github/deployment.env`, `wrangler.jsonc` |
| R2 secret in AWS | `meltyhere/r2` | `.github/deployment.env` |

If you rename a bucket, change those files and re-release (tag) too.

Dashboard labels move around; the steps follow Cloudflare's docs as of 2026-12-02 (links
inline). Where a step is from memory rather than those docs, it says so.

---

## 1. Turn on R2 and make the two buckets (before the first deploy)

R2 needs a payment method on the account before it works (its free tier covers this site
many times over). [R2 docs: "You must purchase R2 before you can generate an API token."](https://developers.cloudflare.com/r2/api/tokens/)

1. Dashboard → **Storage & databases → R2 → Overview**. Enable R2 if asked.
2. **Create bucket** → `meltyhere-public`.
3. **Create bucket** → `meltyhere-private`.

`wrangler.jsonc` binds `meltyhere-private`, so the Worker's first deploy fails if it doesn't
exist yet.

## 2. Make the R2 API token the publisher uses

[R2 docs: Authentication](https://developers.cloudflare.com/r2/api/tokens/)

1. R2 → Overview → **API Tokens: Manage** → **Create Account API token**.
2. Permissions: **Object Read & Write**. **Apply to specific buckets only**: both buckets.
3. Create, then copy before leaving the page (the secret is shown once):
   - **Access Key ID**
   - **Secret Access Key**
   - your **Account ID** (the `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` endpoint)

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

**Check:** `"dryRun":false` and `"events":3`; both buckets now hold their file. From here on,
every teatime change publishes by itself within seconds.

## 4. Serve `events.json` from `data.melty.here`

[R2 docs: Public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/),
[Configure CORS](https://developers.cloudflare.com/r2/buckets/cors/)

1. R2 → `meltyhere-public` → **Settings** → **Custom Domains** → **Add** → `data.melty.here`
   → **Connect Domain**. Wait for **Active**.
2. Same page → **CORS Policy** → **Add CORS policy** → JSON tab:

```json
[
  {
    "AllowedOrigins": ["https://melty.here"],
    "AllowedMethods": ["GET", "HEAD"],
    "MaxAgeSeconds": 3600
  }
]
```

   After step 6 you'll also add the Worker's `*.workers.dev` address here, to test before the
   domain is on.

**Never** add a custom domain or `r2.dev` access to `meltyhere-private`.

**Check:** https://data.melty.here/events.json shows `{"events":[...` with no `discord.gg`.

## 5. Make the Turnstile widget (the bot check before an invite)

From memory, not checked against the docs:

1. Dashboard → **Turnstile** → **Add widget**.
2. Name `melty.here`; Hostnames: `melty.here` (you'll add the `*.workers.dev` one after step 6).
3. Widget mode: **Managed**. Create, and copy the **Secret Key** (for step 7). The **Site Key**
   is already in `.env.production` (`0x4AAAAAAGcvKNuZX6buSon6`); if you ever make a new
   widget, change it there.

## 6. Create the Worker from the repo

1. Dashboard → **Workers & Pages** → **Create application** → import a repository from GitHub.
2. First time only: authorize **Cloudflare Workers & Pages** for your GitHub user, and install
   it on the `enpicie` org (**Add GitHub account** → `enpicie` → only `melty.here`).
   [GitHub integration docs](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/)
3. Pick `enpicie/melty.here`. On **Set up your application**:

| Field | Value |
|---|---|
| Project name | `melty-here` (must match `wrangler.jsonc`) |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | leave the default |
| Enable Preview builds | your choice (builds branches other than `main`) |

4. **Advanced settings → Build variables**: `NODE_VERSION` = `22`. That's the only one: the
   events URL and the Turnstile **site** key are public and live in the repo's
   `.env.production`, which the build reads.

5. **Deploy**. The log shows `npm run build`, then Wrangler uploading the assets and listing
   the `INVITES` (meltyhere-private) and `ASSETS` bindings.

The R2 binding comes from `wrangler.jsonc`, so there's nothing to add for it in the dashboard
(a binding added there would be replaced on the next deploy).

## 7. The Turnstile secret, and the test address

1. Worker `melty-here` → **Settings → Variables and Secrets → Add** → type **Secret**, name
   `TURNSTILE_SECRET_KEY`, value the Secret Key from step 5 → **Deploy** / Save. Secrets
   survive later deploys.
2. **Settings → Domains & Routes** shows the Worker's `melty-here.<something>.workers.dev`
   address. Add it (as `https://melty-here.<something>.workers.dev`) to the CORS policy in
   step 4 and to the Turnstile widget's hostnames in step 5.

**Check:** open `https://melty-here.<something>.workers.dev/aacc`: the three events show, and
Midweek Melting → **Discord** → **Open Discord** appears.

## 8. Put it on melty.here

Worker `melty-here` → **Settings → Domains & Routes** → **Add** → **Custom domain** →
`melty.here`. Cloudflare adds the DNS record; wait for it to be active.

**Check:** https://melty.here opens `/aacc`; https://melty.here/lumina opens Lumina.

From then on, every push to `main` builds and deploys the site.

## 9. Optional: rate-limit the invite endpoint

Turnstile already gates every invite. For a second layer, from memory: **Security → WAF →
Rate limiting rules** → URI path equals `/api/invite`, e.g. 10 requests per minute per IP,
action Block. The free plan allows one such rule.

## 10. Tell the meltysite session it can redirect

Once https://melty.here works, its events nav item can point to `https://melty.here/aacc`.

---

## When something is wrong

- **First deploy fails on the R2 binding:** `meltyhere-private` doesn't exist yet (step 1).
- **Page says events couldn't load:** open `https://data.melty.here/events.json`. A 404 means
  step 3 didn't publish (see the publisher log, next item); a CORS error in the browser
  console means step 4's policy is missing this site's address.
- **Publisher log:** CloudWatch → `/aws/lambda/meltyhere-publisher-prod`. Each run logs one
  line of counts, never an invite. To check it without writing, invoke with `{"dryRun": true}`
  in `payload.json` (step 3's command).
- **Worker log:** Worker `melty-here` → **Observability** (turned on in `wrangler.jsonc`).
- **Discord button says it couldn't check you're not a bot:** the Site Key or the widget's
  hostnames (step 5, 7) don't match the address you're on.
- **Discord button says the invite isn't available:** `TURNSTILE_SECRET_KEY` is missing
  (step 7), or step 3 hasn't run.
