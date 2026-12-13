# Synoh

Synoh (a working name) is a place to find people to hike and trek with, starting in Nepal: join a group that is already going, or post your own dates and let others ask to join.

One codebase (Expo + React Native) runs as a website now and builds to iOS and Android later. The backend is Supabase (Postgres, auth, realtime, storage).

## Run it locally

You need Node, Docker Desktop (running) and the Supabase CLI.

```bash
npm install
npm run db:start      # starts Supabase in Docker, applies the schema, loads demo treks
cp .env.example .env.local   # then paste the Project URL and Publishable key that db:start printed
npm run web           # http://localhost:8081
```

Sign in with any email. Locally no email is really sent. Read the 6-digit code with:

```bash
npm run dev:code -- you@example.com     # or open Mailpit at http://127.0.0.1:54324
```

`npm run db:reset` wipes the local database and reloads the demo data.

## Where things are

| Path | What |
| --- | --- |
| `src/app` | Screens. File names are routes (`t/[id]` is a trek page, `chat/[kind]/[id]` a chat). |
| `src/components` | Shared UI: buttons, poster card, cover art, calendar, chat, side rail. |
| `src/lib/api.ts` | Every read and write to the backend, as React Query hooks. |
| `src/lib/auth.tsx` | Session, profile, and the sign-in gate. |
| `src/theme.ts` | Colours, type scale, spacing. |
| `assets/photos` | Openly licensed photos and their `credits.json`. |
| `supabase/migrations` | Tables, row level security, and the join/approve functions. |
| `supabase/seed.sql` | Demo people and treks for local development only. |
| `docs/LAUNCH_CHECKLIST.md` | What is left before launch, in order. |
| `docs/SHARE_LINKS.md` | How short share links (`synoh.app/s/…`) reach the share function, and the settings behind them. |
| `HANDOFF.md` | Start here: design rules, what is built, what was tested, what is missing. |

## Going to the app stores

Nothing in the app is web-only. To build native apps: create an Expo account, run `npx eas-cli build --platform ios` (or `android`), and point `.env` at a hosted Supabase project. See HANDOFF.md for the remaining steps.
