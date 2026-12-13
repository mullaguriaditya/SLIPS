# Slips

A real-time multiplayer version of the children's card game **Slips** (a.k.a. "Set"), built with
Next.js (App Router), TypeScript, Postgres or Firebase Firestore, and Server-Sent Events.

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
| Pure game logic (shuffle, deal, turn order, announce check, scoring) | `src/game/logic.ts`, `src/game/hand.ts` |
| Pure state transitions + server-side validation | `src/game/engine.ts` |
| Per-player secret-safe views (others' slips hidden) | `src/game/view.ts` |
| Postgres/Firestore persistence, atomic mutations, presence, expiry | `src/server/rooms.ts` |
| HTTP API | `src/app/api/rooms/**` |
| Real-time push (SSE) with polling fallback | `events/route.ts`, `src/lib/useRoom.ts` |

The server is the single source of truth: clients only send intents (`pass`, `announce`, …) and render
the view they are sent. Rooms live in Postgres or Firestore, so a dropped player can reopen the room
link in the same browser to get their seat and slips back. Names are unique within each room. Presence
is tracked per device; offline players are shown as such and the game waits for them. Rooms with no
activity for `ROOM_TTL_MINUTES` (default 120) expire. Local memory storage is intended only for
development and does not provide reliable shared persistence.

Tables are created automatically on first use (`CREATE TABLE IF NOT EXISTS`), and are also described in
`src/db/schema.ts` for `drizzle-kit push`.

## Develop

```bash
cp .env.example .env     # set DATABASE_URL
npm install
npm run dev
npm test                 # unit tests: scoring, announce rule, turn order, engine rules
```

## Deploy to Render

1. Push the project to a Git provider and create a Render Blueprint from the repository root.
   The included `render.yaml` configures a free Node web service in Singapore.
2. Create a Firestore database in Firebase project `slips-17567` if one does not already exist.
   Choose its location carefully; Firestore database locations cannot be changed later.
3. Give a service account Firestore access, then set `FIREBASE_SERVICE_ACCOUNT_JSON` as a secret
   environment variable for the Render service. Never commit or share the service account JSON.
   `FIREBASE_PROJECT_ID` is set by the Blueprint.
4. Deploy and verify `/api/health` reports `"storage":"firestore"`.

Render's free service may sleep after inactivity and has ephemeral local storage. Firestore is
therefore required for persistent multiplayer rooms. Free Render services are intended for hobby
projects and testing, not production workloads.

## Accessibility

Slips are real buttons with descriptive labels, keyboard shortcuts at the table (1–5 pick a slip, P pass,
A announce), live-region turn announcements, 44px+ tap targets, `prefers-reduced-motion` support and
light/dark themes with high-contrast text. Sounds can be muted from the top bar.
