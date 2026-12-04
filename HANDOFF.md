# Synoh handoff

Read this before you change anything. It covers what the product is, how the design works and why, what is built, what was tested, and what is still missing.

**Note, 1 December 2026:** sections 5, 7 and 9 were written before join requests, guides, event editing, reviews, penalties, safety and the staff area were added. For those, read `GLOSSARY.md`, `docs/adr/` and the comment at the top of each migration. Treks are called `events` in code and in the database. Sections 6 (design, now including motion), 8 and 10 are current.

The product is called **Synoh** (renamed from Vailo on 4 December 2026). Internal names such as the `vailo.guide_internal` setting, the `vailo-*` cron jobs, the `.vailo-pin` class and `vailo.share.*` storage keys keep the old name on purpose. The folder and the npm package are still called `sathi`, the first working name.

## 1. What this is

A place to find people to hike and trek with. Someone posts a trek with dates, others ask to join, the host approves, and the group gets a chat. There is also a members-only photo feed.

It starts in Nepal (the regions, routes and seed data are all Nepali) but the owner wants it to become global, so user-facing copy avoids saying "in Nepal" where it can.

One codebase runs as a website today and is meant to ship to iOS and Android later.

## 2. Stack

| Piece | Choice | Notes |
| --- | --- | --- |
| App | Expo SDK 58, React Native 0.88, React Native Web | Read `AGENTS.md`. Expo changes between versions, so check the versioned docs before using an Expo API. |
| Routing | Expo Router, typed routes | Files in `src/app` are routes. |
| Data | Supabase (Postgres, auth, realtime, storage) | Runs locally in Docker through the Supabase CLI. No hosted project exists yet. |
| Client data | TanStack Query | Every read and write is a hook in `src/lib/api.ts`. |
| Auth | Email one-time code | No passwords. Locally the codes land in Mailpit. |

## 3. Run it

You need Node, Docker Desktop running, and the Supabase CLI.

```bash
npm install
npm run db:start        # starts Supabase, applies migrations, loads seed data
cp .env.example .env.local   # paste the Project URL and Publishable key that db:start printed
npm run web             # http://localhost:8081
```

- Sign in with any email. Get the code with `npm run dev:code -- you@example.com`, or open Mailpit at http://127.0.0.1:54324.
- `npm run db:reset` wipes the local database and reloads the seed.
- `npm run typecheck` and `npm run lint` both pass. Keep them that way.
- Do not start Expo with `CI=1`. It turns off file watching and you get a stale bundle.

## 4. Where things are

```
src/app/                 screens (file name = route)
  (tabs)/index.tsx       explore: banner, tags, filters, shelves, regions, grid
  (tabs)/feed.tsx        members-only photo feed
  (tabs)/trips.tsx       my treks and saved treks
  (tabs)/inbox.tsx       conversations
  (tabs)/profile.tsx     own profile and editing
  t/[id].tsx             trek page
  u/[id].tsx             someone else's profile
  chat/[kind]/[id].tsx   group chat (kind = trek) and direct messages (kind = dm)
  create.tsx             host a trek
  sign-in.tsx            email code, then name / country / experience
  about, safety, credits plain reading pages
  _layout.tsx            fonts, providers, side rail, the SVG "ink" filters
src/components/          shared UI (see section 6)
src/lib/
  api.ts                 all Supabase reads and writes, as hooks
  auth.tsx               session, profile, useRequireAuth
  filters.ts             search and filter state shared by header and explore
  catalog.ts             regions, difficulty, guide options, known routes
  trek.ts                trekState(): everything the UI asks about a person and a trek
  icons.ts               generated icon data (do not edit by hand)
src/theme.ts             colours, type scale, spacing, SCALE, ink()
src/global.css           web-only CSS, including the desktop zoom
supabase/migrations/     schema, row level security, SQL functions
supabase/seed.sql        demo people, treks and posts. Local only.
assets/photos/           photographs and credits.json
assets/icons/LICENSE     licence for the icon set
```

## 5. Data model

Three migrations, applied in order.

- `profiles`: one per auth user, created by a trigger. Name, country, bio, experience, avatar.
- `treks`: the listing. Dates, region, start point, difficulty, highest point, capacity, approval on or off, guide status, rough cost, description, `cover_url`, `cover_seed`, `route_key`, status.
- `memberships`: a person on a trek, `pending`, `going` or `declined`. **There are no insert or update policies on purpose.** All changes go through SQL functions so the rules cannot be skipped:
  - `join_trek(trek, note)`: checks open, not past, not full, then adds as `going` or `pending`.
  - `respond_to_request(trek, user, approve)`: host only, re-checks capacity.
  - `leave_trek(trek)`: not for hosts.
