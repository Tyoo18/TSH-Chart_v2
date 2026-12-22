# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini

**Fase 1 sampai Fase 2D.2 (`2D.2a`–`2D.2d`) & Fase 2E selesai — `ChartContext`, menu `Indicators`, `Big Trades`, `CVD`, `Absorption Detector` (shared 1m bucket store + incremental live + `Advanced` + merge zona `Holding`), dan snapshot indikator/sub-pane sudah terverifikasi; tahap berikutnya `Footprint` (Fase 3).**

Fondasi terminal charting dan context layer untuk **Binance USDT-M Perpetual Futures** sudah berjalan penuh di sisi client:

- **Chart & Navigasi:** Candlestick real-time multi-pane (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), Snap Layout picker, drag-resize divider, `SWAP`/`MAX` pane, free 2D pan, axis double-click reset, `Jump to Present`, badge harga + countdown penutupan candle, garis & label `Bid`/`Ask`, readout OHLCV crosshair, `tickSize`/`precision` dinamis, auto gap-fill, dan lazy-load histori.

- **UI Chrome & Konfigurasi:** Topbar v1 hairline (`h-9`), modal search pair (`/` & `Ctrl+K`), grouped timeframe dropdown (`MINUTES`/`HOURS`/`DAYS`) dengan pin favorit, right-click context menu, fullscreen, popover Snapshot (`Chart Only` & `Full Workspace` berbasis DOM-to-Canvas walker), serta modal Settings 5 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`, `Timeline`) dengan preset `Obsidian Dark` dan `Paper Light`.

- **Panel Dockable Live:** Slot panel `left`/`right`/`bottom` dengan drag-resize dan `SWAP` urutan yang sudah terhubung ke **L2 DOM** (`REST /depth` + WS `@depth`, tick grouping, Wall Highlight `USDT`, layout mirrored di dock bawah) dan **Time & Sales (T&S)** (`@aggTrade`, ring buffer/throttle, toggle `All` / `Big only` aktif dan tersinkron ke indikator Big Trades).

- **Timeline Strip (Sessions, News & HMR):** Strip canvas `18px` di bawah sumbu waktu untuk sesi DST-aware (`ASIA`, `LDN`, `NY`, overlap `#d97706`), garis vertikal sesi opsional, marker **Economic News** (`High Impact` + `USD` default via `/api/news` proxy & cache `localStorage`), serta window **HMR** default `On` (arsiran `#d97706` + `<HmrBadge />` countdown di topbar).

- **Persistensi:** Workspace utama tersimpan di `tsh_chart_v2_workspace`, konfigurasi timeline di `tsh_chart_v2_timeline`, cache news di `tsh_chart_v2_news_cache`, pengaturan indikator di `tsh_chart_v2_indicators`, cache histori notable Big Trades di IndexedDB `tsh_chart_v2_big_trades` (retensi 30 hari), shared bucket 1m di IndexedDB `tsh_chart_v2_orderflow_buckets` (retensi rolling 7 hari), dan pengaturan panel DOM di `tsh-chart:dom-settings:v1`.

### Struktur File Aktif

