# Synoh feature pack: plan from `Synoh-2.pdf`

Working notes from the grilling session. Terms live in `GLOSSARY.md`.

## Already shipped (63e3fbf)

Share link fix, Notifications page, heart animation, card hover lag, feed plus button, hide / delete / share own post, tab tap scrolls to top and reloads, pull to refresh, feature request form, Verified mark. Kick = **Removal** (exists). Registered guides = **Guide** records (ADR 0001).

## Now (this batch)

- Dec 6 bugs and UI fixes
  - Host page photo upload: the `covers` bucket is used by `uploadImage` but no migration creates it
  - Host page scroll is glitchy on laptop (the poster sticks at the top)
  - Host page on phone: the trek name goes at the top, not in a cramped space
  - Explore: filters and sort need a scroll hint; sort can't scroll sideways on phones
- Host form, Where: Region chips hide once a Route is picked ("Everest region · from the route"); shown only with no Route. Keep **Starting point** (briefly renamed Trailhead, then reverted on 2026-12-10 as too technical). Add an optional **Meeting point** (place and time), seen only by the group; changing it notifies the group but is not a Big change
- Rename the group = the Host edits the Event's title at any time; not a Big change; no separate chat name
- **Follow**: one-way, no approval. A Following filter on the Feed, a notification when someone you follow hosts a new Event, follower and following counts on profiles. Direct messages stay open to all. Anyone with a profile can be followed; a Guide only if linked to an account. A block removes any Follow between the two people. Follow lists are visible to signed-in people. The "new Event" notification goes only to followers who could ask to join (not men for a Women-only Event, nobody when the Event is full)
- Forgot password: an emailed reset link that opens a "set a new password" page
- Tapping a Join Request opens a Direct message with the requester; their note is the first message, with Approve and Decline at the top. After a decision the thread stays, and the buttons become "Approved" or "Declined"
- Inbox sections: Requests (only when not empty), Treks, Direct
- **Articles**: Markdown files in the repo served at `/blog/<name>`, in the sitemap. Route Articles list that Route's open Events. No editor inside the app. Claude drafts one per Route (9) plus one on permits, with the facts to check marked. Drafts stay out of the sitemap until published
- Footer text

## Round 2: from testing on the dev site (2026-12-10)

Decisions the owner made while testing `synoh-dev-server.vercel.app`:

- **Poster style** is the Host's choice: Photo, Framed, Colour block or Colour wash, with a poster colour and a text colour (Auto by default). New treks start as Photo, so no colour sits over the picture. Edited from an "Edit poster" button on the poster. The same colour can't be both poster and text
- **Check-ins** open on the trek's first day (not the day before) and close the day after it ends
- **Cancellation grace**: a Host who cancels within 24 hours of posting gets no Strike, and the trek isn't shown on their profile
- The Host answers Questions on their own trek; they never ask them
- Cancelling a trek is a red button that opens a warning first
- A Big change asks before saving when others would have to Reconfirm
- Emergency contact: the relationship is picked from a list, the phone's country code from a searchable list
- Profile: Sign out is a red button at the bottom; the Notifications row is gone (the bell in the top bar does the job)
- A cancelled trek's card says Cancelled

## Designed, built last (slice 7) or folded in

- Feed: newest first with two tabs, Everyone and Following. No ranking until there are more than a few hundred Posts a week
- Guide directory: public and indexed, opt-in, only Guides with an account and a licence Staff have checked. Shows regions, languages, completed Events and Reviews. A Host can send a Guide Offer for an upcoming Event, and anyone can send a Direct message

## Later

- **Custom route** (with Route Packs, not launched): each stop has a day number, a place and an optional altitude; no map line. Adding, removing or reordering stops after people have joined is a Big change; fixing a name or altitude is not

Apple Health / Fitbit, automatic message translation, voice messages, logo, Strava-style shareable card.

## Skipped for now

- Checking that an email is real at sign-up: on hold while the login code has problems.

## Backlog: needs details from the owner

- "Bug fix: on set up profile page": what goes wrong?
- "Autofills the trek detail": where, and with what?
- "UI font responsiveness": which screen and device?
- "Change footer email and description": the new email and text.

## Delivery

One branch and **one PR** (the Synoh feature pack) for the whole batch, with a section for each slice, built in this order:

1. Host form: the `covers` bucket, scrolling, the trek name on phones, Starting point, Meeting point, Region hidden when a Route is picked
2. Explore scroll hints and sort scrolling on phones
3. Forgot password
4. Follow, plus the Everyone / Following tabs on the Feed
5. Inbox sections, and Join Requests opening a Direct message
6. Static web output (ADR 0003), Articles, sitemap
7. Guide directory

Lint and the typecheck run after each slice.
