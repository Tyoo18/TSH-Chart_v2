# TSH-Chart v2

Real-time candlestick and orderflow charting terminal for **Binance USDT-M Perpetual Futures**, built with a modular architecture, dark industrial theming (`Obsidian Dark` & `Paper Light`), multi-pane layouts, dockable `L2 DOM` & `T&S` panels, a bottom timeline strip (`Sessions`, `Economic News`, and `HMR`), and an isolated indicator system (`Big Trades`, `CVD`, and `Absorption Detector`).

## Features

- **Real-Time Chart & Data Sync:** Live Binance Futures WebSocket candlestick streaming with auto-reconnect, watchdog recovery, server clock sync, automatic gap-fill on tab focus, dynamic `tickSize`/`precision` from `exchangeInfo`, and lazy-loaded history on scroll.

- **Navigation, Price Lines & HUD:** Free 2D panning, double-click axis reset, `Jump to Present` button, crosshair OHLCV readout, candle-close countdown badge, and `Bid`/`Ask` lines & labels (`Full width` or `Current candle to right`).

- **Multi-Chart Split View:** Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) with resizable split dividers, pane `SWAP`, and pane `MAX`.

- **Isolated Indicators & Menu:** Declarative `ChartContext` architecture (`attachChartPrimitive()` / `detachChartPrimitive()`) keeping `ChartCanvas.tsx` decoupled from indicator logic, hairline `Indicators` popover (`TEMPLATES`, `Chart Area`, catalog picker), live-update settings modal with snapshot revert, and per-symbol `localStorage` overrides (`tsh_chart_v2_indicators`).
  - **Big Trades:** `@aggTrade` overlay bubbles with same-direction clustering, unit/threshold filters, hybrid notable cache in IndexedDB (`tsh_chart_v2_big_trades`, 30-day retention, 50K RAM cap, auto-pruning), windowed backfill (`20m`), and live sync to `TsPanel` (`Big only`).

  - **CVD (Cumulative Volume Delta):** Sub-pane indicator with hybrid `Candle`/`Line`/`Delta`/`Line+Delta` modes, anti-flicker series swapping, sub-timeframe historical wick folding + live `@aggTrade` wicks, reset windows (`Daily`/`Session`/`None`), and theme-synced polarity.

  - **Wall Heatmap:** Rolling trail and live resting wall bands synced directly to the `L2 DOM` wall threshold via `domSync.ts`, rendered with cached 16-tier **Bayer 4×4 bitmap dithering** (`Dither` / `Solid` toggle, dual-encoded density + opacity/brightness), dynamic threshold re-filtering, and a `Min persist` dwell-time filter (`30s`–`5m`) to isolate sticky liquidity walls.

  - **Absorption Detector:** Independent tick-step Effort-vs-Result detector powered by the shared 1m `TypedArray` bucket store, wick-edge rejection check, incremental closed-candle engine (`AbsorptionSignalEngine`), strongest-first `Holding` zone merging with `Nx` touch badges, collapsible `Advanced` threshold overrides, and session-only marker pin-extend to the right edge of the viewport.

- **Shared 1m Orderflow Bucket Layer:** Dedicated IndexedDB store (`tsh_chart_v2_orderflow_buckets`, `Float64Array` stride 4, 7-day rolling retention, coverage gap tracking) paired with a singleton ref-counted `@aggTrade` coordinator (`acquireOrderflowFeed()`) featuring adaptive pacing, `429`/`418` backoff, and periodic IDB flushing—ready for upcoming `Footprint` and `Volume Profile` modules.

- **Price Alerts:** Draggable horizontal alert lines (`cross_above`, `cross_below`, `both`) monitored across active symbols via `@bookTicker`, floating top inline control bar, chart-scoped bottom-left toast stack, optional Web Audio chime, and PWA Service Worker notifications.

- **Live L2 DOM & Wall Highlight:** Full L2 orderbook (`REST /depth` snapshot + WS `@depth` diff sync with sequence validation and auto re-sync), `10L–100L` depth options with independent scrollable Asks/Bids lists, tick grouping, mirrored horizontal layout with a vertical spread bar when docked to the bottom, and notional `USDT` `Wall Highlight`.

- **Live Time & Sales (T&S):** `@aggTrade` stream with `useRef` buffering, trade ID deduplication, throttled rendering, buy/sell ratio & net delta summary, adaptive side/bottom layouts (with milliseconds in bottom dock), and a live `Big only` toggle synced with `Big Trades` history and threshold.

