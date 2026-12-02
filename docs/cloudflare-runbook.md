# Going live: the Cloudflare steps (and the two AWS commands that need them)

Everything on AWS is deployed by the release pipeline (a `v*` tag). What is left needs your
Cloudflare account, so it is yours to do once. Follow it top to bottom; each step says how
to check it worked.

Defaults chosen overnight, all changeable:

| Thing | Default | Where it's set |
|---|---|---|
| Site domain | `melty.here` | Pages custom domain (step 8) |
| Data domain | `data.melty.here` | R2 public bucket (step 4), `VITE_EVENTS_URL` (step 7) |
| Public bucket | `meltyhere-public` (holds `events.json`) | `.github/deployment.env` |
| Private bucket | `meltyhere-private` (holds `invites.json`) | `.github/deployment.env` |
| R2 secret in AWS | `meltyhere/r2` | `.github/deployment.env` |

If you rename a bucket, change `.github/deployment.env` and re-release (tag) too.

Cloudflare's dashboard labels move around; the steps below follow its docs as of
2026-12-02 (links inline). Where a step is from memory rather than those docs, it says so.

---

## 1. Turn on R2 and make the two buckets

R2 needs a payment method on the account before it works (its free tier covers this site
many times over). [R2 docs: "You must purchase R2 before you can generate an API token."](https://developers.cloudflare.com/r2/api/tokens/)

1. Dashboard → **Storage & databases → R2 → Overview**. Enable R2 if asked.
2. **Create bucket** → `meltyhere-public`. Location: Automatic.
3. **Create bucket** → `meltyhere-private`.

Leave both private for now; step 4 makes only the public one reachable.

## 2. Make the R2 API token the publisher uses

[R2 docs: Authentication](https://developers.cloudflare.com/r2/api/tokens/)

1. R2 → Overview → **API Tokens: Manage** → **Create Account API token**.
2. Permissions: **Object Read & Write**. **Apply to specific buckets only**: both
   `meltyhere-public` and `meltyhere-private`.
3. Create, then copy three things before leaving the page (the secret is shown once):
   - **Access Key ID**
   - **Secret Access Key**
   - your **Account ID** (the `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` endpoint on the
     same page; also on the R2 Overview page)

## 3. Give the token to the publisher, and publish

The secret `meltyhere/r2` already exists in AWS (empty). Put the token in it from
PowerShell with your AWS login. Writing it to a file keeps it out of your shell history;
the last line deletes the file.

```powershell
@{ account_id = "PASTE_ACCOUNT_ID"; access_key_id = "PASTE_ACCESS_KEY_ID"; secret_access_key = "PASTE_SECRET_ACCESS_KEY" } | ConvertTo-Json -Compress | Set-Content -NoNewline -Encoding ascii r2-secret.json
aws secretsmanager put-secret-value --region us-east-2 --secret-id meltyhere/r2 --secret-string file://r2-secret.json
Remove-Item r2-secret.json
```

Then run the publisher once, so the files exist without waiting for a table change:

```powershell
'{}' | Set-Content -NoNewline -Encoding ascii payload.json
aws lambda invoke --region us-east-2 --function-name meltyhere-publisher-prod --cli-binary-format raw-in-base64-out --payload file://payload.json out.json; Get-Content out.json; Remove-Item payload.json, out.json
```

**Check:** `out.json` shows `"dryRun":false` and `"events":3` (or however many are listed).
In R2, `meltyhere-public` now has `events.json` and `meltyhere-private` has `invites.json`.
If it says the secret is missing a value, re-run the first block.

From here on, every change in teatime publishes by itself within a few seconds.

## 4. Serve `events.json` from `data.melty.here`

[R2 docs: Public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/),
[Configure CORS](https://developers.cloudflare.com/r2/buckets/cors/)

1. R2 → `meltyhere-public` → **Settings** → **Custom Domains** → **Add** → `data.melty.here`
   → **Connect Domain**. Wait for **Active** (a few minutes).
2. Same Settings page → **CORS Policy** → **Add CORS policy** → JSON tab, paste:

```json
[
  {
    "AllowedOrigins": ["https://melty.here", "https://meltyhere.pages.dev"],
    "AllowedMethods": ["GET", "HEAD"],
    "MaxAgeSeconds": 3600
  }
]
```

   (`meltyhere.pages.dev` assumes the Pages project in step 7 is named `meltyhere`; use its
   real `*.pages.dev` address if it differs.)

**Never** add a custom domain or `r2.dev` access to `meltyhere-private`.

**Check:** open https://data.melty.here/events.json — you see `{"events":[...` with no
`discord.gg` anywhere in it.

## 5. Make the Turnstile widget (the bot check before an invite)

From memory, not checked against the docs tonight:

1. Dashboard → **Turnstile** → **Add widget**.
2. Name: `melty.here`. Hostnames: `melty.here` (add `meltyhere.pages.dev` too, to test before
   the domain is on).
3. Widget mode: **Managed**. (The page asks for "interaction-only" appearance itself.)
4. Create, and copy the **Site Key** (public) and the **Secret Key**.

## 6. Connect the GitHub repo to Cloudflare Pages

1. Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Authorize Cloudflare's GitHub app for the `enpicie` org (at least the `melty.here` repo).
3. Pick `enpicie/melty.here`. Project name: `meltyhere`. Production branch: `main`.
4. Build settings: Framework preset **None**; Build command `npm run build`; Build output
   directory `dist`.
5. **Before the first deploy**, open Environment variables (or cancel the first build and do
   step 7, then retry), because the page needs them at build time.

## 7. The Pages project's settings

[Pages docs: Bindings](https://developers.cloudflare.com/pages/functions/bindings/)

Workers & Pages → `meltyhere` → **Settings**:

**Variables and Secrets** (Production):

| Name | Type | Value |
|---|---|---|
| `NODE_VERSION` | Text | `22` |
| `VITE_EVENTS_URL` | Text | `https://data.melty.here/events.json` |
| `VITE_TURNSTILE_SITE_KEY` | Text | the Site Key from step 5 |
| `TURNSTILE_SECRET_KEY` | **Secret** (Encrypt) | the Secret Key from step 5 |

**Bindings** → Add → **R2 bucket**: Variable name `INVITES`, bucket `meltyhere-private`.

Then **Deployments** → retry / redeploy the latest (bindings and variables only apply to new
deployments).

**Check:** open `https://meltyhere.pages.dev/aacc`: the three North America events show.
Open Midweek Melting → **Discord** → **Open Discord** appears.

## 8. Put it on melty.here

Workers & Pages → `meltyhere` → **Custom domains** → **Set up a custom domain** → `melty.here`
→ confirm the DNS record. Wait for Active.

**Check:** https://melty.here opens `/aacc`; https://melty.here/lumina opens Lumina.

## 9. Optional: rate-limit the invite endpoint

Turnstile already gates every invite. For a second layer, from memory: **Security → WAF →
Rate limiting rules** → a rule for URI path equals `/api/invite`, e.g. 10 requests per
minute per IP, action Block. The free plan allows one such rule.

## 10. Tell the meltysite session it can redirect

Once https://melty.here works, its events page can point to `https://melty.here/aacc`.

---

## When something is wrong

- **Page says events couldn't load:** open `https://data.melty.here/events.json`. A 404 means
  step 3 didn't publish (see the publisher log, next item); a CORS error in the
  browser console means step 4's policy is missing this site's origin.
- **Publisher log:** CloudWatch → `/aws/lambda/meltyhere-publisher-prod`. Each run logs one
  line of counts, never an invite.
- **Check the publisher without writing anything:** invoke it with `{"dryRun": true}` in
  `payload.json` (step 3's command).
- **Discord button says it couldn't check you're not a bot:** the Site Key or hostnames in
  step 5 don't match this domain.
- **Discord button says the invite isn't available:** `TURNSTILE_SECRET_KEY` or the `INVITES`
  binding is missing (step 7), or step 3 hasn't run.
