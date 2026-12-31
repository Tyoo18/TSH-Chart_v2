# TSH-Chart v2

A client-side, real-time candlestick, liquidity, and orderflow charting terminal for **Binance USDT-M Perpetual Futures**. Designed with a focused, low-noise interface (`Obsidian Dark` and `Paper Light`) using uniform 1px hairline borders, sharp `0px` corners across controls/panels/modals, and crisp data surfaces, TSH-Chart v2 combines multi-pane charting, dockable orderflow panels, modular canvas-rendered indicators, interactive drawing profiles, price alerts, and Progressive Web App (PWA) support directly in the browser.

---

## Key Features

### Real-Time Market Engine & Multi-Chart Workspace
- **Live Binance Futures Feed:** Direct WebSocket candlestick streaming with auto-reconnect, watchdog recovery, server clock synchronization, automatic gap-fill on tab focus, dynamic `tickSize`/precision handling, and lazy-loaded history on scroll.
- **Snap Layout Grid:** Multi-pane workspace (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) featuring resizable dividers, pane `SWAP` and `MAX` controls, and persistent local state.
- **Navigation & Utilities:** Hairline `h-9` topbar, fast pair search (`/` or `Ctrl+K`), grouped timeframe selector with favorites, context menu, fullscreen mode, 5-tab Settings modal, and PNG Snapshot export (`Chart Only` or `Full Workspace`, download or copy to clipboard, auto-closing after `Saved`/`Copied`).

### Orderflow Indicators
Organized into **Orderflow** and **Volumes** categories with live-updating settings, template presets, and per-symbol overrides:
- **Wall Heatmap:** Rolling liquidity trail and resting wall bands synced to the `L2 DOM` wall threshold. Features ordered **Bayer 4x4 bitmap dithering** (`Dither` / `Solid` toggle), a 16-tier `CanvasPattern` cache, adaptive column bucketing with horizontal span merging, `Min persist` dwell filtering (`Off` to `15m`), `Hide pulled` live-wall filtering, and IndexedDB persistence.
- **Absorption Detector:** Tick-step Effort-vs-Result detector powered by the shared 1-minute orderflow bucket store, complete with wick-edge rejection, consolidated `Holding` zones (`Nx` touch badges), uniform zone rendering, a right-edge diamond rail with hover-only tooltips and click-to-toggle zone visibility, and `Advanced` threshold controls.
- **Footprint:** Bid x Ask clusters, per-candle delta, stacked imbalance zones, and profile views backed by a shared `@aggTrade` cache, paired with a dockable `FP TABLE` panel featuring a `CandleSpine`, `BxA` / `Profile` / `Delta` modes, `Hover`/`Live` candle sources, and desktop double-click `PIN`.
- **TPO (Market Profile):** 30-minute Market Profile overlay (`A`–`Z`, `a`–`v`) with selectable UTC session start hour (default `00:00 UTC`), `Collapsed`/`Split` modes with auto letter-to-block LOD, `POC`, `70%` Value Area (`VAH`/`VAL`), Initial Balance (`A`–`B`), and Single Prints.
- **Volume Profile:** Automatic `Daily`, `Weekly`, `Monthly`, and `Session` mirrored volume/delta profiles computed from the shared 1-minute orderflow feed with kline-estimated fallback for older history, plus `VWAP`, `Peak` (HVN), and `Valley` (LVN) lines inside the volume histogram (also shared with `FRVP`/`AVP`).
- **Big Trades:** `@aggTrade` bubble overlay with same-direction clustering, notional/quantity filters, 30-day IndexedDB caching, and `Big only` synchronization with Time & Sales.
- **Open Interest (OI):** Sub-pane indicator (`Line` / `Delta` modes, `Contracts` / `USDT est. live` units) with IndexedDB history cache (>1 month accumulation), lazy-loaded history (`5m`–`1d`; `1m` maps to `5m`), and a shared 5s live poller per symbol.
- **Cumulative Volume Delta (CVD):** Dedicated sub-pane indicator supporting `Candle`, `Line`, `Delta`, and `Line+Delta` modes, sub-timeframe wick folding, live `@aggTrade` updates, and `Daily`/`Session`/`None` resets.

### Dockable Panels & Timeline
- **L2 DOM:** Sequence-validated orderbook (`REST` snapshot + `WebSocket` diff stream), `10L–100L` depth options with independent Asks/Bids scrolling, price-step grouping, mirrored bottom-dock layout, notional `USDT` Wall Highlighting, and an integrated **Speed of Tape (SoT)** strip (buy/sell rate, `1s`/`5s`/`10s` window, `60s` warmup into a `5m` rolling baseline, configurable spike highlight).
- **Time & Sales (T&S):** Deduplicated, buffered `@aggTrade` tape showing buy/sell ratio, net delta summary, adaptive side/bottom dock views, and `Big only` filtering.
- **Timeline Strip:** DPR-aware strip below the time axis displaying DST-aware trading sessions (`ASIA`, `LDN`, `NY`, and overlaps), economic news markers (via `/api/news`), and configurable High Market Risk (HMR) countdown windows.

