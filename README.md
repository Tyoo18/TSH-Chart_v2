# TSH-Chart v2

Real-time candlestick and orderflow charting terminal for **Binance USDT-M Perpetual Futures**, built with a modular architecture, dark industrial theming (`Obsidian Dark` & `Paper Light`), multi-pane layouts, dockable `L2 DOM` & `T&S` panels, and a bottom timeline strip for `Sessions`, `Economic News`, and `HMR`.

## Features

- **Real-Time Chart & Data Sync:** Live Binance Futures WebSocket candlestick streaming with auto-reconnect, watchdog recovery, server clock sync, automatic gap-fill on tab focus, dynamic `tickSize`/`precision` from `exchangeInfo`, and lazy-loaded history on scroll.
- **Navigation, Price Lines & HUD:** Free 2D panning, double-click axis reset, `Jump to Present` button, crosshair OHLCV readout, candle-close countdown badge, and `Bid`/`Ask` lines & labels (`Full width` or `Current candle to right`).
- **Multi-Chart Split View:** Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) with resizable split dividers, pane `SWAP`, and pane `MAX`.
- **Live L2 DOM & Wall Highlight:** Full L2 orderbook (`REST /depth` snapshot + WS `@depth` diff sync with sequence validation and auto re-sync), tick grouping, mirrored horizontal layout with a vertical spread bar when docked to the bottom, and notional `USDT` `Wall Highlight`.
- **Live Time & Sales (T&S):** `@aggTrade` stream with `useRef` buffering, trade ID deduplication, throttled rendering, buy/sell ratio & net delta summary, adaptive side/bottom layouts (with milliseconds in bottom dock), and a disabled `Big only` toggle reserved for future Big Trades indicator sync.
- **Timeline Strip (Sessions, News & HMR):** `18px` DPR-aware canvas strip below the time axis displaying DST-aware sessions (`ASIA`, `LDN`, `NY`, and overlaps), **Economic News** markers (`High Impact` + `USD` default via `/api/news` proxy and `localStorage` caching), and default-on **HMR** windows with a compact topbar countdown badge.
- **Workspace Chrome, Settings & Snapshot:** Slim `h-9` hairline topbar, pair search modal (`/` & `Ctrl+K`), grouped timeframe dropdown with favorites, right-click context menu, fullscreen toggle, 5-tab Settings modal (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`, `Timeline`), and DOM-accurate PNG snapshot popover (`Chart Only` for `1x1` and `Full Workspace`, with `Save .png` & `Copy`).
- **Local Persistence:** Automatically saves layout, active panes, split ratios, dock positions, favorites, theme, and timeline settings in `localStorage`.

## Tech Stack

- **Framework:** React 19 + TypeScript 6
- **Build Tool:** Vite 8
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Charting Engine:** TradingView Lightweight Charts v5
- **Market Data:** Binance Futures REST API & WebSocket Streams

## Project Structure

```text
public/
├── favicon.svg                 # Application favicon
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
│   └── binance.ts              # Binance Futures REST & WebSocket adapters
├── chart/
│   ├── ChartCanvas.tsx         # Lightweight Charts v5 wrapper, price badges, pan/zoom & HUD
│   ├── MultiChartGrid.tsx      # Resizable multi-pane chart grid with swap/max controls
│   └── ChartContextMenu.tsx    # Right-click canvas context menu
├── panels/
│   ├── DockableWorkspace.tsx   # Resizable left/right/bottom dock container
│   ├── dom/
│   │   ├── orderbook.ts        # L2 snapshot/diff merge, sequence checks & tick grouping
│   │   ├── useOrderBook.ts     # Orderbook sync hook with pre-snapshot queue & throttling
│   │   └── DomPanel.tsx        # L2 DOM UI, Wall Highlight & mirrored bottom layout
│   └── ts/
│       ├── useTimeAndSales.ts  # AggTrade buffer, dedupe & throttled state hook
│       └── TsPanel.tsx         # Time & Sales UI (side & bottom dock layouts)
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

```bash
npm install
npm run dev
```

During local development, `/api/news` requests are proxied via `vite.config.ts`. For production deployments, point `/api/news` to your serverless proxy or configure a custom endpoint in the `Proxy URL` field under **Settings → Timeline**.

### Scripts

```bash
npm run build    # Type-check with TypeScript and build for production
npm run lint     # Run ESLint
npm run preview  # Preview the production build locally
```

## Architecture & Development Context

See [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md) for architecture rules, strict indicator isolation guidelines, active contracts, technical notes, and the full development roadmap.
