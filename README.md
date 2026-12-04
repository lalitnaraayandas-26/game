# APEX HORIZON

**APEX HORIZON** is a 3D open-world car racing showcase built with **React 19**, **TypeScript**, **Three.js** (`@react-three/fiber` + `@react-three/drei`), **Rapier** (`@react-three/rapier`), and **Colyseus** (`@colyseus/core` + `@colyseus/sdk`). It features a continuous 3,000m × 3,000m chunk-streamed open world across 8 biomes, 6 original fictional vehicle classes, customization garage, local 2-player split-screen on one keyboard, genuine online 1v1 multiplayer with private room codes and reconnection recovery, and procedural Web Audio synthesis.

---

## Features

- **7 Complete Game Modes**:
  1. **Free Roam** — Explore all 8 connected biomes with Pause Quick Warp.
  2. **Circuit Racing** — 3-lap race on Apex International Circuit vs. an AI rival.
  3. **Sprint Racing** — Point-to-point events (Kurogane Pass Hillclimb & Azure Coastline Sprint) vs. an AI rival.
  4. **Drift Mode** — 120-second timed combo & multiplier scoring in Dockside Drift Park.
  5. **Time Trial** — Solo 3-lap hotlap attack with Gold / Silver / Bronze medal benchmarks.
  6. **Local 2P Split-Screen** — Single-canvas, single-Rapier-world vertical or horizontal split-screen with independent cameras, HUDs, and conflict-free controls.
  7. **Online Multiplayer** — Real Colyseus 1v1 private rooms with 6-character codes, server-authoritative countdown/checkpoints/results, smooth remote interpolation, and 30-second disconnect/reconnect grace recovery.
- **8 Connected Open-World Biomes** (250m × 250m chunk streaming):
  - Metro Core (modern city grid, overpass bridge, mountain-access tunnel)
  - Apex Showroom Plaza (glass pavilion, display pads, parking stalls)
  - Horizon Expressway (4-lane divided perimeter ring & radial connectors)
  - Apex International Circuit (2.35 km closed track, curbs, grandstands, gantry)
  - Dockside Drift Park (140m skidpad + 4 linked hairpins)
  - Azure Coastline (sandy beaches, animated ocean water, coastal corniche)
  - Kurogane Pass (alpine switchbacks rising to 142m with rock cliffs & guardrails)
  - Solis Valley (rolling countryside hills, forests, farm barns, rural loops)
- **6 Original Fictional Vehicle Classes & Garage**:
  - **Kurogane Motors — K-77 Apex** (`sports`, RWD)
  - **Valken Dynamics — V12 Stratos** (`supercar`, AWD)
  - **Ironforge Auto — Thunderbolt 440** (`muscle`, RWD)
  - **Aurelia Automotive — Solis GT** (`sedan`, AWD)
  - **TerraPeak Works — Ridgeback X8** (`suv`, AWD)
  - **Scuderia Nova — R-Zero Prototype** (`racing`, RWD)
  - Customize body paint color & finish (`Gloss`, `Metallic`, `Matte`, `Pearl`), wheel color, rim style (`Stock`, `5-Spoke`, `Mesh`, `Aero Disc`), rear spoiler (`None`, `Lip`, `GT Wing`), aero kit (`Stock`, `Street`, `Track`), and headlights.
- **Graphics, Weather & Audio**:
  - PBR materials, ACES Filmic tone mapping, dynamic day/night cycle, rain weather with wet-road grip reduction, Low/Medium/High/Ultra presets, individual resolution/shadow/post-processing/draw-distance controls, and optional experimental WebGPU detection with automatic WebGL2 fallback.
  - Pure Web Audio API procedural synthesis (RPM-responsive dual-oscillator engine, tire screech, collision thuds, wind/rain ambience, UI clicks, countdown/lap chimes, and toggleable synth music).

---

## Architecture

```
apex-horizon/
├── shared/          # @apex-horizon/shared — types, terrain heightfield, roads, tracks, vehicle specs, race/drift math, Colyseus schemas
├── client/          # @apex-horizon/client — Vite + React 19 + R3F + Rapier + Zustand + 12 UI screens + Web Audio + Colyseus SDK
├── server/          # @apex-horizon/server — Node.js + Express + Colyseus RaceRoom & 6-char roomCodeRegistry
├── scripts/         # Deterministic CC0 asset fetcher & procedural GLB generator
├── tests/e2e/       # Playwright browser end-to-end tests
└── ASSET_CREDITS.md # Complete provenance and CC0 1.0 licensing documentation
```

---

## Prerequisites

- **Node.js**: `v20.0+` (verified on Node `v26.14.0` and npm `11.21.3`)
- **Modern Desktop Browser** with WebGL2 enabled (Chrome, Edge, Firefox)

---

## Installation & Asset Preparation

1. **Install all workspace dependencies** (no `--legacy-peer-deps` required):
   ```bash
   npm install
   ```
2. **Prepare / verify 3D models & PBR textures** (downloads Poly Haven CC0 textures/HDRIs or generates deterministic fallback assets cleanly if offline):
   ```bash
   npm run assets:prepare
   ```
3. **Configure environment variables** (optional for local defaults):
   ```bash
   cp .env.example .env
   ```