- **Timeline Strip (Sessions, News & HMR):** `18px` DPR-aware canvas strip below the time axis displaying DST-aware sessions (`ASIA`, `LDN`, `NY`, and overlaps), **Economic News** markers (`High Impact` + `USD` default via `/api/news` proxy and `localStorage` caching), and default-on **HMR** windows with a compact topbar countdown badge.

- **Workspace Chrome, Settings & Snapshot:** Slim `h-9` hairline topbar, pair search modal (`/` & `Ctrl+K`), grouped timeframe dropdown with favorites, right-click context menu, fullscreen toggle, 5-tab Settings modal (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`, `Timeline`), and DOM-accurate PNG snapshot popover (`Chart Only` for `1x1` and `Full Workspace`, with `Save .png` & `Copy`, indicator badges, sub-pane separators, and anchored watermark).

- **PWA & Mobile Layout:** Installable as a standalone Progressive Web App (**TSH-Chart**) with `manifest.webmanifest`, `sw.js` shell caching, dynamic `theme-color`, `viewport-fit=cover` safe-area insets, scrollable mobile header, fixed mobile popovers, and a tabbed bottom-sheet dock (`DOM`, `T&S`, `FP`) on narrow screens (`< 640px`).

- **Local Persistence:** Automatically saves workspace layout, active panes, split ratios, dock positions, favorites, theme, timeline settings, and indicator configs in `localStorage`, plus historical orderflow caches in IndexedDB.

## Tech Stack

- **Framework:** React 19 + TypeScript 6
- **Build Tool:** Vite 8
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Charting Engine:** TradingView Lightweight Charts v5
- **Market Data:** Binance Futures REST API & WebSocket Streams
- **Client Storage:** `localStorage` & IndexedDB (`tsh_chart_v2_big_trades`, `tsh_chart_v2_orderflow_buckets`)

## Project Structure

```
public/
├── favicon.svg                 # Application icon & SVG favicon
├── icon-192.png                # PWA icon (192x192)
├── icon-512.png                # PWA icon (512x512)
├── icon-maskable-512.png       # Maskable PWA icon (512x512)
├── manifest.webmanifest        # PWA manifest (TSH-Chart)
├── sw.js                       # Service worker for app shell caching
├── icon-192.png                # PWA icon (192x192)
├── icon-512.png                # PWA icon (512x512)
├── icon-maskable-512.png       # PWA maskable icon (512x512)
├── icons.svg                   # SVG icon asset
├── manifest.webmanifest        # PWA web app manifest
└── sw.js                       # PWA service worker

src/
├── main.tsx                    # React entry point
├── index.css                   # Theme tokens (--tsh-*), base styles & 100dvh layout reset
├── App.css                     # Additional app-level styles
├── App.tsx                     # Hairline topbar, HmrBadge, modals & workspace state coordination
├── api/
│   └── news.ts                 # Economic calendar proxy handler (nfs.faireconomy.media)
├── core/
│   ├── types.ts                # Core TypeScript types (Chart, Workspace, DOM, T&S, Timeline)
│   ├── theme.ts                # Obsidian Dark / Paper Light presets & applyThemeCssVars()
│   ├── storage.ts              # localStorage persistence for workspace & timeline settings
│   └── snapshot.ts             # Offscreen canvas & DOM-walker PNG snapshot exporter
├── data/
│   ├── binance.ts              # Binance Futures REST & WebSocket adapters
│   ├── orderflowBucketTypes.ts # 1m TypedArray bucket types, coverage & pack/unpack helpers
│   ├── orderflowBucketStore.ts # IndexedDB tsh_chart_v2_orderflow_buckets (7-day rolling)
│   ├── orderflowFeedTypes.ts   # Shared @aggTrade coordinator contracts
│   └── orderflowFeedCoordinator.ts # Singleton ref-counted WS + REST backfill coordinator
├── chart/
│   ├── ChartCanvas.tsx         # Lightweight Charts v5 wrapper, price badges, pan/zoom & HUD
│   ├── MultiChartGrid.tsx      # Resizable multi-pane chart grid with swap/max controls
│   ├── ChartContext.tsx        # ChartContext & attachChartPrimitive() helper
│   └── ChartContextMenu.tsx    # Right-click canvas context menu
├── indicators/
│   ├── types.ts                # Indicator module contracts, overrides & preset types
│   ├── registry.ts             # ALL_INDICATOR_CATALOG (Big Trades, CVD, Absorption)
│   ├── storage.ts              # Indicator persistence (tsh_chart_v2_indicators)
│   ├── IndicatorMount.tsx      # Declarative per-pane indicator mount slot
│   ├── IndicatorsMenu.tsx      # Header Indicators cell, templates & catalog popover
│   ├── IndicatorSettingsModal.tsx # Live-update indicator settings modal with revert
│   ├── big-trades/             # Big Trades overlay + TsPanel sync
│   │   ├── types.ts
│   │   ├── clustering.ts
│   │   ├── bigTradesCache.ts
│   │   ├── bigTradesSync.ts
│   │   ├── useBigTradesFeed.ts
│   │   ├── bigTradesPrimitive.ts
│   │   ├── BigTradesRenderer.tsx
│   │   ├── BigTradesSettings.tsx
│   │   └── index.ts
│   ├── cvd/                    # CVD sub-pane (Candle/Line/Delta/Line+Delta)
│   │   ├── types.ts
│   │   ├── cvdMath.ts
│   │   ├── useCvdFeed.ts
│   │   ├── cvdLabelPrimitive.ts
│   │   ├── CvdRenderer.tsx
│   │   ├── CvdSettings.tsx
│   │   └── index.ts
│   └── absorption/             # Absorption Detector (shared 1m store + pin-extend)
│       ├── types.ts
│       ├── absorptionMath.ts
│       ├── useAbsorptionFeed.ts
│       ├── absorptionPrimitive.ts
│       ├── AbsorptionRenderer.tsx
│       ├── AbsorptionSettings.tsx
│       └── index.ts
├── panels/
│   ├── DockableWorkspace.tsx   # Resizable left/right/bottom dock container
│   ├── dom/
│   │   ├── orderbook.ts        # L2 snapshot/diff merge, sequence checks & tick grouping
│   │   ├── useOrderBook.ts     # Orderbook sync hook with pre-snapshot queue & throttling
│   │   └── DomPanel.tsx        # L2 DOM UI, Wall Highlight & mirrored bottom layout
│   └── ts/
│       ├── useTimeAndSales.ts  # AggTrade buffer, dedupe, Big Trades sync & throttled hook
│       └── TsPanel.tsx         # Time & Sales UI (All / Big only, side & bottom docks)
├── timeline/
│   ├── sessions.ts             # DST-aware IANA session calculation & block partitioning
│   ├── timeCoord.ts            # Candle interval detection & X-coordinate interpolation
│   ├── sessionLinesPrimitive.ts# Optional vertical session separator ISeriesPrimitive
│   ├── news.ts                 # News fetch store, 30m cache, filtering & marker clustering
│   ├── hmr.ts                  # HMR window builder/merger & countdown helper
│   ├── HmrBadge.tsx            # Topbar HMR countdown cell
│   ├── HmrSettingsSection.tsx  # HMR controls inside the Timeline settings tab
│   ├── TimelineTooltip.tsx     # Hover tooltip for sessions & multi-event news markers
│   └── TimelineStrip.tsx       # 18px DPR-aware canvas strip renderer
└── components/
    ├── LayoutPicker.tsx        # Snap Layout wireframe icon button & grid popover
    ├── SymbolSearchModal.tsx   # Binance Futures pair search modal (/ & Ctrl+K)
    ├── SettingsModal.tsx       # 5-tab chart & UI settings modal
    ├── TimelineSettingsTab.tsx # Timeline tab (Sessions, News & HMR controls)
    ├── ColorPicker.tsx         # Swatch & hex color picker
    └── SnapShotPopover.tsx     # Snapshot popover (Chart Only / Full Workspace)
```

## Getting Started

```
npm install
npm run dev
```

During local development, `/api/news` requests are proxied via `vite.config.ts`. For production deployments, point `/api/news` to your serverless proxy or configure a custom endpoint in the `Proxy URL` field under **Settings -> Timeline**.

### Scripts

```
npm run build    # Type-check with TypeScript and build for production
npm run lint     # Run ESLint
npm run preview  # Preview the production build locally
```

## Architecture & Development Context

See [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md) for architecture rules, strict indicator isolation guidelines, active contracts, technical notes, and the full development roadmap.