### Drawing Tools, Alerts & PWA
- **Drawing Tools & Profiles:** `Trendline`, `Horizontal Ray`, `Ray`, `Rectangle` (8-handle editing), `Fib Retracement`, `Price Range`, `Long`/`Short Position` with inline risk/reward bar, plus interactive **FRVP** (Fixed Range Volume Profile) and **AVP** (Anchored Volume Profile) tools. Includes per-symbol Undo/Redo, clipboard copy/paste, optional OHLC magnet, and `Shift` snap modifiers.
- **Price Alerts:** Draggable horizontal alert lines (`cross_above`, `cross_below`, `both`) monitored via `@bookTicker` with a bottom-center floating control bar (dismissed on outside click or `Esc`), chart-scoped toast stack, optional Web Audio chime, and Service Worker notifications.
- **Installable PWA & Responsive Mobile UI:** Offline app-shell caching (`sw.js`), dynamic `theme-color` syncing, safe-area insets, scrollable mobile topbar, fixed popovers, and a portrait tabbed bottom-sheet dock (`DOM`, `T&S`, `FP`) below `768px` (`max-width: 767px` and `orientation: portrait`), with compact landscape sizing at `max-height: 500px`.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **UI Framework** | React 19 (`^19.3.1`), TypeScript 6 (`~6.0.3`) |
| **Build Tool** | Vite 8 (`^8.4.3`), `@vitejs/plugin-react` |
| **Styling** | Tailwind CSS v4 (`^4.3.5`), CSS custom properties (`--tsh-*`) |
| **Charting Engine** | TradingView Lightweight Charts v5 (`^5.4.0`), `fancy-canvas` |
| **State & Storage** | React Hooks, `useSyncExternalStore`, `localStorage`, IndexedDB |
| **Linting** | ESLint 10 (`^10.17.0`), `typescript-eslint` |
| **Icons & Fonts** | Inline SVG (zero icon library), System UI font stack |

---

## Getting Started

### Prerequisites
- Node.js 18+ (or 20+ recommended)
- npm

### Installation & Local Development

```bash
git clone https://github.com/tyoo18/TSH-Chart_v2.git
cd TSH-Chart_v2
npm install
npm run dev
```

During local development, Vite automatically proxies `/api/news` requests to the upstream economic calendar feed (configured in `vite.config.ts`). For production hosting, deploy `api/news.ts` as a serverless endpoint at `/api/news` or set a custom endpoint URL under **Settings -> Timeline**.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Vite development server with HMR and `/api/news` proxy |
| `npm run build` | Run TypeScript type-checking (`tsc -b`) and build production assets |
| `npm run lint` | Lint the codebase with ESLint |
| `npm run preview` | Preview the production build locally |

---

## Credits & Resources

TSH-Chart v2 is built on top of open web standards, public market data APIs, and open-source libraries:

### Market Data & External APIs
- **[Binance USDT-M Futures API](https://www.google.com/search?q=https%3A%2F%2Fdevelopers.binance.com%2Fdocs%2Fderivatives%2Fusds-margined-futures%2Fgeneral-info)** — Live market data via REST (`https://fapi.binance.com/fapi/v1`) and WebSocket streams (`wss://fstream.binance.com/ws`), including candlesticks, `exchangeInfo`, server time, orderbook depth snapshots/diffs, `@aggTrade`, and `@bookTicker`.
- **[Forex Factory / Fair Economy Economic Calendar](https://www.google.com/search?q=https%3A%2F%2Fnfs.faireconomy.media%2Fff_calendar_thisweek.json)** — Weekly macroeconomic event feed used for Economic News markers on the timeline strip (proxied via `/api/news`).

### Libraries & Tooling
- **[TradingView Lightweight Charts v5](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Ftradingview%2Flightweight-charts)** — High-performance financial charting engine and `ISeriesPrimitive` custom canvas rendering API.
- **[fancy-canvas](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Ftradingview%2Ffancy-canvas)** — Device-pixel-ratio (DPR) canvas coordinate utility provided alongside Lightweight Charts.
- **[React](https://www.google.com/search?q=https%3A%2F%2Freact.dev%2F)** & **[TypeScript](https://www.google.com/search?q=https%3A%2F%2Fwww.typescriptlang.org%2F)** — Core component architecture and static type safety.
- **[Vite](https://www.google.com/search?q=https%3A%2F%2Fvite.dev%2F)** — Development server, bundler, and proxy tooling.
- **[Tailwind CSS v4](https://www.google.com/search?q=https%3A%2F%2Ftailwindcss.com%2F)** — Utility-first styling with CSS-variable theming tokens.
- **[ESLint](https://www.google.com/search?q=https%3A%2F%2Feslint.org%2F)** & **[typescript-eslint](https://www.google.com/search?q=https%3A%2F%2Ftypescript-eslint.io%2F)** — Code quality and static analysis.

### Web Platform APIs
- HTML5 **Canvas 2D API**, **IndexedDB**, **`localStorage`**, **Service Worker & Notifications API**, **Web Audio API**, and **`useSyncExternalStore`** for client-side persistence, real-time rendering, and offline shell caching.

---

## Notes & Disclaimer

- **Client-Side Architecture:** All market data streams directly from Binance USDT-M Futures in the browser. No backend database or exchange API keys are required for charting, L2 DOM, T&S, or orderflow indicators.
- **Historical Data Limitation:** Binance `/aggTrades` REST history is limited to roughly 48 hours; older gaps cannot be backfilled via REST and are gracefully handled by the app.
- **Alerts Scope:** Price alerts and Service Worker notifications operate client-side while the application tab or PWA context is active.
- **No Financial Advice & Non-Affiliation:** TSH-Chart v2 is an independent analytical and charting tool provided for educational and informational purposes only. It is not affiliated with, endorsed by, or sponsored by Binance, TradingView, or Forex Factory / Fair Economy.

## Development Documentation

- [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md) — Architecture invariants, complete file inventory with line counts, storage keys, active TODOs, and technical debt.
- [CHANGELOG.md](https://www.google.com/search?q=.%2FCHANGELOG.md) — Detailed implementation history and verification logs.
