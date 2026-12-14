# Launch checklist

For desmosy, from Evan, 13 Dec 2026. Most steps need Owner or Administrator access to the Supabase organisation "Synoh", which Evan doesn't have (Evan is a Developer). Go top to bottom; the order matters in sections 2 and 3.

## Where production stands right now

- **Site:** synoh.app is on the Vercel project `synoh`, with automatic SSL, and www redirects to synoh.app. It runs main `1eb0bae` plus this PR's `vercel.json` and `.env.production` lines, so its share button already gives `synoh.app/s/…` links.
- **Database:** every migration up to `20261213010000_one_account_per_email` is applied. The one in this PR isn't.
- **Share function: broken.** The live `share` function is the 12 Dec version. It answers every link, short or long, with "This link is not set up yet." (503), because `APP_URL` has no default in that version. Story Card images still load. Section 2 fixes this.
- **Seed treks:** 11 pre-seeded treks from 8 seed accounts (`@seed.synoh.app`, which can't sign in). Requests to them expire unanswered after 3 days.

## 1. Access (1 min)

- [ ] Make Evan an **Administrator** of the Synoh organisation: Organization settings → Team. Then Evan can do the Supabase steps below.

## 2. Merge this PR and roll it out

- [ ] Review and merge this PR.
- [ ] Apply the new migration to production:
  ```bash
  supabase link --project-ref fescqeroqdcmuefbcxye
  supabase db push
  ```
- [ ] Deploy the share function:
  ```bash
  supabase functions deploy share --project-ref fescqeroqdcmuefbcxye
  ```
  Use Docker bundling (the default). `--use-api` fails with "request entity too large", because of the bundled photos and fonts.
- [ ] Deploy the site from main (or let auto-deploy do it, section 5).
- [ ] Check a share link: open `https://synoh.app/s/<code>` in a browser. It should land on the trek. More checks are in `docs/SHARE_LINKS.md`.
- [ ] Edge Functions → Secrets: set `SHARE_BASE_URL` to `https://synoh.app`. Until then, Story Cards and link previews print the long `supabase.co` address.

## 3. Sign-up emails from synoh.app

Evan has a Resend account with `synoh.app` verified (DKIM, SPF and DMARC records are in at Name.com). Evan will give you the Resend API key privately. Don't put it in GitHub or chat.

- [ ] Authentication → Emails → SMTP Settings: turn on custom SMTP. The host, port and username are on Resend's SMTP page (resend.com/docs/send-with-smtp), and the API key is the password. Sender: `no-reply@synoh.app`, name `Synoh`.
- [ ] Authentication → Rate Limits: raise "emails sent per hour" to about 100.
- [ ] Authentication → Emails → Templates:
  - "Confirm signup" and "Magic link": `supabase/templates/otp.html`.
  - "Reset password": `supabase/templates/recovery.html`.
- [ ] Send yourself a test email from the SMTP page, and make sure it arrives.
- [ ] **Only after that, and after this PR is deployed:** Authentication → Sign In / Providers → Email → turn on **Confirm email**. If it's on before SMTP works, new accounts can't finish signing up.

## 4. Other Supabase settings

- [ ] Authentication → Hooks → "Before User Created" → Postgres → `public.hook_before_user_created`. This switches on the one-account-per-mailbox check. Its migration is already applied, but the check does nothing until the hook is on.
- [ ] Authentication → URL Configuration:
  - Site URL: `https://synoh.app`.
  - Redirect URLs include `https://synoh.app/**`.

  Google sign-in and password-reset links depend on these.
- [ ] Decide on the plan. Free has no restorable backups and pauses after 7 quiet days. Pro ($25/month) has daily backups.

## 5. Auto-deploy

- [ ] Install the Vercel GitHub app on this repo: github.com/apps/vercel → Configure → Only select repositories → `vailo`. Then Evan connects the Vercel project `synoh`, so every commit on main goes live on synoh.app.

## 6. Google sign-in (if you own the Google Cloud project)

- [ ] OAuth consent screen:
  - Publishing status: **In production**. In "Testing", only listed test users can sign in.
  - App name: Synoh.
  - Authorised domain: `synoh.app`.
  - Privacy policy: `https://synoh.app/privacy`.
  - Terms: `https://synoh.app/terms`.
- [ ] Credentials → the web client → Authorised JavaScript origins: add `https://synoh.app`.

## Evan's side

- [ ] Set up forwarding for `support@synoh.app` at Name.com (Email Forwarding), so the contact address in this PR reaches a real inbox.
- [ ] After section 2: on a phone and in Safari, check three things:
  - Sign up with a password, then enter the emailed code.
  - A share link opens the trek.
  - The trek page's side card looks right in a short window.

## Not needed for launch

- **A Meta (Facebook) app ID:** only the future native app's "share to Instagram Story" button needs one. On the web, sharing uses the phone's share sheet.
- **Removing the seed treks later:**
  ```sql
  delete from auth.users where email like '%@seed.synoh.app';
  ```
