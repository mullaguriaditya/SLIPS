# Slips

A real-time multiplayer version of the children's card game **Slips** (a.k.a. "Set"), built with
Next.js, TypeScript, Supabase Edge Functions, Supabase Postgres, and Supabase Realtime.

## Rules implemented

- **3–10 players**, unique names per room, one host, a 6-character team code.
- Each player chooses a unique player name and a different, unique slip name. The slip name goes on
  their **4 slips**. The server shuffles (crypto RNG, Fisher–Yates) and deals 4 each.
- The host picks **clockwise / anticlockwise** in the lobby; it is fixed for the whole game.
- On your turn: **pass one slip** to the next player (you take nothing back, so the receiver briefly
  holds 5 until their own turn), or **announce** if you hold four matching slips.
- Four matching slips from the **initial deal** can't be announced until every player has had one full turn.
  Four completed during play can be announced on your own turn.
- After an announcement hands are **stacked** starting with the announcer (bottom, 1000 pts), then in turn
  order in the chosen direction, each layer 100 pts less (10 players: 1000 → 100).
- Scores **accumulate across rounds** ("Play again" keeps the leaderboard). No turn timer.

## Architecture

| Concern | Where |
| --- | --- |
| Pure game logic and secret-safe player views | `src/game/` |
| Static Next.js frontend | `src/app/`, `src/components/` |
| Room API, validation, presence, and state transitions | `supabase/functions/slips-api/` |
| Postgres room storage, concurrency, and expiry | `supabase/migrations/` |
| Realtime change notifications and snapshot refresh | `src/lib/useRoom.ts` |

Supabase stores the authoritative game state. Row-level security prevents client access to the
rooms and presence tables; the Edge Function authenticates each player using their room token and
returns only their own slips. Realtime messages contain a version notification only, never game
state. The client fetches its own authorized view after each notification and polls as a fallback.

Firebase Hosting serves the exported static frontend. Room links are rewritten to the static app
entry point, so arbitrary room codes work without a Next.js server. This project has no file-upload
or media feature, so Supabase Storage is not required.

## Develop

```bash
npm install
cp .env.example .env.local
# Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local
npm run dev
npm test
```

The public Supabase anon key is intended for browser use. Never put the Supabase service-role key
or other server secrets in `NEXT_PUBLIC_*` variables or commit them.

## Deploy

Prerequisites: access to the Supabase project `cyoipnwccyyttmpwqgfc` and Firebase project
`slips-17567`, plus the Supabase and Firebase CLIs.

1. Link the Supabase project, apply the database migration, and deploy the API:

   ```bash
   npx supabase login
   npx supabase link --project-ref cyoipnwccyyttmpwqgfc
   npx supabase db push
   npx supabase secrets set ROOM_TTL_MINUTES=120
   npx supabase functions deploy slips-api
   ```

2. In the Supabase project settings, copy the project URL and anon/publishable key to the build
   environment. The URL is `https://cyoipnwccyyttmpwqgfc.supabase.co`.

3. Build and deploy Firebase Hosting:

   ```bash
   $env:NEXT_PUBLIC_SUPABASE_URL="https://cyoipnwccyyttmpwqgfc.supabase.co"
   $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="<your Supabase anon key>"
   npm run build
   firebase deploy --only hosting --project slips-17567
   ```

   On macOS/Linux, use `export NAME=value` instead of PowerShell's `$env:NAME=value`.

The Supabase Edge Function uses the platform-provided `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` secrets. Keep those server-side and never expose them in the frontend.
Check the deployment with:

```text
https://cyoipnwccyyttmpwqgfc.supabase.co/functions/v1/slips-api/health
```

It should return `{"ok":true,"storage":"supabase"}`.

The current Firebase Hosting site is [https://slips.web.app](https://slips.web.app).

## Accessibility

Slips are real buttons with descriptive labels, keyboard shortcuts at the table (1–5 pick a slip, P pass,
A announce), live-region turn announcements, 44px+ tap targets, `prefers-reduced-motion` support and
light/dark themes with high-contrast text. Sounds can be muted from the top bar.