```
public/                         # Aset ikon & PWA
├── favicon.svg                 # Favicon aplikasi
├── icon-192.png                # Ikon PWA 192x192
├── icon-512.png                # Ikon PWA 512x512
├── icon-maskable-512.png       # Ikon maskable PWA 512x512
├── icons.svg                   # Aset ikon SVG
├── manifest.webmanifest        # Web app manifest PWA
└── sw.js                       # Service worker PWA

src/
├── main.tsx                    # Entry point React
├── index.css                   # Token --tsh-*, palet Obsidian Dark / Paper Light & reset 100dvh
├── App.css                     # Style tambahan level aplikasi
├── App.tsx                     # Topbar v1 hairline, HmrBadge, layout/snapshot/settings & koordinasi state (1149 baris)
├── api/
│   └── news.ts                 # Handler proxy kalender ekonomi (nfs.faireconomy.media)
├── core/                       # Tipe global, tema, persistensi & canvas snapshot
│   ├── types.ts                # Kontrak tipe inti: Chart, Workspace, OrderBook, AggTrade, Timeline/News/HMR
│   ├── theme.ts                # Preset OBSIDIAN_DARK_THEME, PAPER_LIGHT_THEME, sanitasi tema & applyThemeCssVars()
│   ├── storage.ts              # Persistensi workspace & timeline settings ke localStorage + subscribe reaktif
│   └── snapshot.ts             # Komposisi offscreen canvas DOM-accurate untuk Chart Only & Full Workspace (1253 baris)
├── data/                       # Feed & adapter data market (siap multi-exchange)
│   ├── binance.ts              # REST & WS Binance Futures: klines, markets, spec, bookTicker, depth, aggTrades (+ code error), WS guard/watchdog (895 baris)
│   ├── orderflowBucketTypes.ts # Kontrak tipe bucket 1m TypedArray, coverage & helper pack/unpack
│   ├── orderflowBucketStore.ts # IndexedDB tsh_chart_v2_orderflow_buckets (retensi rolling 7 hari, lazy-read & pruning)
│   ├── orderflowFeedTypes.ts   # Kontrak tipe shared @aggTrade coordinator & minute entry immutable
│   └── orderflowFeedCoordinator.ts # Singleton ref-counted coordinator (1 WS + 1 REST queue, pacing, backoff 429/418, flush rollback, clamp -4166) (1234 baris)
├── chart/                      # Engine chart utama, grid & context menu
│   ├── ChartCanvas.tsx         # Wrapper Lightweight Charts v5, badge harga/countdown, bid/ask, timeline & menu (1085 baris)
│   ├── MultiChartGrid.tsx      # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
│   ├── ChartContext.tsx        # Kontrak ChartContext (chart, candleSeries, paneId, symbol, timeframe, theme) & attachChartPrimitive()
│   └── ChartContextMenu.tsx    # Menu klik kanan kanvas chart (Reset View, Auto-Scale, Copy Price, Snapshot, Settings)
├── indicators/                 # Registry, persistensi & UI modular indikator (terisolasi dari ChartCanvas)
│   ├── types.ts                # Kontrak tipe indikator, instance, override & preset
│   ├── registry.ts             # ALL_INDICATOR_CATALOG (registrasi Big Trades, CVD, Absorption, Footprint & Volume Profile)
│   ├── storage.ts              # Persistensi tsh_chart_v2_indicators (byPane, symbolOverrides, lastParamsBySymbol, presets)
│   ├── IndicatorMount.tsx      # Slot mount deklaratif indikator per pane
│   ├── IndicatorsMenu.tsx      # Cell hairline Indicators + popover Templates, Chart Area & picker katalog
│   ├── IndicatorSettingsModal.tsx # Shell modal settings indikator (live update + snapshot revert)
│   └── big-trades/             # Indikator 1: Big Trades (overlay @aggTrade + sinkronisasi TsPanel)
│       ├── types.ts            # Konfigurasi & tipe cluster/backfill Big Trades
│       ├── clustering.ts       # Clustering trade & filter Qty/USDT + max threshold
│       ├── bigTradesCache.ts   # Cache hybrid notable per symbol (getNotableMinUsd) + auto-pruning, raw RAM, coverage & IndexedDB 30 hari
│       ├── bigTradesSync.ts    # Bridge threshold/unit Big Trades ke TsPanel
│       ├── useBigTradesFeed.ts # Windowed backfill 20 menit, flush live IDB 10s, pacing 220ms, backoff 15s/60s & Retry
│       ├── bigTradesPrimitive.ts # ISeriesPrimitive overlay & findBubbleAt()
│       ├── BigTradesRenderer.tsx # Komponen mount & tooltip hover crosshair
│       ├── BigTradesSettings.tsx # UI setting per symbol (Display range, unit mode, max filter)
│       └── index.ts            # Definisi & registrasi modul Big Trades
│   └── cvd/                    # Indikator 2: CVD (sub-pane hybrid Candle/Line/Delta/Line+Delta)
│       ├── types.ts            # Konfigurasi & tipe series CVD
│       ├── cvdMath.ts          # Kalkulasi CVD, fold sub-timeframe & reset window
│       ├── useCvdFeed.ts       # Feed klines takerBuyVolume + wick live @aggTrade & useCvdFeedMeta
│       ├── cvdLabelPrimitive.ts # ISeriesPrimitive label hover CVD
│       ├── CvdRenderer.tsx     # Mount sub-pane Lightweight Charts v5 (anti-flicker)
│       ├── CvdSettings.tsx     # UI setting mode, reset, unit, palette & tinggi sub-pane
│       └── index.ts            # Definisi & registrasi modul CVD
│   └── absorption/             # Indikator 3: Absorption Detector (tick step mandiri & fold bucket 1m)
│       ├── types.ts            # Konfigurasi, override Advanced (null-safe), resolveEffectiveThresholds() & sinyal Holding/Broken
│       ├── absorptionMath.ts   # Engine incremental AbsorptionSignalEngine + mergeHoldingSignals() (strongest-first greedy clustering)
│       ├── useAbsorptionFeed.ts # Koneksi acquireOrderflowFeed() + klines (341 baris), ensureRange per (symbol, timeframe)
│       ├── absorptionPrimitive.ts # ISeriesPrimitive zona until_broken/fixed, z-order broken->holding, redam tabrakan, badge touch Nx & pin-extend marker
│       ├── AbsorptionRenderer.tsx # Mount overlay, visibleTimeRangeChange -> ensureRange, ticker backoff 1s, pin marker per sesi & tooltip (touch Nx + rentang merge)
│       ├── AbsorptionSettings.tsx # UI setting 2 tab (Data + accordion Advanced & Plot)
│       └── index.ts            # Definisi & registrasi modul Absorption Detector
│   └── footprint/              # Indikator 4: Footprint (Candle/Table) di atas shared 1m bucket store
│       ├── types.ts            # Kontrak FootprintParams, StackedImbalanceZone, FootprintLevel/Bar, LOD per mode & formatter
│       ├── footprintMath.ts    # resolveAutoTickStep(), buildStackedImbalanceZones() & FootprintEngine incremental (POC, imbalance, absorption mandiri)
│       ├── footprintSync.ts    # Store useSyncExternalStore sinkronisasi panel tabel dock bawah (3D)
│       ├── useFootprintFeed.ts # Wrapper acquireOrderflowFeed() + klines + mergeCandleIntoList() + rollover tail-resync + countCoveredBars() (zero WS/REST @aggTrade tambahan)
│       ├── footprintPrimitive.ts # resolveFootprintColors(), thin-candle layout per mode (tanpa morph), drawStackedZones() & findCellAt()
│       ├── footprintSummaryPrimitive.ts # Footer VOL/D/D% (+ MAX/MIN delta), sticky gutter 32px & collapse heat-bar 18px
│       ├── FootprintRenderer.tsx # Integrasi FootprintEngine, toggle showCandleOverlay/showTooltip (fallback param.time + coordinateToPrice), status FP paused/zoom in (556 baris)
│       ├── FootprintSettings.tsx # UI modal 2 tab (Data/Plot), Auto/Manual tick, Imbalance, Stacked zones, accordion Absorption & NumberField
│       └── index.ts            # Ekspor footprintCatalogItem & registrasi modul Footprint
│   └── volume-profile/         # Indikator 5: Auto Volume Profile (mirror Vol+Delta di atas shared 1m bucket store)
│       ├── types.ts            # Kontrak tipe, default & sanitizer VolumeProfileParams (Daily UTC/NY/Asia & Session Asia/LDN/NY)
│       ├── vpMath.ts           # buildVpPeriods() DST-aware, resolveVpRowStep(), Value Area 2-bar, kline_est, buildVpExtendedLevels() & VolumeProfileEngine incremental
│       ├── useVolumeProfileFeed.ts # acquireOrderflowFeed() per [sym] + klines rollover resync + paginated Tier 2 fallback fetchKlines
│       ├── vpPrimitive.ts      # VolumeProfilePrimitive (zOrder bottom, mirror vol_delta, right_edge anti-clipping, VA/POC/extended, findRowAt)
│       ├── VolumeProfileRenderer.tsx # Sinkron VolumeProfileEngine + useVolumeProfileFeedMeta(), tooltip crosshair --tsh-* & status kiri bawah pane
│       ├── VolumeProfileSettings.tsx # Modal settings 2 tab (Data/Plot), kontrol kondisional Daily/Session & mode, status bar adaptif, color override native
│       └── index.ts            # Ekspor volumeProfileCatalogItem (id "volume_profile", category "orderflow", symbolScopedKeys)
├── panels/                     # Container dock & panel live samping/bawah
│   ├── DockableWorkspace.tsx   # Slot panel dockable DOM/T&S/FP (left, right, bottom), activePaneId, resize divider & swap urutan
│   ├── dom/
│   │   ├── orderbook.ts        # Merge snapshot + diff WS (pu/u/U), tick grouping, notional USDT & spread
│   │   ├── useOrderBook.ts     # Queue event pre-snapshot, auto re-sync & throttle flush UI 150ms
│   │   └── DomPanel.tsx        # UI panel L2 DOM + Wall Highlight & layout mirrored dock bawah (568 baris)
│   ├── ts/
│   │   ├── useTimeAndSales.ts  # Buffer useRef, dedupe REST + WS trade ID, sinkron histori bigTradesCache (Big only) & throttle 120ms
│   │   └── TsPanel.tsx         # UI panel T&S (toggle All / Big only + divider hari & histori cache, adaptif dock L/R/B)
│   └── footprint/
│       └── FootprintTablePanel.tsx # Panel dock FP TABLE (Matrix 8/12/20 bar & Bar auto L/R 3 tier responsif >=180px via ResizeObserver, Lvl D, pin header, Sync/BxA/Delta, observer --tsh-*)
├── timeline/                   # Timeline strip (Sessions, Economic News & HMR)
│   ├── sessions.ts             # Kalkulasi sesi DST-aware IANA, getTzParts(), zonedLocalToUtcSec() & partisi blok
│   ├── timeCoord.ts            # Deteksi interval candle & interpolasi/ekstrapolasi koordinat X
│   ├── sessionLinesPrimitive.ts# ISeriesPrimitive garis vertikal pemisah sesi (default Off)
│   ├── news.ts                 # Singleton fetch store, cache 30 menit, normalisasi ISO DST-aware & clustering
│   ├── hmr.ts                  # Kalkulasi/merge window HMR (news + NY jadwal) & getHmrCountdownState()
│   ├── HmrBadge.tsx            # Badge countdown HMR ringkas di topbar sebelah dot LIVE
│   ├── HmrSettingsSection.tsx  # Seksi pengaturan HMR (dipakai di tab Timeline Settings)
│   ├── TimelineTooltip.tsx     # Tooltip hover untuk sesi & multi-event news (A/F/P + footer HMR)
│   └── TimelineStrip.tsx       # Canvas strip 18px DPR-aware (sessions, news marker, arsiran HMR) (707 baris)
└── components/                 # UI chrome, modal & popover
    ├── LayoutPicker.tsx        # Snap Layout wireframe icon button & grid popover
    ├── SymbolSearchModal.tsx   # Modal pencarian pair Binance Futures (/ & Ctrl+K) & favorit
    ├── SettingsModal.tsx       # Modal Chart Settings 5 tab (Symbol, Scales, Canvas, UI Theme, Timeline) (688 baris)
    ├── TimelineSettingsTab.tsx # Tab ke-5 Timeline di SettingsModal (Sessions, News & HMR)
    ├── ColorPicker.tsx         # Swatch & hex color picker untuk pengaturan warna & token UI
    └── SnapShotPopover.tsx     # Popover Snapshot (Chart Only vs Full Workspace, Save .png & Copy)






















```