- `messages`: one table for both the public questions on a trek page (`channel = 'public'`) and the private group chat (`channel = 'group'`, readable only by people who are `going`).
- `direct_messages`, plus `my_inbox()` which returns every conversation for the signed-in person.
- `saves`: saved treks.
- `posts`, `post_likes`, `post_comments`: the feed. Readable only when signed in.
- `reports`: insert only. Nothing reads them yet.

Storage buckets: `covers` and `avatars` are public. `posts` is private and photos are shown through signed links that last an hour.

`treks.cover_url` holds one of three things: empty (the seed picks a library photo for the region), `art:<key>` (a library photo the host chose), or a full URL (an upload). `coverSource()` in `components/Cover.tsx` resolves it. `posts.image_url` works the same way with a storage path instead of a URL.

## 6. Design

### How we got here

The owner rejected six looks before this one. Knowing them will save you from repeating them.

1. Luma-style dark and minimal.
2. A dark Partiful clone. "Copy paste."
3. Cream paper with generated pastel paintings. "Looks AI coded."
4. White with a serif and plain photos. Not a "graphic poster" look.
5. Rounded display font with stars, a squiggle underline and torn-paper labels drawn in code, and a huge hero. "Useless shapes", "so huge I can barely see any event".
6. Tall condensed capitals. "Long, elongated."

What the owner wants, in short: Partiful's playful poster feel in a light theme, Meetup's search and filters, AllTrails' depth on the trek page, real photographs, hand-drawn icons from a real set, small and dense so treks show without scrolling.

### Rules

- **Do not draw decorative shapes in code.** No hand-rolled SVG stars, squiggles, tape or blobs. If something decorative is needed, take it from an openly licensed hand-drawn set and record the licence.
- **Content above the fold.** On a laptop the explore page must show a row of treks without scrolling. Do not add a tall hero.
- **Every trek is a poster.** Cards never show a bare photo.
- **Click-test interactions.** A screenshot is not proof that arrows, filters, cards and scrolling work.
- **Copy is plain English.** Short sentences, no em dashes, no slogans, no running totals shown as marketing ("11 treks, 10 people" was removed for looking unprofessional).

### Type

- Headings and poster titles: **Dela Gothic One**, always lowercase (`textTransform` handles it, so write strings in normal case). The owner picked it as a stand-in for Partiful's own heading font, which is proprietary.
- Everything else: **Instrument Sans**.
- Sizes live in `font` in `src/theme.ts`. Each face carries its weight, so there is no `fontWeight` anywhere. Use `<T v="h2">` and so on, not raw font styles.

### Ink texture on headings

Heading letters have a faint rough edge. It comes from two SVG filters (`#ink`, `#ink-small`) injected in `src/app/_layout.tsx` and applied by `ink()` in `src/theme.ts`. It is **web only**; native shows clean letters. The owner asked for it to be subtle. There is deliberately no grain over the page as a whole: that was tried and rejected.

### Colour

White page, warm near-black text, one accent (`accent`, a vermilion), semantic green, amber, red and blue for status. All in `src/theme.ts`. The app is light only.

Posters carry the colour: one flat ink per region in `components/Poster.tsx` (cobalt for Everest, tomato for Annapurna, forest for Langtang, black for Manaslu, yellow for Mustang, pink for Kathmandu).

The explore banner is the one place with a gradient: soft warm blobs plus fine grain (`MESH` in `(tabs)/index.tsx`, `components/Grain.tsx`).

### Posters

`components/Poster.tsx` builds a poster from a trek: photo, name, dates, region. Three layouts picked by `cover_seed % 3`: full photo with the name at the bottom, colour block above a photo, photo washed in the region colour. All sizes are fractions of the poster's width, so it works from 50px to 500px. The create form uses it as a live preview.

### Icons

Every icon is from **Doodle Icons by Nicole Tang (MIT)**, hand-drawn line icons. `src/lib/icons.ts` holds the SVG strings and `components/Icon.tsx` exposes them as `<Plus />`, `<Search />` and so on, with the same props lucide used.

To add one: get the SVG from https://github.com/oreo-design/doodle-icons, add it to `icons.ts`, export a name in `Icon.tsx`. A few names are stand-ins because the set has no exact match (`Compass` is a globe, `Mountain` is clouds, `Timer` is a ruler, `Shuffle` is a refresh arrow, `DoorOpen` is an open lock). The owner would also like icons from The Noun Project; that needs a logged-in download and each icon has its own licence.

### Controls

One family. Pills with a 1.5px ink outline (`variant="secondary"`), ink fill for the main action, three sizes (`lg`, `md`, `sm`). `Button`, `Chip`, `Segmented`, `Input`, `Badge`, `Card` are in `components/ui.tsx`. Dropdowns use `components/Menu.tsx`.

### Layout and scale

