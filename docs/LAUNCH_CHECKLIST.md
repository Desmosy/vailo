# Launch checklist (13 Dec 2026)

What's left before launch, for desmosy. These steps need admin access to the Supabase organisation "Synoh" and to GitHub `Desmosy/vailo`. Do them top to bottom; the order matters in a few places.

## 1. Supabase access

- [ ] **Make Evan an Administrator** of the Synoh organisation: Organization settings → Team. Evan is a Developer now, which can't change secrets, email settings or hooks.

## 2. Review and merge this PR

It brings together every launch fix (it includes all of #38, which can be closed):

- **Confirm new accounts by code.** After "Create account" with a password, people enter the 6-digit code from the email before they're signed in. Signing in to an account that never confirmed sends a fresh code.
- **No limit on waiting join requests.** Migration `20261214000000_no_pending_request_limit.sql` drops the trigger and patches `join_event` in place, keeping its Nepal time setting. `pending_request_limit()` stays, so the limit can come back.
- **Short share links.** `synoh.app/s/…` and `synoh.app/card/…` instead of `fescqeroqdcmuefbcxye.supabase.co/functions/v1/share/…`. See `docs/SHARE_LINKS.md`.
- **Share links open the trek.** Hosted Supabase serves HTML from edge functions as `text/plain` in a sandbox, so the share page showed as source code in the browser and never moved on. People now get a 302 straight to the trek; link-preview robots still get the title and card.
- **Trek page side card.** It no longer scrolls inside itself, which cut off its top. Its corners and shadow are clean.
- **Contact address.** The site shows `support@synoh.app` instead of `hello@vailo.app`.

## 3. Roll it out, in this order

- [ ] `supabase db push` to production (applies the request-limit migration).
- [ ] Deploy the share function from main:
  ```bash
  supabase functions deploy share --project-ref fescqeroqdcmuefbcxye
  ```
  Use Docker bundling; `--use-api` fails with "request entity too large" because of the bundled photos and fonts. The live function is still the 12 Dec version. It answers every link with "This link is not set up yet." (503), because `APP_URL` has no default there.
- [ ] Deploy the site (or let auto-deploy do it, see section 6).
- [ ] Check that `https://synoh.app/s/<code>` opens a trek (see `docs/SHARE_LINKS.md`), then set the function secret **`SHARE_BASE_URL=https://synoh.app`** (Edge Functions → Secrets). New Story Cards then print the short link.

## 4. Sign-up emails from synoh.app

Evan has a Resend account with `synoh.app` verified. Ask Evan for the Resend API key privately; don't put it in GitHub or chat.

- [ ] Authentication → Emails → **SMTP Settings**: turn on custom SMTP.
  - Host: `smtp.resend.com`
  - Port: `465`
  - Username: `resend`
  - Password: the Resend API key
  - Sender email: `no-reply@synoh.app`
  - Sender name: `Synoh`
- [ ] Authentication → **Rate Limits**: raise "emails sent per hour" to about 100.
- [ ] Authentication → Emails → **Templates**:
  - "Confirm signup" and "Magic link": `supabase/templates/otp.html`.
  - "Reset password": `supabase/templates/recovery.html`.
- [ ] **Only after SMTP and templates are in, and the site is deployed:** Authentication → Sign In / Providers → Email → turn on **Confirm email**. If it's on before SMTP works, new accounts can't finish signing up.

## 5. Other Supabase settings

- [ ] Authentication → **Hooks** → "Before User Created" → Postgres → `public.hook_before_user_created`. This switches on the one-account-per-mailbox check; the migration is already applied.
- [ ] Authentication → **URL Configuration**:
  - Site URL: `https://synoh.app`.
  - Redirect URLs include `https://synoh.app/**`.
- [ ] Decide on the plan. Free has no restorable backups and pauses after 7 quiet days. Pro ($25/month) has daily backups.

## 6. Auto-deploy

- [ ] Install the Vercel GitHub app for this repo: https://github.com/apps/vercel → Install / Configure → your account → **Only select repositories** → `vailo`. Then Evan connects the Vercel project `synoh`, so every commit on main goes live on synoh.app.

## 7. If you own the Google Cloud project

- [ ] OAuth consent screen:
  - Publishing status: **In production**. In "Testing", only listed test users can sign in with Google.
  - App name: Synoh.
  - Authorised domain: `synoh.app`.
  - Privacy: `https://synoh.app/privacy`. Terms: `https://synoh.app/terms`.
- [ ] Credentials → the web client → Authorised JavaScript origins: add `https://synoh.app`.

## Good to know

- **Domain:** synoh.app is on the Vercel project `synoh`, with automatic SSL. www redirects to synoh.app.
- **What's live:** the site runs main `1eb0bae` plus the short-link rewrites from this PR (deployed 13 Dec). Until the share function is deployed (section 3), short links answer with the same 503 as the long ones did.
- **Database:** production has every migration up to `20261213010000_one_account_per_email`.
- **Contact address:** Evan is setting up forwarding for `support@synoh.app` at Name.com.
- **Seed treks:** production has 11 pre-seeded treks from 8 seed accounts (`@seed.synoh.app`, which can't sign in). Requests to them expire unanswered after 3 days. To remove them all:
  ```sql
  delete from auth.users where email like '%@seed.synoh.app';
  ```