### Kontrak Tipe, Fungsi & Komponen Aktif

- **`src/core/types.ts`**
  - Chart & Workspace: `PairSymbol`, `Timeframe`, `ALL_TIMEFRAMES`, `TIMEFRAME_SECONDS`, `ConnectionStatus`, `CandleBar`, `BookTicker`, `SymbolSpec`, `BinanceMarketItem`, `LayoutPreset`, `DockPosition`, `DockPanelId`, `ChartPaneConfig`, `PanelDockConfig`, `PriceLineLength`, `LineStyleType`, `ThemeMode`, `ChartThemeSettings`, `WorkspaceState`

  - Orderflow Panels: `OrderBookLevelTuple`, `OrderBookSnapshot`, `DepthDiffEvent`, `AggTrade`

  - Timeline, News & HMR: `SessionId`, `TimelineMaxTimeframe`, `NewsImpact`, `NewsImpactFilter`, `NewsCurrency`, `ALL_NEWS_CURRENCIES`, `EconomicNewsEvent`, `TimelineSettings`

- **`src/core/storage.ts`**
  - `DEFAULT_PANES`, `DEFAULT_WORKSPACE`, `loadWorkspace()`, `saveWorkspace()`

  - `DEFAULT_TIMELINE_SETTINGS`, `sanitizeTimelineSettings()`, `loadTimelineSettings()`, `saveTimelineSettings()`, `subscribeTimelineSettings()`

