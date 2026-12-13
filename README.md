# Slips — Real-Time Multiplayer Passing Game

Slips is a browser-based, real-time multiplayer implementation of a “collect four matching slips” party game. Players join from their own phones or computers, receive a secret 4-slip hand, pass slips one at a time in a chosen direction, and race to stack their hands after someone announces four matching slips.

The frontend is an exported Next.js application, while Supabase PostgreSQL stores authoritative room state and a Supabase Edge Function enforces game rules. Supabase Realtime broadcasts only invalidation/update notifications; clients then fetch a player-specific state view. This prevents other players' hidden cards from being returned to the browser.

**Live site:** https://slips.web.app

## Table of Contents

- [Project Overview](#project-overview)
- [Key Features](#key-features)
- [Pages and Navigation](#pages-and-navigation)
- [Complete User Journey](#complete-user-journey)
- [Technology Stack](#technology-stack)
- [Project Architecture](#project-architecture)
- [Folder and File Structure](#folder-and-file-structure)
- [Installation and Local Setup](#installation-and-local-setup)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [Database Documentation](#database-documentation)
- [Authentication and Security](#authentication-and-security)
- [UI and Design System](#ui-and-design-system)
- [Error Handling and Application States](#error-handling-and-application-states)
- [Deployment](#deployment)
- [Testing](#testing)
- [Known Limitations and Future Improvements](#known-limitations-and-future-improvements)
- [Troubleshooting](#troubleshooting)
- [Contribution Guidelines](#contribution-guidelines)
- [License and Acknowledgements](#license-and-acknowledgements)

## Project Overview

### Purpose

Slips recreates a fast, social passing-card game for remote or colocated players. The application removes the need for physical paper: the server builds a deck from each player's slip name and deals four slips to every seat.

The project is designed for:

- Groups of 3–10 players
- Casual friend or family play
- Cross-device sessions
- Short rounds with cumulative scores
- Browser-first use without account registration

### What Makes It Useful

- **No registration:** players join with a room code and a display name.
- **Private hands:** only the current player's slip objects are included in their state view.
- **Real-time synchronization:** Realtime notifications trigger authorized snapshot refreshes.
- **Custom slip identity:** each player's chosen slip name is printed on all four of that player's slips.
- **Cumulative rounds:** totals persist in the room as the host starts another round.
- **Deterministic server rules:** turns, passing, announcements, stacking, scoring, and rejoining are validated by server-side game functions.
- **Static hosting:** the Next.js frontend is exported and can be served from Firebase Hosting.

## Key Features

### 1. Room Creation and Joining

- The home screen supports creating a room or joining an existing room.
- Creation generates a cryptographically generated six-character code using `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- A player name and slip name are validated together and against every name already in the room.
- Names are normalized by trimming whitespace and treating repeated whitespace consistently.
- Player names and slip names must be distinct from each other and globally unique across both name lists.
- Rejoining uses the room session stored in browser `localStorage`; a matching name can reclaim its seat only with the saved token.

Implemented in `HomeScreen.tsx`, `JoinGate.tsx`, `NameField.tsx`, `client.ts`, and `joinRoom`/`createRoom` in `engine.ts`.

### 2. Lobby, Capacity, and Host Controls

- The lobby lists 3–10 seats, host status, online status, avatar, and cumulative score when a game has started.
- Empty seats are represented when fewer than three players are present.
- The host chooses clockwise or anticlockwise passing.
- The start button remains disabled until at least three players have joined.
- The host can kick lobby players, except the host.
- Sharing actions copy the code or the full `/room/{CODE}` URL.

Implemented in `Lobby.tsx` and the `setDirection`, `startGame`, `removePlayer`, `shareUrl`, and `CodeActions` functions.

### 3. Server-Shuffled Deck and Private Deal

- The deck contains four slips for every player's `slipName`.
- Fisher–Yates shuffling uses `crypto.getRandomValues`.
- The deck is dealt evenly using round-robin distribution.
- A random seat receives the first turn.
- Only `RoomView.hand` includes the viewer's slips. Other players expose only hand count and placement state.

Implemented in `logic.ts`, `engine.ts`, `view.ts`, and `slips-api/index.ts`.

### 4. Turn-Based Passing

- A player can pass only on their turn.
- The player first unfolds a slip, then selects it, then presses **Pass**.
- Passing sends exactly one slip to the adjacent seat in the selected direction.
- The passer's hand decreases to three; the receiver briefly increases to five.
- The receiver cannot act before their turn arrives.
- The turn immediately advances to the next seat.

Keyboard controls are `1`–`9` to pick a slip, `P` to pass, and `A` to announce. The visible help text currently advertises `1`–`5` because a normal hand can briefly contain five slips; the key handler itself accepts the first nine positions.

### 5. Announcement and the Initial-Four Rule

- An announcement requires at least four slips with the same name.
- If the four matching slips came from the initial deal, the holder must wait until every player has received one turn.
- A hand that completes four matching slips through passing can be announced immediately on the holder's next own turn.
- The announcer must still be on turn.

The UI disables **Announce!** and displays a context-specific hint until the server rule is satisfied.

### 6. Stacking and Placement Scoring

- Announcement enters the stacking phase.
- The announcer is placed at the bottom with 1000 points.
- Subsequent placements receive 900, 800, and so on in 100-point steps.
- The host can place another player's hand or reveal every remaining hand.
- Any player can place their own hand once.
- The first player to place earns the next tier, not a fixed seat order.
- When all hands are placed, the round moves to results.

### 7. Cumulative Results and Next-Round Controls

- Round points are added to each player's cumulative total.
- The results page ranks players by round points and separately indicates the overall leader.
- The host can start a new deal (`Play again`) or return the lobby.
- `Play again` resets hands and round points but preserves player totals.
- `Back to lobby` removes all hands and round state while retaining totals.

### 8. Presence, Reconnection, and Realtime Updates

- Every state refresh writes the player's presence timestamp.
- Supabase Realtime receives a broadcast invalidation with a version number.
- The client immediately refreshes its authorized snapshot.
- A four-second polling timer acts as fallback.
- A refresh on browser visibility return reduces missed updates.
- The UI does not show a separate “Live” badge. Normal operation has no reconnect notice; after an actual refresh failure it shows “Connection lost” only when reconnecting lasts at least three seconds. Offline seats are marked in the lobby and table. Closed and denied statuses render dedicated room screens or a rejoin gate.

### 9. Local Session Recovery

The following values are retained in `localStorage`:

| Key | Purpose |
| --- | --- |
| `slips:session:{CODE}` | Room code, player ID, token, display name, and slip name |
| `slips:name` | Saved player-name suggestion |
| `slips:slip-name` | Saved slip-name suggestion |
| `slips:muted` | Sound mute preference |

Sessions allow the same browser to return to its seat. `localStorage` is not an authentication system and can be cleared locally.

### 10. Sound, Animation, and Accessibility

- Web Audio generates small paper rustles and notification tones; no audio files are downloaded.
- Passing has a temporary flying-paper animation.
- Round starts have a shuffle animation.
- Announcements and results use a fanfare and confetti.
- Buttons are keyboard reachable, names use live regions and accessible labels, and target areas are at least 44px.
- The layout supports dark mode and `prefers-reduced-motion`.

## Pages and Navigation

There are two application URL forms; the Next.js app uses client-side route detection rather than separate server pages for room phases.

| Screen | URL / route | Implementation | Purpose |
| --- | --- | --- | --- |
| Home | `/` | `src/app/page.tsx` + `ClientRouter.tsx` + `HomeScreen.tsx` | Create or join rooms |
| Room by path | `/room/{CODE}` | `ClientRouter.tsx` + `RoomClient.tsx` | Join gate or one of the live game phases |
| Room by query | `/?room={CODE}` | `ClientRouter.tsx` | Alternate room-link form accepted by the router |
| Lobby | `/room/{CODE}` while `phase === "lobby"` | `Lobby.tsx` | Share code, set direction, see players, start/play rounds |
| Playing table | `/room/{CODE}` while `phase === "playing"` | `GameTable.tsx` + `RoundTable.tsx` | Pass and announce |
| Stacking | `/room/{CODE}` while `phase === "stacking"` | `Stacking.tsx` + `StackView.tsx` | Place and reveal hands |
| Results | `/room/{CODE}` while `phase === "results"` | `Results.tsx` + `StackView.tsx` | View round and cumulative scores |
| Join gate | `/room/{CODE}` without a saved valid local session | `JoinGate.tsx` | Enter player and slip names |

The static-export client recognizes `/room/{CODE}` with an optional trailing slash and `/?room={CODE}`. Route detection is client-side and does not require Next.js dynamic server routes. An unknown browser path only reaches this home/room router if the host serves the exported app at that path; Firebase Hosting in this repository does not add a catch-all rewrite, so arbitrary paths may fall through to Firebase's 404 behavior.

The route parser uppercases room codes and strips every character outside `A-Z0-9`, then keeps at most six characters. It listens to the browser's `popstate` event and updates the displayed screen after `pushState` navigation. This is not a Next.js `Link`/App Router navigation, and there is no `src/app/room/[code]/page.tsx` file.

### Home Screen: `/`

**What users see:** a two-column brand/instructions panel and a create/join form. The form begins in Create mode.

**Create/join tabs**

- Selecting **Create a room** displays the mode used to create a room and hides the team-code field.
- Selecting **Join a room** reveals the team-code field and starts live name checks for six-character codes.

**Player name and slip name**

- Each field has a 14-character maximum.
- The player-name field previews an automatic avatar.
- The slip-name field offers predefined name ideas.
- Conflicts mark the submit button disabled and display a status message.
- Cross-name conflicts are checked locally and again by the server.

**Team code**

- Only `A-Z` and `0-9` are retained.
- Input is uppercased and capped at six characters.
- Join submission remains disabled until names have loaded and no conflict exists.

**Actions**

- **Create room:** calls `POST /rooms`, stores the returned seat session, and navigates to `/room/{CODE}`.
- **Join room:** calls `POST /rooms/{CODE}/join`, stores the returned session, and navigates to the room.

Loading shows “One moment…” or “Joining…”. API failures are displayed in a red alert; network failures report inability to reach the server.

### Room URL and Join Gate

On `/room/{CODE}`, `RoomClient` checks `localStorage` for a session matching the code.

- **Saved valid session:** the live room view is loaded.
- **No saved session:** `JoinGate` loads occupied names every three seconds and prompts for a player name and slip name.
- **Back to home:** calls the client-side history navigation to `/`.
- **Take a seat:** joins or reclaims a seat and saves the session.
- **Denied:** a stale/invalid session is removed and the join gate is shown.

The join gate also displays room-code status, name conflicts, loading/checking messages, and API errors.

### Lobby Phase

The lobby contains:

1. A team-code card with the room code split into large paper slips.
2. Copy code and share-link controls.
3. Clockwise/anticlockwise radio controls.
4. Start or wait-for-host status.
5. A player list with seat avatars and online indicators.
6. An expandable “How to play” section.
7. The top bar with code copy, mute, and leave/end controls.

The host can change direction until the game starts. Host-only actions include starting, kicking lobby members, and ending the room. All players can copy/share the code and leave in lobby. Leaving by a non-host removes their seat and presence entry.

The top bar has four behaviors:

| Control | Host | Non-host |
| --- | --- | --- |
| Team-code button | Copies the code and briefly shows `Copied ✓` | Same |
| Sound button | Toggles Web Audio and stores the preference in `slips:muted` | Same |
| Copy/share area in lobby | Copies the code or invokes the browser share sheet, then a native-link copy fallback | Same |
| Leave / End room button | Requests confirmation, then sends `end` and deletes the room for everyone | In the lobby, sends `leave` and removes the seat/presence; during play or stacking/results, locally clears the session and returns home without removing the player from active server state |

An empty-seat placeholder appears for each seat needed before the three-player minimum.

### Playing Phase

The playing screen contains:

- A turn banner or waiting card.
- A round table with relative seat positions; “you” is always normalized to the bottom.
- A turn indicator and pass direction.
- A live-region turn announcement.
- A 3–5 slip hand for the current player.
- Slip unfold/fold controls.
- Unfold-all/fold-all control.
- Pass and announce buttons.
- Pass animation and optional paper sound.
- Reconnection notice after a three-second reconnect status.

Only the signed-in seat can see its own slip names in `view.hand`. Other seats show slip counts. Selecting a slip sets it as the pass candidate. Passing is disabled unless it is your turn and a slip is selected. The selected state is cleared after a successful pass.

### Stacking Phase

The stacking screen contains:

- Announcement/winner callout and matching slip name.
- The user's hand-placement button.
- Waiting-player list.
- A stack rendered bottom-to-top.
- Host controls for placing individual remaining hands or revealing all hands.

Players place their own hand. The host has additional controls. Once a hand is placed, its four slips become visible to every player. All remaining hands do not need to be placed in turn order; placement speed determines the point tier.

### Results Phase

The results screen contains:

- Round winner based on the announcer.
- Round ranking by placement points.
- Cumulative leaderboard and overall leader.
- Final stack with face-up slips.
- Host controls for **Play again** and **Back to lobby**.

Non-host users wait for the host to choose the next action.

## Complete User Journey

```mermaid
flowchart TD
    A[Open website] --> B{Saved room session?}
    B -->|No| C[Home create/join screen]
    B -->|Yes| D[Open room]
    C --> E{Choose mode}
    E -->|Create| F[Enter names]
    E -->|Join| G[Enter code and names]
    F --> H[Create room API]
    G --> I[Join room API]
    H --> J[Save local session]
    I --> J
    J --> D
    D --> K[Join gate or live lobby]
    K --> L[Host selects direction]
    L --> M{At least 3 players?}
    M -->|No| K
    M -->|Yes| N[Host starts round]
    N --> O[Server shuffles and deals]
    O --> P[Turn-based passing]
    P --> Q{Four matching slips?}
    Q -->|No| P
    Q -->|Yes| R{Initial deal wait complete?}
    R -->|No| P
    R -->|Yes| S[Announce]
    S --> T[Place hands in racing order]
    T --> U[Results and cumulative scores]
    U --> V{Host choice}
    V -->|Play again| O
    V -->|Back to lobby| K
```

    ```mermaid
    stateDiagram-v2
        [*] --> lobby
        lobby --> playing: host start with 3+ players
        playing --> stacking: eligible player announces
        stacking --> results: all players have placed
        results --> lobby: host returns to lobby
        results --> playing: host starts another round
        lobby --> [*]: host ends/deletes room
        playing --> [*]: host ends/deletes room
        stacking --> [*]: host ends/deletes room
        results --> [*]: host ends/deletes room
    ```

First-time users start on `/`, enter a player name and a separate slip name, and either create or join. A room link `/room/{CODE}` sends a new device directly to the join gate, or restores a local seat if a matching saved session exists.

The host starts a lobby round at three or more players. Turns pass around the table until a player has four matching slips and may announce. In the stacking phase, every hand is revealed and scored. Results add round points to cumulative totals.

### Leaving and Rejoining

- A lobby **Leave** action removes a non-host player's seat and presence record.
- The host can only leave by choosing **End room** and confirming the browser dialog. Ending deletes the room, so every connected player receives a closed-room state.
- A non-host who presses **Exit** during playing, stacking, or results only clears that browser's session and returns home. The player remains in server-side room state and will become the same seat again if they rejoin with their saved token, unless that browser session was already cleared.
- Opening a room in a different browser/device starts at the join gate and cannot reuse the same occupied name without the original browser's token.

## Technology Stack

| Area | Technology | Actual Use |
| --- | --- | --- |
| Frontend framework | Next.js 16.4.6 | Static React application |
| UI library | React 19.2.6 | Components, hooks, client state |
| Language | TypeScript 5.9.3 | Strictly typed frontend, game, and server code |
| Styling | Tailwind CSS 4.1.17 + CSS | Utility classes and custom paper/table animations |
| Backend | Supabase Edge Functions / Deno | API routes and server-side game transitions |
| Database | Supabase PostgreSQL | Room and presence persistence |
| Realtime | Supabase Realtime broadcast | Update notifications |
| Hosting | Firebase Hosting | Static export in `out/` |
| Testing | Vitest 3.2.7 | Unit tests for engine, logic, and name conflicts |
| Linting | ESLint 9.39.4 + Next.js rules | Source linting |
| Type checking | TypeScript `tsc --noEmit` | Static validation |
| Package manager | npm / `package-lock.json` | Dependency installation |

Additional browser/platform APIs used by the implementation are the Web Audio API, Web Share API (with clipboard fallback), Clipboard API (with `document.execCommand("copy")` fallback), `localStorage`, browser History API, and DOM animations. No authentication provider SDK, Next.js API route handler, media storage bucket, analytics SDK, or external chat service is used. Room API handlers are implemented entirely in the Supabase Edge Function.

## Project Architecture

```mermaid
flowchart LR
    Browser[Browser / React UI] --> Export[Static Next.js Export]
    Browser --> SupabaseClient[Supabase JS Realtime Client]
    Browser --> Edge[Supabase Edge Function: slips-api]
    Edge --> Engine[Pure Game Engine]
    Engine --> State[Room JSONB State]
    Edge --> Postgres[(Supabase PostgreSQL)]
    Edge --> Presence[(Presence Table)]
    Edge --> Broadcast[Realtime Broadcast]
    Broadcast --> SupabaseClient
    SupabaseClient --> Browser
```

### Frontend Architecture

- `src/app` contains the exported root page and global layout/styles.
- `src/components` contains page-like screens and reusable visual components.
- `src/lib` contains API, Supabase, session, presence refresh, avatar, and sound helpers.
- `src/game` contains framework-independent types and pure game logic.
- `ClientRouter` reads `window.location` and dispatches home or live-room components.
- Most UI components are `"use client"` components because navigation, browser storage, sockets, and DOM effects require the browser.

### Backend Architecture

- `slips-api` is a single Deno Edge Function that parses paths and dispatches room operations.
- `src/game/engine.ts` validates actions and clones/updates `GameState`.
- Mutations use a versioned compare-and-update loop: reload, transition, update with old version, retry on conflict.
- Every successful mutation publishes a broadcast invalidation.
- Room snapshots are generated specifically for a viewer.

### Data Flow

```mermaid
sequenceDiagram
    participant P as Player
    participant UI as React Client
    participant API as Edge Function
    participant DB as PostgreSQL
    participant RT as Realtime

    P->>UI: Submit pass/announce/start
    UI->>API: POST action with playerId/token
    API->>DB: Load room state
    API->>API: Authenticate and validate transition
    API->>DB: CAS update JSONB state and version
    API->>RT: Broadcast update notification
    RT-->>UI: update event
    UI->>API: GET authorized state with pid/token
    API->>DB: Load state and presence
    API-->>UI: Player-specific RoomView
    UI-->>P: Render hand and table
```

### Component Responsibility Map

| Component/helper | Responsibility |
| --- | --- |
| `ClientRouter` | Reads URL/query room code, listens to `popstate`, and switches to home or room |
| `RoomClient` | Restores browser session, renders the join gate, subscribes via `useRoom`, and switches phase components |
| `TopBar` | Shows room code, sound mute, and contextual leave/end behavior |
| `Lobby` | Host/non-host lobby controls, name list, direction, kick, start, copy/share, and rules |
| `GameTable` | Owns slip selection, keyboard shortcuts, pass/announce requests, and error state |
| `RoundTable` | Normalizes the viewer to the bottom seat and positions every player around the table |
| `Hand` / `Slip` | Groups/folds/unfolds/selects slips and renders player/stack slip faces |
| `Stacking` | Placement controls and announced-player information |
| `StackView` | Renders bottom-up stack order and face-up placed hands |
| `Results` | Round ranking, cumulative totals, winner, and next-round controls |
| `useRoom` | Realtime subscription, authorized snapshot fetch, polling, presence refresh, and clock skew |
| `useRoomNames` | Polls names every three seconds while joining |
| `client.ts` | Typed fetch wrapper, API error normalization, and `localStorage` sessions |

### State and Concurrency Model

The browser never writes `rooms.state` directly. An action follows this sequence:

1. The browser calls a POST endpoint with `playerId`, `token`, and action fields.
2. The Edge Function calls `sweepExpired` and reloads the room.
3. `authenticate()` verifies the player seat and token.
4. `mutateRoom()` invokes a pure transition and validates phase, role, turn, and legal target.
5. The room update includes `state`, incremented `version`, and a new `updated_at`.
6. PostgreSQL updates only if the loaded version still matches.
7. A conflict reload/retries up to eight times.
8. Supabase Realtime receives a version-only broadcast.
9. Every browser refreshes `RoomView` through the state endpoint and updates presence.

## Folder and File Structure

```text
.
├── .env.example                 # Frontend and edge environment template
├── .firebaserc                  # Firebase project alias: slips-17567
├── .gitignore                   # Generated and secret file exclusions
├── firebase.json                # Static hosting and /room/** rewrite
├── next.config.ts               # Next.js static export: output = "export"
├── package.json                 # Scripts and dependencies
├── package-lock.json            # Locked npm dependency graph
├── postcss.config.mjs           # Tailwind CSS PostCSS plugin
├── tsconfig.json                # Strict TypeScript configuration and @ alias
├── vitest.config.ts             # Node Vitest include/configuration
├── eslint.config.mjs            # Next.js ESLint flat configuration
├── src/
│   ├── app/
│   │   ├── globals.css          # Theme variables, Tailwind, table, paper, and motion styles
│   │   ├── icon.svg             # Browser icon
│   │   ├── layout.tsx           # Root HTML layout and metadata
│   │   └── page.tsx             # Mount point for ClientRouter
│   ├── components/
│   │   ├── ClientRouter.tsx     # Browser URL parsing and home/room routing
│   │   ├── HomeScreen.tsx       # Create/join form
│   │   ├── JoinGate.tsx         # Room-link joining form
│   │   ├── RoomClient.tsx       # Session recovery and phase selection
│   │   ├── Lobby.tsx            # Lobby host controls and player list
│   │   ├── GameTable.tsx        # Passing and announcement interactions
│   │   ├── RoundTable.tsx       # Relative seat visualization
│   │   ├── Hand.tsx             # Player hand grouping
│   │   ├── Slip.tsx             # Folded and face-up slip visuals
│   │   ├── Stacking.tsx         # Announcement and placement controls
│   │   ├── StackView.tsx        # Bottom-to-top hand stack
│   │   ├── Results.tsx          # Round/cumulative results
│   │   ├── TopBar.tsx           # Code, sound, and leave/end controls
│   │   ├── NameField.tsx        # Name input and conflict UI
│   │   ├── NameField.test.ts    # Name conflict validation tests
│   │   └── Effects.tsx          # Confetti, passing, shuffle animations
│   ├── game/
│   │   ├── types.ts             # State and slip interfaces
│   │   ├── logic.ts             # Deck, shuffle, turn, scoring, announce pure logic
│   │   ├── hand.ts              # Four-match detection
│   │   ├── engine.ts            # Server-side state transitions
│   │   ├── view.ts              # Player-specific view projection
│   │   ├── engine.test.ts       # Lobby, turn, announce, pass, and stack tests
│   │   └── logic.test.ts        # Deck, turn order, matching, and scoring tests
│   └── lib/
│       ├── avatar.ts            # Name-derived avatars and seat hues
│       ├── client.ts            # Fetch wrappers and browser session storage
│       ├── supabase.ts          # Public Supabase client and Edge URL helpers
│       ├── useRoom.ts           # Realtime, polling, and snapshot refresh
│       ├── useRoomNames.ts      # Periodic occupied-name loading
│       └── sound.ts             # Web Audio sounds and mute preference
└── supabase/
    ├── config.toml              # Supabase project/function verification config
    ├── functions/slips-api/
    │   └── index.ts             # Edge API routes and database mutations
    └── migrations/
        └── 20261213000000_create_slips_rooms.sql
```

No screenshot assets or dedicated documentation-assets directory are currently present.

## Installation and Local Setup

### Prerequisites

- Node.js and npm compatible with the pinned Next.js 16 toolchain
- A Supabase project
- Supabase CLI for migration/Edge Function setup
- Firebase CLI only if you want to reproduce Firebase Hosting deployment

The repository has no pinned Node version file. The environment source indicates Node 22 types, but Node requirements should be validated against your installed Next.js toolchain.

### 1. Clone and install

```bash
git clone <repository-url>
cd "real-time-slips-multiplayer-app (1)"
npm install
```

For an existing local checkout, dependency installation is:

```bash
npm install
```

The repository also provides `package-lock.json`, so `npm ci` is also suitable for clean installs.

### 2. Configure the frontend

```bash
cp .env.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Set at least:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-public-anon-or-publishable-key>
```

### 3. Apply the database migration

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

The migration creates `rooms`, `presence`, RLS settings, and the `sweep_expired_rooms` function.

For a fully local Supabase stack:

```bash
npx supabase start
npx supabase db reset
```

`db reset` applies the migration and local seed state (if added later). The local services print a project URL and anon/publishable key. Copy those values into `.env.local`. Supabase CLI output for local Edge Functions normally uses `http://127.0.0.1:54321` as `NEXT_PUBLIC_SUPABASE_URL`; the frontend appends `/functions/v1/slips-api` itself.

### 4. Configure Edge Function secrets

The function platform supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Set a room inactivity TTL if it should differ from 120 minutes:

```bash
npx supabase secrets set ROOM_TTL_MINUTES=120
```

### 5. Deploy or serve the Edge Function

For hosted Supabase development, deploy:

```bash
npx supabase functions deploy slips-api
```

The local Supabase CLI can serve functions in a running local stack:

```bash
npx supabase functions serve slips-api --no-verify-jwt
```

Set `NEXT_PUBLIC_SUPABASE_URL` to the local Supabase URL printed by `npx supabase start`; the frontend helper appends `/functions/v1/slips-api`. Do not set `NEXT_PUBLIC_SUPABASE_URL` to the Edge Function URL itself.

### 6. Run the frontend

```bash
npm run dev
```

Open `http://localhost:3000`.

For a production static build:

```bash
npm run build
npx serve@latest out
```

`serve` is not a project dependency and is only a convenience preview command. Firebase Hosting uses `firebase.json` and `out/`.

## Environment Variables

| Name | Location | Required | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Next.js build/local frontend environment | Yes | Supabase project URL used for REST, Realtime, and Edge Function paths |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Next.js build/local frontend environment | Yes | Public Supabase key used by browser requests and Realtime |
| `ROOM_TTL_MINUTES` | Supabase Edge Function environment/secret | Optional, default `120` | Minutes after last room/presence activity before the sweep deletes a room |
| `SUPABASE_URL` | Supabase platform secret | Provided by Supabase | Service-side project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase platform secret | Provided by Supabase | Edge Function database access key; never expose to the frontend |

`NEXT_PUBLIC_SUPABASE_*` variables are public by design. The repository `.env.example` contains the example project URL but intentionally leaves the public key blank.

Never place `SUPABASE_SERVICE_ROLE_KEY` in `NEXT_PUBLIC_*`, commit it, or add it to static hosting environment variables.

The repository template has this shape:

```env
NEXT_PUBLIC_SUPABASE_URL=https://cyoipnwccyyttmpwqgfc.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
ROOM_TTL_MINUTES=120
```

`ROOM_TTL_MINUTES` in `.env.example` is for an Edge Function deployment or local function environment, not a public browser setting. The frontend never reads it.

## API Documentation

All HTTP endpoints are implemented inside `supabase/functions/slips-api/index.ts`. The base URL is:

```text
${NEXT_PUBLIC_SUPABASE_URL}/functions/v1/slips-api
```

The Edge Function permits CORS, and `verify_jwt` is disabled in `supabase/config.toml`. Room operations are protected by room-specific player IDs/tokens in request bodies or query parameters rather than Supabase Auth.

Browser requests include these Supabase headers:

```http
apikey: <NEXT_PUBLIC_SUPABASE_ANON_KEY>
Authorization: Bearer <NEXT_PUBLIC_SUPABASE_ANON_KEY>
Content-Type: application/json
```

The Edge Function accepts CORS from `*` and the allowed headers include `authorization`, `apikey`, `content-type`, and `x-client-info`.

### Health

| Item | Value |
| --- | --- |
| Method / path | `GET /health` |
| Purpose | Confirm Edge Function and server environment configuration |
| Authentication | Supabase anon key in request headers |
| Response | `{"ok":true,"storage":"supabase"}` |

### Rooms

#### Create Room

```text
POST /rooms
Content-Type: application/json
```

Body:

```json
{
  "name": "Alex",
  "slipName": "Mango"
}
```

Success:

```json
{
  "code": "ABC234",
  "playerId": "generated-id",
  "token": "generated-token",
  "name": "Alex",
  "slipName": "Mango"
}
```

Errors include invalid names and room-code generation failures.

#### Join or Rejoin Room

```text
POST /rooms/{CODE}/join
Content-Type: application/json
```

Body:

```json
{
  "name": "Sam",
  "slipName": "Panda",
  "token": "previous-token-or-null"
}
```

An existing token allows the same browser/name to reclaim its seat. A missing or mismatched token cannot reuse an occupied name.

Success includes `code`, `playerId`, `token`, `name`, `slipName`, and `rejoined`.

#### Get Occupied Names

```text
GET /rooms/{CODE}/names
```

No custom authentication is required by the endpoint code. It returns player and slip names:

```json
{
  "playerNames": ["Alex", "Sam"],
  "slipNames": ["Mango", "Panda"]
}
```

It is unsuitable for hiding names once they are intentionally displayed in the lobby.

#### Get Player State

```text
GET /rooms/{CODE}/state?pid={PLAYER_ID}&token={TOKEN}
```

Returns:

```json
{
  "view": { "...": "player-specific RoomView" },
  "serverTime": 1735689600000
}
```

The `view` object contains `code`, `phase`, `direction`, `round`, `version`, limits, `meId`, `hostId`, the viewer's `hand`, player projections, `turnId`, pass/announcement/stack fields, and an `announce` eligibility result. Player projections include ID, name, slip name, seat, slip count, online status, host status, cumulative/round points, placement status, and a face-up `hand` only after that player is placed.

The state endpoint updates presence and:

- Returns `404` if the room is closed/expired.
- Returns `403` for an invalid player/token pair.
- Returns only the authenticated viewer's slips in `view.hand`.

#### Send Room Action

```text
POST /rooms/{CODE}/action
Content-Type: application/json
```

Common body fields:

```json
{
  "type": "pass",
  "playerId": "generated-id",
  "token": "generated-token",
  "slipId": "0-1"
}
```

Supported action types:

| Type | Additional fields | Effect |
| --- | --- | --- |
| `ping` | None | Refresh presence |
| `setDirection` | `direction: "clockwise" \| "anticlockwise"` | Host sets lobby direction |
| `start` | None | Host starts a round |
| `pass` | `slipId` | Pass the selected slip on your turn |
| `announce` | None | Announce four matching slips on your turn |
| `place` | Optional `targetId` | Place own hand or, if host, another hand |
| `placeAll` | None | Host reveals all remaining hands |
| `playAgain` | None | Host starts another round, preserving totals |
| `toLobby` | None | Host returns to lobby |
| `leave` | None | Lobby player leaves |
| `kick` | `targetId` | Host removes another lobby player |
| `end` | None | Host deletes the room |

`ping` is implemented by the Edge Function and updates presence but is not currently called by the browser. The normal browser presence heartbeat is the periodic state snapshot request, which calls `touchPresence`.

Success:

```json
{
  "ok": true,
  "closed": false
}
```

The `end` action returns `closed: true`.

#### Common Errors

| Status | Meaning |
| --- | --- |
| `400` | Invalid or illegal game action |
| `403` | Token, host, or role authorization failure |
| `404` | Room or action target not found |
| `409` | Out-of-turn action or stale/conflicting update |
| `500` | Server or database error |

## Database Documentation

### Tables

#### `public.rooms`

| Column | Type | Constraints |
| --- | --- | --- |
| `code` | `varchar(6)` | Primary key, uppercase A-Z/0-9 pattern |
| `state` | `jsonb` | Not null, authoritative `GameState` |
| `version` | `integer` | Not null, default `0`, optimistic concurrency |
| `updated_at` | `timestamptz` | Updated on mutations, default `now()` |

#### `public.presence`

| Column | Type | Constraints |
| --- | --- | --- |
| `room_code` | `varchar(6)` | Foreign key to `rooms(code)` on delete cascade |
| `player_id` | `varchar(32)` | Composite primary key with `room_code` |
| `last_seen` | `timestamptz` | Refreshed during joins/state/action requests |

Composite primary key:

```text
presence(room_code, player_id)
```

Foreign key:

```text
presence.room_code -> rooms.code
```

Both tables have RLS enabled. Direct `anon` and `authenticated` access is revoked; direct table access is granted to `service_role`.

### State JSON

`rooms.state` is a serialized `GameState` containing:

- Host and room code
- Lobby/playing/stacking/results phase
- Passing direction
- Round number and timestamps
- Turn index and pass count
- Player IDs, secrets, names, hands, totals, placement points, and flags
- Last pass and stack order

Important nested fields include `GameState.turn`, `turnsTaken`, `passSeq`, `lastPass`, `initialFour`, `roundPoints`, `total`, `placed`, and the announcer/stack fields. `Player.token` is a secret retained in JSON and used only for server authentication. `Slip.id` identifies a slip inside a player's hand; `Slip.name` is the slip-name label.

The JSON contains tokens and hidden hands, but normal clients cannot access the table directly. The Edge Function removes/reprojects secret fields before returning `RoomView`.

### ER Diagram

```mermaid
erDiagram
    ROOMS ||--o{ PRESENCE : "has presence for"
    ROOMS {
        varchar code PK
        jsonb state
        integer version
        timestamptz updated_at
    }
    PRESENCE {
        varchar room_code PK,FK
        varchar player_id PK
        timestamptz last_seen
    }
```

### Expiration

`public.sweep_expired_rooms(p_ttl_minutes)` deletes rooms where the newer of `updated_at` and maximum player `last_seen` is older than the configured TTL. The default TTL is 120 minutes. The function is `security definer` and executable only by `service_role`.

## Authentication and Security

### Implemented Authentication Model

This project does not implement Supabase Auth, passwords, email accounts, or traditional user accounts. A room seat is authenticated by a pair of:

- Public player ID
- UUID-derived room token

The token is generated in the Edge Function and returned to the browser. The browser stores it in `localStorage`, then sends it with actions and state requests.

### Authorization

- `authenticate()` verifies player ID and token against `GameState.players`.
- The engine verifies host actions before mutation.
- Host-only actions include direction changes, start, kick, room end, place-all, play-again, and return-to-lobby.
- Lobby-only actions reject joins/start-phase changes in active games.
- Turn-based actions verify the seat index.
- Passing verifies that the slip belongs to the acting player.

### Protected Data

- Room and presence tables reject direct anonymous/authenticated access.
- `toView()` removes hidden opponent hands and secrets.
- Opponent hands in `RoomView` are either `null` or represented only by slip count.
- Realtime broadcasts do not contain room state or card data.

### Browser and Input Protections

- Room codes are normalized and constrained to six characters.
- Names are trimmed and whitespace-normalized.
- Names are limited to 14 characters in the UI and server engine.
- Player and slip names are checked for unique/cross-name collisions.
- Mutation requests validate every supported action and relevant parameters.

### Limitations

- The browser owns a bearer-like token in `localStorage`; clearing or copying it can affect recovery/impersonation.
- The join endpoint's CORS policy is open, as expected for a public browser game.
- The Edge Function itself disables JWT verification and uses custom room authentication.
- No TLS-specific application code exists; deploy through HTTPS providers.

## UI and Design System

### Visual Philosophy

The interface uses a warm paper-and-felt visual language:

- Paper slips with a textured `clip-path` shape
- Wood/felt-inspired table colors
- Rounded cards
- Handwritten accent fonts
- Small avatars derived from names
- Color-coded online and turn indicators

### Light/Dark Theme

CSS variables define light and dark values for background, ink, cards, accent, warning, and success colors. Dark mode follows `prefers-color-scheme`.

### Layout

- Mobile-first stacked layouts
- Two-column home and lobby layouts at medium/large breakpoints
- Responsive hand slip sizes
- Desktop round table with 440px hand panel
- Landscape compact customization for short-height screens
- Safe-area top padding for mobile devices

### Reusable Components

- `card`, `.btn`, `.input`, and `.paper` CSS primitives
- `SlipCard` / `SlipFace`
- `RoundTable`
- `StackView`
- `NameField`
- `TopBar` / `CodeActions`
- Avatar helper and seat hue helper

### Accessibility

- Semantic buttons and form labels
- `aria-live` turn and status regions
- ARIA pressed state on selected slips
- 44px-or-larger controls
- Visible keyboard focus outlines
- Reduced-motion handling
- Light/dark high-contrast themes

## Error Handling and Application States

| State | Implementation |
| --- | --- |
| Initial router loading | Shows the home form briefly until browser location is read |
| Opening room | `Opening the table…` |
| Joining/creating | Disabled submit button with `One moment…`/`Joining…` |
| Room names loading | “Checking names in this room…” |
| Connecting snapshot | “Joining the table…” |
| Reconnecting | Live reconnect notice after three seconds |
| Stale/denied session | Local session cleared and join gate reopened |
| Room closed/expired | Closed-room card with **Back to home** |
| Name conflict | Inline red status and disabled submit |
| Invalid game action | API message shown in alert |
| Network failure | “Can't reach the server. Check your connection.” |
| Lobby waiting | Host waiting or player waiting status |
| Empty seats | Dotted player placeholders |
| Offline turn holder | Table and banner indicate offline waiting |
| Successful actions | Realtime snapshot and UI phase changes |
| Copy/share failure | Fallback copy or failure status |

Action-specific errors are not globally retried after failure; the UI usually reuses the latest room snapshot on the next realtime/poll refresh.

## Deployment

### Frontend Build

The Next.js configuration uses static export:

```bash
npm run build
```

Output is written to `out/`.

Build-time public environment variables are:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY="<public-key>"
npm run build
```

macOS/Linux:

```bash
export NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="<public-key>"
npm run build
```

### Firebase Hosting

The `.firebaserc` default project is `slips-17567`. `firebase.json` publishes `out/` and rewrites `/room/**` to `/index.html`.

```bash
firebase login
firebase deploy --only hosting
```

The Firebase rewrite is important because `/room/{CODE}` is resolved by the browser/React client rather than generated by Next.js.

### Supabase

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
npx supabase secrets set ROOM_TTL_MINUTES=120
npx supabase functions deploy slips-api
```

The deployed function requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the Supabase runtime.

### Domain and HTTPS

Firebase Hosting handles HTTPS and static path delivery. The Supabase project URL must use HTTPS or a URL where browser Realtime and Edge functions can communicate.

## Testing

The repository uses Vitest and currently contains unit tests:

- `src/game/engine.test.ts`
- `src/game/logic.test.ts`
- `src/components/NameField.test.ts`

The tests cover:

- Player/slip name uniqueness
- Rejoin behavior
- 3–10 player limits
- Host/direction/start rules
- Deck construction and shuffling
- Clockwise/anticlockwise turns
- Four-match and initial-deal waiting rules
- Passing hand sizes
- Stack scoring
- Name conflict messages

Run all tests:

```bash
npm test
```

Watch mode:

```bash
npm run test:watch
```

Type checking:

```bash
npm run typecheck
```

Linting:

```bash
npm run lint
```

Production build validation:

```bash
npm run build
```

Available npm scripts:

| Command | Script |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Create static export in `out/` |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest once |
| `npm run test:watch` | Run Vitest in watch mode |

No browser E2E test framework or test suite is currently implemented.

## Known Limitations and Future Improvements

### Known Limitations

- No traditional account system or password authentication.
- Room security depends on token secrecy stored in browser `localStorage`.
- The in-game lobby presence is inferred from refresh timestamps, not a persistent heartbeat during every UI phase.
- A non-host can press **Exit** during active play; the implementation does not implement an engine-side active-game removal path for that player.
- The host end-room confirmation is browser `window.confirm`.
- No turn timer is implemented.
- No formal E2E or component test suite.
- No in-app chat or messaging.
- No game-history or player-profile database.
- No server-side match replay or spectator mode.
- No dedicated Not Found page; the client recognizes only `/`, `/?room={CODE}`, and `/room/{CODE}`, while Firebase falls through to 404 for arbitrary unmatched paths.
- Room TTL behavior depends on the Edge sweep function being called.
- There is no host transfer, active-game removal, spectator mode, or durable account/profile layer.
- The top-bar copy control in a live room intentionally has no clipboard fallback; lobby copy/share offers a fallback `document.execCommand("copy")`.

### Possible Future Improvements

- Add Supabase Auth or ephemeral player sessions
- Add automatic active-player reconnect and host replacement
- Add a no-turn-timer configurable timeout
- Add E2E tests for room creation, joining, passing, and stacking
- Add board/sound preference settings
- Add richer room analytics and round history
- Add explicit active-game leave handling
- Add private/hosted room permissions
- Add localization and alternate rulesets
- Add a dedicated 404 page and route metadata

These items are proposals and are not implemented in the current repository.

## Troubleshooting

### “Set NEXT_PUBLIC_SUPABASE_URL…”

The build or browser reached a Supabase helper without required public environment variables.

```bash
cp .env.example .env.local
```

Set both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, then restart `npm run dev`.

### Room state shows as closed

The room may have been deleted by the host, expired through `sweep_expired_rooms`, or never persisted. Verify:

1. The Edge Function uses the correct project.
2. The migration has been applied.
3. `ROOM_TTL_MINUTES` is configured correctly.
4. The room code exists in `public.rooms`.

### Cannot join a room link

Verify:

- The code is exactly six characters.
- The Edge Function is deployed.
- The host room has not started and reached the 10-player limit.
- Names are distinct and unique.
- Firebase `/room/**` rewrites to `/index.html`.

### Realtime updates fail

The client polls every four seconds. If polling also fails, confirm the Supabase URL/key, Edge function URL, CORS deployment, and browser network connection. Realtime channels have no state payload and require the channel event to trigger an authorized snapshot fetch.

### Supabase migration or RLS failure

Confirm `npx supabase db push` used the intended project and that the Edge Function service role is valid. Direct browser access to `rooms` and `presence` is intentionally denied.

### Build warnings or static export errors

Run:

```bash
npm run typecheck
npm run lint
npm run build
```

Static export disallows server-only Next.js behaviors. Keep room operations in the Supabase Edge Function rather than Next.js server routes.

### No sound

Audio is generated in Web Audio and only starts after browser user interaction. Check that the top-bar mute button is not enabled and that the browser allows Web Audio.

## Contribution Guidelines

1. Fork the repository and create a branch:

   ```bash
   git switch -c feature/your-change
   ```

2. Keep game transitions in `src/game/engine.ts` and reusable pure rules in `src/game/logic.ts`.
3. Keep player-specific projection logic in `src/game/view.ts`.
4. Use existing TypeScript path alias `@/*` for `src/*`.
5. Add focused Vitest coverage for behavior changes.
6. Run before submitting:

   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```

7. Do not expose service-role keys or real credentials.
8. Describe the affected page, API endpoint, database state, and test coverage in the pull request.

## License and Acknowledgements

No `LICENSE` file is present in the repository root. A license is therefore **not documented or granted by this README**. Before redistribution or commercial use, confirm the intended license with the repository owner.

The project is built with Next.js, React, TypeScript, Tailwind CSS, Supabase, and Firebase Hosting. The Slips visual theme uses CSS and browser-generated paper/table effects; no external image or audio asset directory is required.