- Desktop: a fixed side rail (`components/Rail.tsx`) and a header that floats over the page (`components/TopBar.tsx`). The header uses `pointerEvents="box-none"` so the wheel still scrolls when the pointer is over it.
- Phone: a compact header and bottom tabs (`(tabs)/_layout.tsx`).
- `useWide()` switches between them at 900px.
- **Desktop web is zoomed 15%.** `body { zoom: 1.15 }` in `global.css` and `SCALE = 1.15` in `theme.ts` must stay equal. Because of the zoom, the window is narrower in layout units than it reports: use `useLayoutWidth()` instead of `useWindowDimensions()` for column maths, and divide `measureInWindow` results by `SCALE` (see `Menu.tsx`). Native is not zoomed.

### Motion

All of it lives in `components/Motion.tsx` and the `ease` / `dur` tokens in `theme.ts`. The rules come from Emil Kowalski's animation skills (https://aiforui.dev/skills, repo `emilkowalski/skills`); read `animate-expo`, `emil-design-eng` and `review-animations` there before adding motion.

- `Tap` replaces `Pressable` for anything that looks like a button, pill, tile or card. It shrinks to 0.97 on press-in over 120ms. Plain text links stay `Pressable`.
- `Enter` is the one entrance: fade plus an 8px rise, 260ms. `pop` makes it scale from 0.96 instead, from the corner you name. Menus use it so they grow out of their trigger; the sign-in card uses it from the centre.
- `stagger(i)` gives the delay for the nth card. Only the first shelf and the grid's first paint stagger. Cards that appear after a filter change do not animate, on purpose: filtering happens too often.
- `Skeleton` holds the place of the first shelf while treks load. `Loading` waits 250ms before showing so quick loads do not flash a spinner.
- `Segmented` slides its white pill between options (240ms, ease-in-out).
- Only `transform` and `opacity` move. Nothing in the interface runs longer than 300ms. Never `ease-in`, never from `scale(0)`.
- Moving between tabs has no animation. Screen changes use the platform's own.
- Reduce motion: components switch to a fade, and `global.css` strips any transition that moves things.
- `lib/haptics.ts` fires on phones only, at the moment something commits (a like, a segment change). It is never the only feedback.
- These use Reanimated 4's CSS transitions and keyframes, which run the same on web and native. They have been checked on web only.

### Feeling native in a phone browser

`global.css` and `public/index.html` carry the fixes: no grey tap flash, no double-tap delay, no text selection on long-pressing a control, 16px text in fields on touch screens (smaller makes iOS zoom the page), no pull-to-refresh on the page, `viewport-fit=cover`. Pinch zoom is left on. None of this can be confirmed in a desktop browser; it needs a real phone.

### Things that will bite you

- `Link asChild` passes its child through a Slot that rejects style arrays and style functions. Give the child one flat object (`StyleSheet.flatten`), or the styles silently drop.
- `hovered` exists on web but not in React Native's types. Use `pstyle()` from the theme for Pressable style callbacks.
- A horizontal `ScrollView`'s own `onLayout` is unreliable on web. `Shelf.tsx` measures a wrapper instead.
- The search field writes to an in-memory store (`lib/filters.ts`), not the URL. An earlier version navigated on every keystroke, and browser form restore then bounced people off trek pages.

## 7. What is built

- Explore: search with a region menu, tag pills, filters for when, length and level, shelves, region tiles, full grid.
- Trek page: breadcrumb, poster and photo mosaic, headline numbers, host, plan, altitude profile for known routes, facts, season strip, permits, who is going, public questions, more in the region, save, share, message host, report, cancel (host).
- Joining: open join, or request with a note. Hosts see requests live and approve or decline. Capacity is enforced in SQL.
- Group chat and direct messages, realtime. Inbox.
- Host a trek: route presets, range calendar, group size, approval, guide, cost, live poster preview, picture library or upload.
- My treks, saved treks.
- Profiles with photo, bio, experience, treks hosted.
- Feed: post a photo with a caption and optional trek tag, like, comment, delete your own. Members only.
- Reading pages: how it works, staying safe, photo credits, terms of use, privacy. A not-found page for bad links.
- Browser tab titles per screen, and one general link preview (title, description, picture) in `public/index.html`.

## 8. What was tested, and what was not

Tested by hand in a desktop browser against the local backend:

- Sign in with a code, profile setup, posting a trek, a join request appearing live for the host, approving it, group chat in both directions, inbox, saving a trek.
- Search, tag pills, the three filter menus, the region menu, shelf arrows, opening a card and going back, scrolling with the pointer over the header.
- Feed: loading, liking, commenting.
- Security, by calling the API directly as a second user: a non-member cannot read or post in a group chat, add themselves to a trek, approve themselves, or edit someone else's trek. Signed out, the feed tables and photos are refused. A member cannot post as someone else or upload into someone else's folder.
- A production web build (`npx expo export -p web`) completes.