- **`src/core/theme.ts`**
  - `OBSIDIAN_DARK_THEME`, `PAPER_LIGHT_THEME`, sanitasi konfigurasi tema, dan `applyThemeCssVars()` untuk sinkronisasi token `--tsh-*`.

- **`src/data/binance.ts`**
  - `getServerNowMs()`, `getSymbolSpec()`, `fetchBinanceMarkets()`, `normalizeBars()`, `fetchKlines()`, `fetchBookTicker()`, `subscribeBookTickerStream()`, `fetchOrderBookSnapshot()`, `subscribeDepthStream()`, `fetchRecentAggTrades()`, `AggTradesPageOptions`, `fetchAggTradesPage()`, `subscribeAggTradeStream()`, `subscribeKlineStream()`.

- **`src/data/orderflowBucketStore.ts`**
  - `loadOrderflowMinuteRange()`, `putOrderflowMinutes()`, `loadOrderflowCoverage()`, `saveOrderflowCoverage()`, `pruneExpiredOrderflowBuckets()`, `getOrderflowStorageStats()`, `clearOrderflowSymbol()`.

- **`src/data/orderflowFeedCoordinator.ts`**
  - `acquireOrderflowFeed()` (singleton ref-counted coordinator per `symbol`).

- **`src/chart/ChartContext.tsx`**
  - `ChartContextValue`, `ChartContext`, `useChartContext()`, `attachChartPrimitive()`.

- **`src/indicators/registry.ts`**
  - `ALL_INDICATOR_CATALOG`, `getIndicatorDefinition()`.

- **`src/indicators/absorption/useAbsorptionFeed.ts`**
  - `updateAbsorptionMeta()`, `useAbsorptionFeedMeta()`, `requestScanOlderAbsorption()`, `requestStopAbsorptionScan()`, `useAbsorptionFeed()`.

- **`src/core/snapshot.ts` & `src/components/SnapShotPopover.tsx`**
  - `captureChartOnly()`, `captureFullWorkspace()`, `downloadPngBlob()`, `copyPngBlobToClipboard()`, serta DOM-to-Canvas walker untuk seluruh `[data-dock-panel]`.

### Catatan Teknis & Tindak Lanjut Kecil

- **Proxy `/api/news` Produksi:** Di lokal sudah diproxy via `vite.config.ts`. Handler serverless saat ini berada di `src/api/news.ts`; sesuaikan penempatannya ke `api/news.ts` root (Vercel) atau Cloudflare Worker sesuai target hosting produksi.

- **File >500 Baris (Kandidat Refactor Bertahap, commit `1803031` — 16 file):**
  - `src/core/snapshot.ts` (1253 baris)

  - `src/data/orderflowFeedCoordinator.ts` (1209 baris)

  - `src/App.tsx` (1149 baris)

  - `src/chart/ChartCanvas.tsx` (1085 baris)

  - `src/data/binance.ts` (833 baris)

  - `src/indicators/cvd/useCvdFeed.ts` (780 baris)

  - `src/timeline/TimelineStrip.tsx` (707 baris)

  - `src/components/SettingsModal.tsx` (688 baris)

  - `src/indicators/absorption/AbsorptionSettings.tsx` (674 baris)

  - `src/indicators/absorption/absorptionMath.ts` (658 baris)

  - `src/indicators/IndicatorsMenu.tsx` (632 baris)

  - `src/indicators/big-trades/BigTradesSettings.tsx` (623 baris)

  - `src/panels/dom/DomPanel.tsx` (568 baris)

  - `src/indicators/big-trades/useBigTradesFeed.ts` (567 baris)

  - `src/indicators/big-trades/bigTradesCache.ts` (543 baris)

  - `src/indicators/cvd/CvdRenderer.tsx` (505 baris)

  - `src/indicators/footprint/FootprintRenderer.tsx` (556 baris)

## 2. Prinsip Arsitektur Wajib

1. **Strict Indicator Isolation (1 Indikator = 1 Modul Mandiri)**
   - Dilarang menggabungkan banyak indikator ke dalam satu `ISeriesPrimitive` raksasa.

   - Setiap indikator wajib berada di foldernya sendiri (`src/indicators/<nama-indikator>/`) dan mengelola state, kalkulasi, serta primitive/pane secara independen.

   - Menghapus atau menonaktifkan satu indikator tidak boleh memengaruhi logika maupun koordinat render indikator lain.

2. **ChartCanvas Tetap Buta terhadap Indikator**
   - `ChartCanvas.tsx` tidak boleh mengimpor atau menyimpan logika indikator tertentu.

   - Ekstensi indikator dilakukan dengan mengekspos instance `chart` dan `candleSeries` melalui React Context (`ChartContext`), sehingga tiap modul indikator dapat memanggil `attachPrimitive` dan `detachPrimitive` secara deklaratif.

