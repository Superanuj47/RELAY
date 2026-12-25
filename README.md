# Relay — Crash Detection & Emergency Response Prototype

> **Simulation only.** All people, routes, crews, and hospitals are fictional. Alerts stay inside this prototype and do not contact emergency services.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Relay starts in **Local Live Sync** mode (`BroadcastChannel` + `localStorage`) so updates appear live across tabs without refreshing.

## Core Screens

1. **Live Demo (`#/demo`)** — Driver phone and Control Room side by side: tap **Manual SOS**, acknowledge the case, assign **Unit B**, and watch the phone update live.
2. **Driver (`#/driver`)** — Manual SOS, trip timer, and the 4 saved scenarios (`Pothole`, `Hard braking`, `Possible crash`, `Weak impact`) with a breakdown of why a safety check triggered.
3. **Control Room (`#/control`)** — Unacknowledged-first incident list, Leaflet map with OpenStreetMap attribution, Unit A/B/C and Hospital A/B/C recommendations, and case timeline.
4. **Crew & Hospital (`#/crew`)** — Unit B/C accept or decline, mark On Scene, send hospital advance notice, and confirm receipt separately (`sent ≠ accepted`).

## Optional: Connect Supabase Realtime (Phone + Laptop)

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor.
2. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`).
3. Restart `npm run dev` — Relay automatically switches to **Supabase Realtime**.