### Environment Variables (`.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `2567` | HTTP & Colyseus WebSocket server port |
| `HOST` | `0.0.0.0` | Network interface bind address |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s) for Express `/api/rooms/lookup/:code` |
| `VITE_COLYSEUS_WS_URL` | `ws://localhost:2567` | WebSocket URL used by client (auto-derived from `window.location` if omitted) |
| `VITE_SERVER_HTTP_URL` | `http://localhost:2567` | HTTP lookup URL used by client (auto-derived from `window.location` if omitted) |
| `VITE_ENABLE_WEBGPU_EXPERIMENTAL` | `true` | Enables WebGPU adapter probe when user opts in via Settings |

---

## Local Development

Run both the Vite frontend (`http://localhost:5173`) and Colyseus multiplayer server (`ws://localhost:2567`) concurrently:

```bash
npm run dev
```

Or run them separately:

```bash
# Terminal 1 — Colyseus Server
npm run dev:server

# Terminal 2 — Vite Client
npm --workspace=@apex-horizon/client run dev
```

---

## Multiplayer Server Setup

1. Ensure the server is running (`npm run dev:server` or `npm run start:server` after building).
2. Verify server health:
   ```bash
   curl http://localhost:2567/health
   # {"ok":true,"service":"apex-horizon-server"}
   ```
3. In the game, click **Online Multiplayer** -> **Create Private Room** on Player 1's browser to receive a 6-character room code (e.g., `K7M2P9`).
4. Open a second browser window/session, click **Online Multiplayer**, enter the 6-character code, click **Join Room**, both players click **Ready Up**, and the host clicks **Start Online Race**.
5. If a client drops mid-race, the server preserves their slot for **30 seconds** (`allowReconnection`), and the client can automatically or manually recover using its cached `sessionStorage` reconnection token.

---

## Verification Commands

- **Typecheck all workspaces (`shared`, `server`, `client`)**:
  ```bash
  npm run typecheck
  ```
- **Unit & Server Integration Tests (Vitest)**:
  ```bash
  npm run test
  ```
- **End-to-End Browser Tests (Playwright)**:
  ```bash
  npm run test:e2e
  ```

---

## Production Build & Deployment

1. **Build all workspaces (`shared` -> `server` -> `client`)**:
   ```bash
   npm run build
   ```
   - Server compiled output: `server/dist/index.js`
   - Client static production bundle: `client/dist/`
2. **Start the production Colyseus server**:
   ```bash
   PORT=2567 HOST=0.0.0.0 CLIENT_ORIGIN=https://your-game-domain.example npm run start:server
   ```
3. **Serve `client/dist/`** via any static CDN or reverse proxy (Nginx, Caddy, Cloudflare Pages, etc.) and proxy `/api/*` and WebSocket upgrades (`wss://`) to the Node.js Colyseus server on `PORT`.
   - Set `VITE_COLYSEUS_WS_URL` and `VITE_SERVER_HTTP_URL` at Vite build time if the multiplayer server runs on a separate domain/port.

---

## Default Controls

| Action | Player 1 (1P & 2P Left/Top) | Player 2 (2P Right/Bottom) |
|---|---|---|
| Throttle | `W` *(or `↑` in 1P only)* | `↑` |
| Brake / Reverse | `S` *(or `↓` in 1P only)* | `↓` |
| Steer Left / Right | `A` / `D` *(or `←` / `→` in 1P only)* | `←` / `→` |
| Handbrake | `Space` | `Numpad 0` / `/` |
| Nitro Boost | `Left Shift` | `Numpad Enter` / `Right Shift` |
| Cycle Camera | `C` | `.` |
| Headlights | `L` | `;` |
| Reset Car | `R` | `Backspace` |
| Turn Indicators | `Q` / `E` | `[` / `]` |
| Pause Menu | `Esc` | `Esc` |

All bindings are remappable in **Settings** and persisted in `localStorage`.

---

## Known Limitations

- **Experimental WebGPU**: WebGPU rendering (`three/webgpu`) is gated behind user opt-in in Settings and browser adapter availability; `<PostProcessingRig>` (`@react-three/postprocessing` Bloom/N8AO) targets the WebGL2 baseline and is automatically bypassed when WebGPU or Local 2P Split-Screen is active.
- **Online Multiplayer Room Size**: Private Colyseus rooms are designed and tuned for 1v1 (2-player) head-to-head competition (`MAX_ROOM_PLAYERS = 2`).
- **Physics Authority**: Vehicle chassis simulation runs locally in Rapier at 60 Hz for crisp responsiveness, while the Colyseus server validates pose bounds/speed sanity and authoritatively evaluates checkpoints, laps, timers, and race winners.

---

## Performance Profiling

> *Baseline profiling metrics (measured via `window.__APEX_METRICS__` in Chromium across Low / Medium / High / Ultra presets, 2P Split-Screen, and chunk streaming sweeps) will be recorded here during Gate 1 verification.*

| Scenario | Preset | Avg FPS | Avg Frame (ms) | Draw Calls | Loaded Chunks | Geometries | Textures |
|---|---|---|---|---|---|---|---|
| 1P Free Roam (City) | High (1080p) | *Pending Gate 1* | — | — | — | — | — |
| 1P Free Roam (City) | Low (1080p) | *Pending Gate 1* | — | — | — | — | — |
| 1P Free Roam (City) | Ultra (1080p) | *Pending Gate 1* | — | — | — | — | — |
| Local 2P Split-Screen | High (1080p) | *Pending Gate 1* | — | — | — | — | — |
| Chunk Streaming Sweep | High (1080p) | *Pending Gate 1* | — | — | — | — | — |