3. **Pemisahan Layer Data & Multi-Feed Ready**
   - **Primary Feed:** Satu sumber data utama per chart aktif yang menyuplai candlestick utama serta indikator berbasis level harga (Volume Profile, Footprint, L2 DOM) agar presisi harga tetap 100% sinkron.

   - **Auxiliary Feeds:** Stream eksternal terpisah (misalnya Spot exchange atau multi-exchange liquidation/OI) hanya dikonsumsi oleh indikator spesifik yang membutuhkannya melalui adapter data yang sudah dinormalisasi.

## 3. Aturan Desain, Kode & Kolaborasi

### Standar UI & Visual

- **Tema Dark Industrial (`OBSIDIAN_DARK_THEME` & `PAPER_LIGHT_THEME`):** Token `--tsh-*` (`#09090b` canvas, `#0c0c0e` surface untuk Obsidian Dark; beserta preset Paper Light via `applyThemeCssVars()`), `--tsh-accent` monokrom (`#f4f4f5` di dark) untuk UI chrome terpisah dari `--tsh-highlight` (`#d97706` di dark / `#b45309` di light) untuk highlight data market, candle monokrom `#e4e4e7`/`#52525b`, grid default nonaktif, border tajam, dan kontras yang jelas.

- **v1 Hairline Header & Borderless Chrome:** Styling topbar mengacu 1:1 pada TSH-Chart v1 (`h-9` / `36px`, edge-to-edge hairline `border-r` / `border-l` cells tanpa border kotak 4 sisi antar-tombol, `bg-(--tsh-subtle)` active state, serta pola warna/tipografi/spacing yang identik sebagai acuan komponen UI berikutnya).

- **Dilarang:** Efek neon glow, box-shadow/text-shadow dekoratif, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.

- **Layout:** Gunakan `100dvh` agar stabil di desktop maupun mobile tanpa scroll bocor.

### Standar Kode & Pengiriman Kode

- **Aturan Pengiriman Kode & Context Window:**
  - Kirim kode lengkap (`full file`) hanya untuk **file baru** dan **file lama yang ukurannya di bawah 500 baris**.

  - Jika file lama sudah **lebih dari 500 baris**, cukup kirim **potongan blok yang perlu diedit** beserta posisi penempatannya.

  - Jika file lama yang hendak diedit sudah **berada di luar context window**, **tanyakan terlebih dahulu file atau potongan blok mana yang dibutuhkan** sebelum menulis kode (dilarang menebak isi file).

- **Tailwind CSS v4 Canonical Syntax:** Wajib menggunakan shorthand kurung biasa untuk referensi CSS variable (contoh: `bg-(--tsh-canvas)`, `text-(--tsh-text-primary)`, `border-(--tsh-border)`). Dilarang menggunakan sintaks lama `bg-[var(--tsh-...)]` agar bebas warning `suggestCanonicalClasses`.

- **Ukuran Modul:** Jika satu file mulai melewati 500 baris, pecah berdasarkan tanggung jawab (data/logic, renderer, dan UI/settings) agar tetap modular (<300 baris per modul bila memungkinkan).

- **Kebersihan Kode:** Tulis kode yang ringkas dan mudah dibaca tanpa abstraksi atau dependensi yang tidak perlu, serta tanpa sisa `console.log` debug.

- **Tanpa Emoji:** Dilarang menggunakan emoji di dalam kode, komentar, teks UI, log, maupun pesan commit.

- **Conventional Commits:** Gunakan format ringkas (`feat:`, `fix:`, `refactor:`, `docs:`, dll.) tanpa emoji.

### Alur Update Dokumen Ini

Setiap selesai mengerjakan fitur, refactor, atau perbaikan bug, perbarui bagian **Status Terkini** dan tambahkan entri baru di **Log Progres** dengan format ringkas: `File Berubah`, `Ditambah/Diubah`, `Keputusan Teknis`, dan `Belum Selesai`.

## 4. Roadmap Bertahap

- Fase 1 — 1.7 — Fondasi Terminal, Dockable Panels & Timeline Strip

  $$
  Selesai
  $$

  : Chart multi-pane Lightweight Charts v5, topbar hairline `h-9`, L2 DOM, Time & Sales, Timeline Strip (`ASIA`/`LDN`/`NY`, News, HMR), Snapshot DOM-to-Canvas, Settings 5 tab (`Obsidian Dark` & `Paper Light`).

- Fase 2A — `ChartContext`, Registry & Menu `Indicators`

  $$
  Selesai
  $$

  : `ChartContext` + `attachChartPrimitive()`, store `tsh_chart_v2_indicators`, popover menu `Indicators`, dan shell modal settings live-update dengan revert.

- Fase 2B (2B–2B.4) — `Big Trades`

  $$
  Selesai
  $$

  : Overlay `@aggTrade` dengan clustering, cache hybrid IndexedDB `tsh_chart_v2_big_trades` (retensi 30 hari, cap 50K RAM, auto-pruning), backfill 20 menit, dan sinkronisasi toggle `Big only` di `TsPanel`.

- Fase 2C — `CVD` Sub-Pane

  $$
  Selesai
  $$

  : Sub-pane hybrid (`Candle`/`Line`/`Delta`/`Line+Delta`), anti-flicker series swap, wick histori sub-timeframe + wick live `@aggTrade`, reset `Daily`/`Session`/`None`, dan polaritas tema otomatis.

- Fase 2D & 2D.1 — `Absorption Detector`

  $$
  Selesai
  $$

  : Tick step mandiri berbasis `getSymbolSpec()`, deteksi Effort-vs-Result wajib di ujung wick (`atWickEdge && rejected`), serta pemisahan hitbox batang zona dari marker segitiga luar wick.

