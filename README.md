# TSH-Chart v2

Real-time candlestick, liquidity, and orderflow charting terminal for **Binance USDT-M Perpetual Futures**. Built with a sharp industrial aesthetic (`Obsidian Dark` and `Paper Light`), multi-pane split layouts, dockable `L2 DOM` / `T&S` / `Footprint` panels, a bottom session & economic news timeline strip, drawing tools, price alerts, and full PWA support.

## Highlights

- **Real-Time Market Feed:** Live Binance Futures WebSocket candlesticks with auto-reconnect, watchdog recovery, server clock synchronization, automatic gap-fill on tab focus, dynamic `tickSize`/`precision`, and lazy-loaded history on scroll.
- **Multi-Chart Workspace:** Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) with resizable dividers, pane `SWAP`, pane `MAX`, and persistent local layout state.
- **Isolated Indicator System:** Organized into `Orderflow` and `Volumes` tabs with live-update settings, snapshot revert, templates, and per-symbol overrides:
  - **Wall Heatmap:** Rolling liquidity trail and live resting wall bands synced directly to the `L2 DOM` wall threshold. Rendered with cached 16-tier **Bayer 4x4 bitmap dithering** (`Dither` / `Solid` toggle, dual-encoded density + opacity/brightness), adaptive column bucketing with horizontal span merging to prevent overlap on higher timeframes, `Min persist` dwell filtering (`Off`, `30s`, `60s`, `2m`, `5m`, `10m`, `15m`), and **`Hide pulled`** toggle to keep only live active walls visible.
  - **Absorption Detector:** Independent tick-step Effort-vs-Result detector built on the shared 1m orderflow store, wick-edge rejection detection, consolidated `Holding` zones with `Nx` touch badges, right-edge diamond rail with proximity reveal and click-to-pin controls, and `Advanced` threshold overrides.
  - **Footprint:** Bid x Ask clusters, per-candle delta, and volume profile views backed by the shared 1m `@aggTrade` bucket cache, plus a dockable `FP TABLE` panel with a `CandleSpine`.
  - **Volume Profile:** Auto Daily/Session mirrored volume and delta profiles derived from the shared 1m orderflow feed.
  - **Big Trades:** `@aggTrade` overlay bubbles with same-direction clustering, notional/qty filters, 30-day IndexedDB caching, and live sync to `Time & Sales` (`Big only`).
  - **CVD (Cumulative Volume Delta):** Sub-pane indicator with `Candle`, `Line`, `Delta`, and `Line+Delta` modes, sub-timeframe wick folding, live `@aggTrade` updates, and `Daily`/`Session`/`None` resets.
- **Dockable Orderflow Panels:**
  - **L2 DOM:** Real-time orderbook synced via REST snapshot + WS diff stream with sequence validation, `10L–100L` depth options with independent scrollable Asks and Bids lists, price step grouping, mirrored horizontal layout when docked to the bottom, and notional `USDT` `Wall Highlight`.
  - **Time & Sales (T&S):** Buffered `@aggTrade` tape with deduplication, buy/sell ratio & net delta summary, adaptive side/bottom dock views, and `Big only` filtering synced with `Big Trades`.
- **Drawing Tools & Profiles:** Horizontal lines, rays, trendlines, ranges, and interactive **FRVP** (Fixed Range Volume Profile) / **AVP** (Anchored Volume Profile) tools.
- **Price Alerts:** Draggable horizontal alert lines (`cross_above`, `cross_below`, `both`) monitored across active symbols via `@bookTicker`, floating inline control bar, chart-scoped bottom-left toast stack, optional Web Audio chime, and Service Worker notifications.
- **Timeline Strip (Sessions, News & HMR):** DPR-aware strip below the time axis displaying DST-aware trading sessions (`ASIA`, `LDN`, `NY`, and overlaps), Economic News markers (via `/api/news`), and configurable HMR countdown windows.
- **Workspace Utilities & Snapshot:** Slim `h-9` hairline topbar, pair search modal (`/` & `Ctrl+K`), grouped timeframe selector with favorites, right-click context menu, fullscreen toggle, 5-tab Settings modal, and PNG Snapshot export (`Chart Only` / `Full Workspace`, `Save .png` & `Copy`).
- **PWA & Mobile Responsive:** Installable as a standalone app (**TSH-Chart**) with dynamic `theme-color`, offline shell caching, safe-area insets, scrollable mobile topbar, fixed mobile popovers, and a tabbed bottom-sheet dock (`DOM`, `T&S`, `FP`) on small screens (`< 640px`).

## Tech Stack

- **Core:** React 19, TypeScript 6, Vite 8
- **Styling:** Tailwind CSS v4
- **Charting:** TradingView Lightweight Charts v5
- **State & Storage:** Zustand v5, `localStorage`, IndexedDB
- **Data:** Binance Futures REST API & WebSocket Streams

## Getting Started

```bash
npm install
npm run dev
```

During local development, `/api/news` requests are proxied through Vite. For production deployments, point `/api/news` to your serverless proxy or configure a custom endpoint under **Settings -> Timeline**.

### Available Scripts

```bash
npm run build    # Type-check with TypeScript and build for production
npm run lint     # Run ESLint
npm run preview  # Preview the production build locally
```

## Notes

- All market data streams directly from Binance USDT-M Futures in the browser; no backend database or API keys are required for charting, L2 DOM, T&S, or orderflow indicators.
- Price alerts and Service Worker notifications run client-side while the app/tab is active.
- Development architecture rules, active operational state, and backlog are tracked in [CONTEXT.md](./CONTEXT.md) and [CHANGELOG.md](./CHANGELOG.md).