Checked again on 1 December 2026 after merging the join-request, guide, safety and staff work, desktop browser only: explore signed out and signed in, filter menus, sign in with a code, profile setup, a trek page, the feed, terms, privacy, a bad link, and a production web build.

Not tested:

- **Anything on a real phone or in a native build.** Nothing has been run on iOS or Android.
- **The photo picker.** Uploads were tested through the API only. The buttons for cover, avatar and feed photos have not been clicked through.
- Declining a request, leaving a group, cancelling a trek, reporting, deleting a feed post, direct messages end to end.
- Most flows were last run before the final restyle. The screens share components so they should hold, but sign-in, chat, inbox, profile and the create form have not been re-checked visually since.
- There are no automated tests.

Possible bug: once during testing a page scroll appeared to open a trek page. It could not be reproduced with event logging on and may have been the test tool. Watch for it.

## 9. Not built

Needed before real users:

1. **A hosted backend.** Create a Supabase project, `supabase db push`, set a real email sender for the codes, set the env vars.
2. **Deploy the site** and choose a domain. The native share text assumes `vailo.app`.
3. **Block and report review.** Reports are stored but nobody can read them. There is no blocking, and the feed has no report button. Both app stores require these for user content.
4. **Notifications**: email or push for join requests, approvals, messages, likes and comments. No unread counts.
5. **Per-trek link previews.** Every link now shows one general card (name, description, a lake photo). Showing the trek's own title and poster needs server rendering or an edge function, because the web build is a single-page app.
6. **Rate limits and abuse controls.**

Product gaps:

- Edit a trek after posting. Remove a member. A waitlist.
- Map on the trek page. Reviews after a trek.
- Feed: following, a photo grid on profiles, pagination past 60 posts, several photos per post.
- Verified guides or agencies.
- Any region outside Nepal. Regions and routes are hard-coded in `lib/catalog.ts` and as a check constraint on `treks.region`.
- Languages other than English.

Native work:

- First run on devices and fix what differs.
- The ink texture and the desktop zoom are web only.
- App icons and splash art are still the Expo defaults.
- EAS build profiles and store listings.

## 10. Content to verify before launch

- **Terms of use and privacy** (`app/terms.tsx`, `app/privacy.tsx`) are plain-language drafts written from what the code does. No lawyer has read them. The privacy page says "write to us" but there is no contact address yet. Both say you must be 18; nothing enforces that.

- **Route stops, heights and permit lists** in `lib/catalog.ts` were written from general knowledge and rounded. They are labelled as approximate in the UI. Check them against a current source.
- **The season strip** has two patterns in `seasonFor()` in `lib/catalog.ts`: most of Nepal, and Mustang (rain shadow, good in summer). Both are from general knowledge. Dolpo and other rain-shadow areas are not regions yet.
- **Permit and guide rules change.** The app tells people to check with the Nepal Tourism Board. Do not state current rules as fact without verifying.
- The safety page is general advice, not reviewed by anyone qualified.

## 11. Licences and credits

- **Photographs**: 27 images from Wikimedia Commons. One is CC0; the rest are CC BY or CC BY-SA and **require attribution**, so `/credits` must stay, and it reads `assets/photos/credits.json`. Share-alike terms apply to the images themselves. If you add photos, add them to that file.
- `assets/photos/hero.jpg` (Edward Lear, 1879, public domain) is no longer shown anywhere and can be deleted along with its entry.
- **Icons**: Doodle Icons, MIT. Licence text in `assets/icons/LICENSE`.
- **Fonts**: Dela Gothic One and Instrument Sans, SIL Open Font License, via `@expo-google-fonts`.
- Seed people are invented. `*.test` emails cannot sign in.

## 12. Open questions for the owner

- Can guides and agencies post paid treks, or is this only for people sharing costs?
- How should the first region outside Nepal be added: more hard-coded regions, or regions as data?

## Map of treks (explore)

- `src/components/EventMap.web.tsx` draws the map with Leaflet. `EventMap.tsx` is the phone-app stand-in and shows nothing (`hasMap` is false there), so the map is web only for now.
- Events have no coordinates. `src/lib/places.ts` looks the starting point's name up in a short list of trailheads, falls back to the route's start, then to the middle of the region. Add places there as hosts use new ones. The better fix is a latitude and longitude on the event, chosen in the create form.
- The map always shows every trek. Treks outside the current search are quieter pins, and the list shows them under "Nearby treks", nearest first. Pins that would overlap merge into one count and split when you zoom.
- Map pictures come from Esri's World Topographic Map without an account. Before launch, sign up with a provider (Esri, MapTiler or Stadia) and set `EXPO_PUBLIC_MAP_TILES` and `EXPO_PUBLIC_MAP_CREDIT`. The privacy page names Esri; update it if the provider changes.
- The loading mark is `Trail` in `Motion.tsx`.