- Fase 2D.2 (2D.2a–2D.2d) — Shared 1m Bucket Store & Optimasi `Absorption`

  $$
  Selesai
  $$

  :
  - `2D.2a`: IndexedDB `tsh_chart_v2_orderflow_buckets` (`Float64Array` stride 4, retensi rolling 7 hari, gap tracking coverage).

  - `2D.2b`: Singleton ref-counted coordinator (`acquireOrderflowFeed()`): 1 WS `@aggTrade` + 1 queue REST backfill, adaptive pacing, backoff `429`/`418`, flush berkala `8s`.

  - `2D.2c`: `AbsorptionSignalEngine` incremental (bekukan candle closed), `useAbsorptionFeed.ts` (\~245 baris), dan `ensureRange` via `visibleTimeRangeChange` (debounce `200ms`).

  - `2D.2d`: Accordion `Advanced` (`customMinDeltaRatioPct`, `customMaxPenetrationTicks` null-safe), `mergeHoldingSignals()` (strongest-first greedy clustering), redam tabrakan piksel saat zoom out, dan badge touch `Nx`.

- Fase 2E — Verifikasi Snapshot Indikator & Sub-Pane

  $$
  Selesai
  $$

  : Render badge `Indicators`, garis pemisah pane & border CSS dari `<table>` LWC v5, jangkar watermark `captureChartOnly()`, serta `priceLineVisible: false` pada `CVD`.

- Polish `Absorption` — Marker Pin-Extend (session-only)

  $$
  Selesai
  $$

  : Pisah `zoneBoxes`/`markerBoxes`, `findMarkerAt()`, toggle pin via klik marker (`10x6px`, hitbox `18x18px`, hollow vs solid), perpanjang zona pin ke tepi kanan viewport, dan kursor `pointer` saat hover marker.

- Fase 3 — Tick & Orderflow Indicators

  $$
  Sedang Berjalan
  $$

  : Bangun `Footprint (Candle/Table)` di `src/indicators/footprint/` di atas shared 1m bucket store tanpa request REST/WS `@aggTrade` tambahan, lalu `Volume Profile`.
  - `3A` Core & Data

    $$
    Selesai
    $$

    : `types.ts`, `footprintMath.ts` (`resolveAutoTickStep()` median 120 bar closed, `FootprintEngine` incremental, POC, diagonal imbalance, `minDelta`/`maxDelta` 1m, absorption mandiri), `footprintSync.ts` (`useSyncExternalStore`), dan `useFootprintFeed.ts` (`acquireOrderflowFeed()` + `ensureRange` + `countCoveredBars()`).

  - `3B` Renderer & Primitives

    $$
    Selesai
    $$

    : `footprintPrimitive.ts` (`resolveFootprintColors()`, `bid_ask`/`profile`/`delta`, Auto-LOD, `findCellAt()`), `footprintSummaryPrimitive.ts` (footer `VOL`/`D`/`D%`, sticky gutter `32px`, collapse heat-bar `18px`), dan `FootprintRenderer.tsx` (`FootprintEngine`, `ensureRange` debounce `200ms`, `footprintSync`, status `FP loading` `top + 44px`, tooltip sel & bar).

  - `3C` Settings & Registrasi

    $$
    Selesai
    $$

    : `FootprintSettings.tsx` (2 tab `Data`/`Plot`, status bar adaptif, `Auto`/`Manual` tick, `Diagonal Imbalance`, accordion `Absorption Thresholds`, preset warna, `NumberField` draft-safe), `index.ts` (`footprintCatalogItem`), plus wiring `"footprint"` di `src/indicators/types.ts` & `src/indicators/registry.ts`.

  - `3B/3C Polish` Mode Fidelity, Thin-Candle Layout & Stacked Imbalance Zones

    $$
    Selesai
    $$

    : LOD per mode tanpa auto-morph ke `profile`, layout thin-candle (`3–4px`) + fallback bar tanpa data, `buildStackedImbalanceZones()` & `drawStackedZones()` (holding dashed + `B·Nx`/`S·Nx`, broken dimmed), hide/restore `candleSeries` via `applyOptions()`, status `FP paused` / `FP · zoom in`, dan toggle `Stacked imbalance zones` di settings.

  - `3D` Table Panel Dock Bawah, Layer Toggles & Responsive Dock L/R

    $$
    Selesai
    $$

    : `FootprintTablePanel.tsx` (`Matrix`/`Bar` 3 tier responsif `<260px` / `260-329px` / `>=330px` via `ResizeObserver` + `Lvl D`, pin header, `Sync`/`BxA`/`Delta`, heatmap/imbalance/POC/absorption, observer `--tsh-*`), `DockPanelId = "dom" | "ts" | "fp"` + tombol topbar `FP` + `activePaneId`, serta toggle `showCandleOverlay` & `showTooltip` (fallback `param.time` + `coordinateToPrice()`).

  - `Hardening WS, Cache Flush & Rollover Footprint`

    $$
    Selesai
    $$

    :
    - **File Berubah:** `src/data/binance.ts`, `src/data/orderflowFeedCoordinator.ts`, `src/indicators/footprint/useFootprintFeed.ts`.

    - **Ditambah/Diubah:** Guard `ws !== socket`, `scheduleReconnect()`, `try/catch` `JSON.parse`, dan watchdog untuk socket nyangkut non-`OPEN` (`CONNECTING`/`CLOSING`) pada `subscribeAggTradeStream` & `subscribeKlineStream`; `try/catch` + rollback `coverageDirty`/`hot.dirty` serta penundaan evict `hotMinutes` di `flushNow()`; `mergeCandleIntoList()` (cegah race `runInit` vs `onCandle`) dan rollover tail-resync otomatis (`limit=10`, grace `10s`, cooldown `20s`) di `useFootprintFeed.ts`.

    - **Keputusan Teknis:** `createHotMinute()` `idRanges` tidak diubah menjadi `[]` karena skema IDB saat ini hanya menyimpan `minTradeId`/`maxTradeId` (mengosongkannya berisiko double-count saat overlap backfill).

  - `3E` Auto Volume Profile (`src/indicators/volume-profile/`)

    $$
    Sedang Berjalan
    $$

    : Indikator VP otomatis bergaya DeepCharts (mirror pada satu garis poros di awal periode) di atas shared 1m bucket store tanpa request WS/REST `@aggTrade` tambahan.
    - **Periode & Anchor (DST-aware via `src/timeline/sessions.ts`):** `Period` (`Daily` / `Session` di v1 `3E.1`–`3E.3`, lanjut `Weekly` / `Monthly` di `3E.4`), `Day Anchor` (`UTC 00:00` default sementara / `NY 17:00` / `Asia Open`), `Session Filter` (`All` / `Asia` / `LDN` / `NY`).

    - **Tampilan & Toggle Kondisional:** `Profile Mode` (`Vol + Delta` mirror / `Volume` / `Delta` tanpa Volume & `VAH`/`VAL`/`POC`), `Histogram Side` (`Left` / `Right`), `Show Developing` (`On` / `Off`), `Developing Anchor` (`Session Start` / `Right Edge` anti-clipping), `Previous Levels` (`Off` / `Current Period` default sementara / `Until Touched`), `Developing Levels` (`On` / `Off`), serta `Value Area %` (`70`), `Row Step` (`Auto` \~40–80 baris aktif / `Manual`), `History Periods`, dan `Profile Width`.

    - **Tier Data & Strategi Storage:** Tier 1 (`Tick`, 7 hari terakhir dari `tsh_chart_v2_orderflow_buckets` via `acquireOrderflowFeed()`); Tier 2 (`Kline Fallback` > 7 hari opsional, TF ringan `5m`/`15m`, default estimasi `Volume` tanpa Delta dengan label `tick` vs `est`); retensi bucket 1m tetap rolling 7 hari.

    - `3E.1` Core & Data

      $$
      Selesai
      $$

      :
      - **File Baru:** `src/indicators/volume-profile/types.ts`, `src/indicators/volume-profile/vpMath.ts`, `src/indicators/volume-profile/useVolumeProfileFeed.ts`.

      - **Ditambah:** Kontrak tipe/default/sanitizer `VolumeProfileParams` (`Daily` UTC/NY/Asia & `Session` Asia/LDN/NY), `buildVpPeriods()` DST-aware via `src/timeline/sessions.ts`, `resolveVpRowStep()` (auto \~`targetRows` + cap `400` baris), Value Area 2-bar klasik, `kline_est` tanpa delta palsu untuk periode `> 7 hari`, `buildVpExtendedLevels()` (`current_period`/`until_touched`), `VolumeProfileEngine` incremental, serta `useVolumeProfileFeed()` (`acquireOrderflowFeed()` + klines rollover resync + paginated Tier 2 fallback `fetchKlines`).

      - **Keputusan Teknis:** Lifecycle `orderflowFeedCoordinator` dipisah per `[sym]` dari klines `[sym, timeframe]` agar pindah TF tidak memutus feed; default sementara `Day Anchor = UTC 00:00`, `Previous Levels = Current Period`, `Profile Mode = Vol + Delta`, dan `historyPeriods` menghitung jumlah periode selesai (ditambah 1 periode developing jika aktif).

    - `3E.2` Renderer & Primitive

      $$
      Selesai
      $$

      :
      - **File Baru:** `src/indicators/volume-profile/vpPrimitive.ts`, `src/indicators/volume-profile/VolumeProfileRenderer.tsx`.

      - **Ditambah:** `VolumeProfilePrimitive` (`zOrder: "bottom"`, `vol_delta` mirror pada satu garis poros, `volume`, `delta` tanpa VA/POC/VAH/VAL, `developingAnchor: right_edge` anti-clipping, VA band + garis internal + extended `current_period`/`until_touched` dengan dot touch, label sumber `tick`/`est`/`mix`, fallback `series.data()` + `logicalToCoordinate()`, `findRowAt()`), serta `VolumeProfileRenderer` (sinkron `VolumeProfileEngine` + `useVolumeProfileFeedMeta()`, tooltip crosshair token `--tsh-*`, indikator status kiri bawah pane).

      - **Keputusan Teknis:** `resolveVpColors()` membaca CSS variable `--tsh-*` langsung dan mendeteksi light/dark via luminance `--tsh-canvas` agar tetap independen dari detail internal `ChartThemeSettings`. Mode `delta` menyembunyikan VA/POC/VAH/VAL dan memberi notice `no delta (est)` pada periode `kline_est`.

    - **`3E.3` Settings & Registrasi \[Selesai\]:**
      - **File Baru:** `src/indicators/volume-profile/VolumeProfileSettings.tsx`, `src/indicators/volume-profile/index.ts`.

      - **File Berubah:** `src/indicators/types.ts`, `src/indicators/registry.ts`.

      - **Ditambah:** Modal settings 2 tab (`Data`/`Plot`) dengan status bar adaptif (`Pause`/`Resume`/`Retry`/`Scan older` + backoff countdown), kontrol kondisional `Daily`/`Session`, `Profile Mode` (`Vol+Delta`/`Volume`/`Delta`), `Developing Anchor`, `Row Step` (`Auto`/`Manual` scoped per symbol via `VOLUME_PROFILE_SYMBOL_SCOPED_KEYS`), `Kline Fallback (> 7d)`, `Previous Levels`, opacity, dan color override (kosong = ikut tema `--tsh-*`); registrasi `"volume_profile"` di `ALL_INDICATOR_CATALOG`.

      - **Keputusan Teknis:** `category` dipasang `"orderflow"` agar aman muncul di menu `Indicators` tanpa menebak isi `IndicatorsMenu.tsx`; color field memakai native `<input type="color">` + hex + `Auto` untuk menghindari asumsi prop `ColorPicker.tsx`.

    - **Sisa Tahapan:** `3E.4` (`Weekly`/`Monthly`, IndexedDB Daily Rollup Cache 30–90 hari, toggle estimasi Delta fallback kline).

  - `Fix Error 400 (-4166) Batas Backfill 2 Hari Binance /aggTrades` [Selesai]:
    - **File Berubah:** `src/data/binance.ts`, `src/data/orderflowFeedCoordinator.ts`.

    - **Ditambah/Diubah:** Ekspor field `code` numerik pada error `fetchAggTradesPage`; handler `status === 400 && code === -4166` di `runOneStep()` untuk menghentikan backfill histori secara bersih (`reachedHistoryStart = true`, clear backoff/error); clamp `effectiveStartSec` dengan margin 2 menit di bawah batas 48 jam (`AGG_TRADES_MAX_WINDOW_SEC`) pada `stepForwardGap()`.

    - **Keputusan Teknis:** Error `-4166` saat backfill histori diperlakukan sebagai batas histori REST Binance, bukan kegagalan koneksi, agar status `FP TABLE` dan `Volume Profile` tetap normal.

- Fase 4 — Multi-Exchange Adapter

  $$
  Opsional / Parkir
  $$

  : Ditunda sampai benar-benar dibutuhkan konteks lintas bursa (mis. Spot CVD atau Aggregated Liquidations dari Bybit/OKX). Selama trading masih cukup di satu Primary Feed, prioritas tetap indikator dan stabilitas internal.

## 5. Kesimpulan & Todo

### Kesimpulan

- Fondasi terminal **TSH-Chart v2** (chart multi-pane, DOM, T&S, Timeline/News/HMR, Snapshot, Settings 5 tab) serta seluruh rangkaian **Fase 2** (`ChartContext`, `Big Trades`, `CVD`, `Absorption Detector` dengan shared 1m bucket store + incremental live + `Advanced` + merge `Holding` + marker pin-extend) sudah selesai dan terverifikasi.

- Layer data bersama (`tsh_chart_v2_orderflow_buckets` + `orderflowFeedCoordinator.ts`) siap langsung dipakai indikator orderflow baru (`Footprint`, `Volume Profile`) tanpa duplikasi stream WS/REST.

### Todo / Next Fase

- **Prioritas Utama — Verifikasi `3E.1`–`3E.3` (`Auto Volume Profile`):** Build/typecheck + verifikasi visual di chart (termasuk `Obsidian Dark`/`Paper Light`, `Daily`/`Session`, `right_edge`, `until_touched`, dan `kline_est` > 7 hari), lalu lanjut `3E.4` (`Weekly`/`Monthly`, rollup cache 30–90 hari, opsi estimasi Delta fallback kline) bila dibutuhkan. Jika `FP TABLE` masih pernah stuck setelah patch hardening, cek sisa bagian `FootprintRenderer.tsx` / `footprintMath.ts` di luar potongan sebelumnya. **Keputusan operasional sementara:** jangan pasangkan `Big Trades` dan `Footprint` bersamaan di satu chart untuk menghindari bentrokan dua antrean REST/WS `@aggTrade` sebelum cold-start rate-limit hardening dikerjakan.

- **Opsional / Tindak Lanjut Kecil:**
  - Lazy-load klines lebih tua dari `PRIMARY_BAR_LIMIT` (500 bar) saat scroll jauh kiri di `useAbsorptionFeed.ts`.

  - Refactor bertahap file >500 baris (`snapshot.ts`, `ChartCanvas.tsx`, `App.tsx`, `binance.ts`, `TimelineStrip.tsx`, `SettingsModal.tsx`, `DomPanel.tsx`).

  - Integrasi opsional `useCvdFeedMeta` di `CvdSettings.tsx` dan reset `Session` DST-aware pada `CVD`.

  - Penyesuaian path proxy `/api/news` produksi sesuai target hosting (Vercel/Cloudflare Worker).

  - Rapikan header `L2 DOM` yang wrap di lebar panel sempit, cleanup duplikat `interface CandleBar` di `src/core/types.ts`, serta pecah `FootprintTablePanel.tsx`, `FootprintRenderer.tsx` (>500 baris), `footprintMath.ts`, dan `footprintPrimitive.ts`.

  - Opsional perluas `Kline Fallback` `Volume Profile` agar ikut mengisi periode `2–7 hari` yang belum punya data `tick` lokal (terblokir `-4166`).

  - **Cold-start rate-limit hardening (REST `/aggTrades`):** Koordinasikan antrean `useBigTradesFeed.ts` dan `orderflowFeedCoordinator.ts` dalam satu jalur/lock global, batasi auto-backfill default saat cache kosong, hormati `Retry-After` / auto-stop saat `418`, dan pisahkan error backfill indikator dari status `OFFLINE` topbar.
