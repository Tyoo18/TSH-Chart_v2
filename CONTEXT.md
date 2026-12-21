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
├── App.tsx                     # Topbar v1 hairline, HmrBadge, layout/snapshot/settings & koordinasi state (889 baris)
├── api/
│   └── news.ts                 # Handler proxy kalender ekonomi (nfs.faireconomy.media)
├── core/                       # Tipe global, tema, persistensi & canvas snapshot
│   ├── types.ts                # Kontrak tipe inti: Chart, Workspace, OrderBook, AggTrade, Timeline/News/HMR
│   ├── theme.ts                # Preset OBSIDIAN_DARK_THEME, PAPER_LIGHT_THEME, sanitasi tema & applyThemeCssVars()
│   ├── storage.ts              # Persistensi workspace & timeline settings ke localStorage + subscribe reaktif
│   └── snapshot.ts             # Komposisi offscreen canvas DOM-accurate untuk Chart Only & Full Workspace (1153 baris)
├── data/                       # Feed & adapter data market (siap multi-exchange)
│   ├── binance.ts              # REST & WS Binance Futures: klines, markets, spec, bookTicker, depth, aggTrades (834 baris)
│   ├── orderflowBucketTypes.ts # Kontrak tipe bucket 1m TypedArray, coverage & helper pack/unpack
│   ├── orderflowBucketStore.ts # IndexedDB tsh_chart_v2_orderflow_buckets (retensi rolling 7 hari, lazy-read & pruning)
│   ├── orderflowFeedTypes.ts   # Kontrak tipe shared @aggTrade coordinator & minute entry immutable
│   └── orderflowFeedCoordinator.ts # Singleton ref-counted coordinator (1 WS + 1 REST queue, adaptive pacing, backoff 429/418)
├── chart/                      # Engine chart utama, grid & context menu
│   ├── ChartCanvas.tsx         # Wrapper Lightweight Charts v5, badge harga/countdown, bid/ask, timeline & menu (1069 baris)
│   ├── MultiChartGrid.tsx      # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
│   ├── ChartContext.tsx        # Kontrak ChartContext (chart, candleSeries, paneId, symbol, timeframe, theme) & attachChartPrimitive()
│   └── ChartContextMenu.tsx    # Menu klik kanan kanvas chart (Reset View, Auto-Scale, Copy Price, Snapshot, Settings)
├── indicators/                 # Registry, persistensi & UI modular indikator (terisolasi dari ChartCanvas)
│   ├── types.ts                # Kontrak tipe indikator, instance, override & preset
│   ├── registry.ts             # ALL_INDICATOR_CATALOG (registrasi Big Trades, CVD & Absorption)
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
│       ├── useAbsorptionFeed.ts # Koneksi acquireOrderflowFeed() + klines (~245 baris), ensureRange per (symbol, timeframe)
│       ├── absorptionPrimitive.ts # ISeriesPrimitive zona until_broken/fixed, z-order broken->holding, redam tabrakan & badge touch Nx
│       ├── AbsorptionRenderer.tsx # Mount overlay, visibleTimeRangeChange -> ensureRange, ticker backoff 1s & tooltip (touch Nx + rentang merge)
│       ├── AbsorptionSettings.tsx # UI setting 2 tab (Data + accordion Advanced & Plot)
│       └── index.ts            # Definisi & registrasi modul Absorption Detector
├── panels/                     # Container dock & panel live samping/bawah
│   ├── DockableWorkspace.tsx   # Slot panel dockable (left, right, bottom) dengan resize divider & swap urutan
│   ├── dom/
│   │   ├── orderbook.ts        # Merge snapshot + diff WS (pu/u/U), tick grouping, notional USDT & spread
│   │   ├── useOrderBook.ts     # Queue event pre-snapshot, auto re-sync & throttle flush UI 150ms
│   │   └── DomPanel.tsx        # UI panel L2 DOM + Wall Highlight & layout mirrored dock bawah (550 baris)
│   └── ts/
│       ├── useTimeAndSales.ts  # Buffer useRef, dedupe REST + WS trade ID, sinkron histori bigTradesCache (Big only) & throttle 120ms
│       └── TsPanel.tsx         # UI panel T&S (toggle All / Big only + divider hari & histori cache, adaptif dock L/R/B)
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
  - `getServerNowMs()`, `getSymbolSpec()`, `fetchBinanceMarkets()`, `normalizeBars()`, `fetchKlines()`, `fetchBookTicker()`, `subscribeBookTickerStream()`, `fetchOrderBookSnapshot()`, `subscribeDepthStream()`, `fetchRecentAggTrades()`, `subscribeAggTradeStream()`, `subscribeKlineStream()`.

- **`src/core/snapshot.ts` & `src/components/SnapShotPopover.tsx`**
  - `captureChartOnly()`, `captureFullWorkspace()`, `downloadPngBlob()`, `copyPngBlobToClipboard()`, serta DOM-to-Canvas walker untuk seluruh `[data-dock-panel]`.

### Catatan Teknis & Tindak Lanjut Kecil

- **Proxy `/api/news` Produksi:** Di lokal sudah diproxy via `vite.config.ts`. Handler serverless saat ini berada di `src/api/news.ts`; sesuaikan penempatannya ke `api/news.ts` root (Vercel) atau Cloudflare Worker sesuai target hosting produksi.

- **File >500 Baris (Kandidat Refactor Bertahap):**
  - `src/core/snapshot.ts` (1153 baris)

  - `src/chart/ChartCanvas.tsx` (1069 baris)

  - `src/App.tsx` (889 baris)

  - `src/data/binance.ts` (749 baris)

  - `src/timeline/TimelineStrip.tsx` (707 baris)

  - `src/components/SettingsModal.tsx` (688 baris)

  - `src/panels/dom/DomPanel.tsx` (550 baris)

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

- $$
  x
  $$

  **Fase 1 — 1.7 — Fondasi Terminal, Dockable Panels & Timeline Strip:** Selesai (ringkasan ada di Status Terkini).

- **Fase 2 — ChartContext, Menu Indicators & 3 Indikator Pertama:** Ekspos `ChartContext`, bangun registry/menu `Indicators` di header, lalu pasang `Big Trades`, `CVD`, dan `Absorption Detector` secara terisolasi di `src/indicators/` (rincian 2A–2E di bawah).

### Rencana Fase 2 — ChartContext, Menu Indicators & 3 Indikator Pertama

- Fase 2A — Fondasi Arsitektur & Menu `Indicators` (Header)

  $$
  Selesai
  $$

  :
  - Buat kontrak `ChartContext` di `src/chart/ChartCanvas.tsx` yang mengekspos instance `chart` dan `candleSeries` agar tiap modul indikator dapat memanggil `attachPrimitive` / `detachPrimitive` secara deklaratif (plus opsi `subPane` dan lifecycle cleanup saat pane di-unmount atau ganti pair/timeframe).

  - Buat folder `src/indicators/` berisi tipe & registry inti (`types.ts`, `registry.ts`) serta persistensi `localStorage` terpisah untuk daftar indikator aktif per pane, status visibility, template, dan parameter tick/threshold per kombinasi `(indikator, symbol)` agar `XAUUSDT` dan `BTCUSDT` tidak saling menimpa.

  - Tambah cell hairline `Indicators` (beserta badge count) di topbar `src/App.tsx` mengikuti pola `h-9` v1, popover daftar indikator (`TEMPLATES`, `Chart Area`, `Trash` / Nama+param / `Gear` / `Eye`, `Add indicator +`), katalog pilih indikator, dan shell modal Settings modular per indikator (memakai `--tsh-accent` monokrom untuk UI chrome dan `--tsh-highlight` untuk sinyal data market).

- Fase 2B — Indikator 1: Big Trades (Overlay + Sinkronisasi `TsPanel`)

  $$
  Selesai
  $$

  :
  - Buat modul mandiri `src/indicators/big-trades/` memakai feed `@aggTrade` yang sudah ada (`fetchRecentAggTrades()` & `subscribeAggTradeStream()` di `src/data/binance.ts`), lengkap dengan buffer, `Min Notional (USDT)` per pair, opsi opsional clustering ms / max tick range, primitive renderer di atas candle, dan UI setting.

  - Hubungkan threshold Big Trades ke toggle `Big only` di `src/panels/ts/TsPanel.tsx` yang saat ini masih nonaktif.

- Fase 2B.3 — Persistensi Trade Live & Pre-filter `notable` per Symbol

  $$
  Selesai
  $$

  :
  - **`useBigTradesFeed.ts`:** Dorong trade yang lolos pre-filter dari snapshot awal (`latest`), WebSocket live (`onTrade`), `pendingLive`, dan `onReconnect` ke antrean `pendingPersistNotable`, plus flush berkala ke IndexedDB (misal tiap \~10 detik saat live) agar tidak menunggu backfill atau unmount.

  - **`bigTradesCache.ts`:** Naikkan / sesuaikan pre-filter `NOTABLE_TRADE_MIN_USD` per symbol (misal `$25K`–`$50K` untuk `BTC`/`ETH`/`XAU` alih-alih flat `$2,500`) supaya cap `MAX_MEM_NOTABLE_TRADES` (`50_000`) saat hydrate bisa menampung histori berhari-hari, bukan cepat penuh dalam \~7 jam di pair ramai.

  - **Migrasi / pruning cache lama:** Saat menaikkan threshold `notable`, pertimbangkan bump `DB_VERSION` atau filter ulang/hapus record `< threshold baru` di `tsh_chart_v2_big_trades` agar data `$2.5K` lama tidak tetap menghabiskan slot RAM 50K pas load.

- Fase 2C — Indikator 2: CVD (Uji Coba Sub-Pane)

  $$
  Selesai
  $$

  :
  - Buat modul mandiri `src/indicators/cvd/` untuk menguji indikator pane terpisah di bawah chart utama tanpa input tick harga.

  - Sediakan kalkulasi `Buy Vol - Sell Vol`, pilihan tampilan (`line` / `histogram` / `candle`), dan opsi reset (`None` / `Daily` / `Session`).

- Fase 2D — Indikator 3: Absorption Detector (Tick Mandiri)

  $$
  Selesai
  $$

  :
  - Buat modul mandiri `src/indicators/absorption/` dengan setting `Tick Step` mandiri berbasis `getSymbolSpec()` (preset multiplier + custom step), terpisah dari tick L2 DOM.

  - Bangun kalkulasi bucketing volume/delta terhadap pergerakan harga, threshold rasio, renderer zona/marker, serta UI setting-nya.

- Fase 2D.1 — Patch Akurasi Wick Edge & Hitbox `Absorption`

  $$
  Selesai
  $$

  :
  - Kunci deteksi `Absorption` agar wajib menempel di ujung wick (`atWickEdge && rejected`) dan pisahkan hitbox batang zona dari hitbox marker segitiga luar wick.

- Fase 2D.2 — Shared 1m Bucket Store, Auto-Backfill & Optimasi `Absorption`

  $$
  Selesai
  $$

  :
  - 2D.2a — Storage Layer (`src/data/`)

    $$
    Selesai
    $$

    : IndexedDB baru (terpisah dari `tsh_chart_v2_big_trades`) berbasis `TypedArray` per `(symbol, minuteSec)` dengan retensi rolling `7 hari`, pelacakan coverage/gap menit, lazy-read per window waktu, dan pruning otomatis.

  - 2D.2b — Shared `@aggTrade` Coordinator (`src/data/`)

    $$
    Selesai
    $$

    : Satu stream WS + antrean backfill REST per `symbol` yang melipat trade langsung ke bucket 1-menit, flush berkala ke IndexedDB, pacing + backoff `429`/`418`, dan auto-backfill mengejar rentang layar/scroll kiri (tidak mentok di `25` halaman). `Big Trades` dan `CVD` tetap dibiarkan berjalan mandiri dulu agar scope aman; coordinator disiapkan untuk multi-indikator (`Absorption`, `Footprint`, `Volume Profile`).

  - **2D.2c — Integrasi `Absorption` & Optimasi Incremental Live \[Selesai\]:** Sambungkan `useAbsorptionFeed.ts` ke shared store + coordinator, lazy-load saat scroll kiri, serta bekukan agregasi candle closed sehingga update live hanya menghitung ulang bar paling kanan.

  - **2D.2d — Accordion `Advanced` & Perapihan Zona `Holding` [Selesai]:** Tambah accordion `Advanced` (default tertutup) di `AbsorptionSettings.tsx` untuk override manual `minDeltaRatio %` & `maxPenetrationTicks`, plus rapihkan zona `Holding` yang bertumpuk rapat (area sekitar `46200` dan `46800-46900`).

- Fase 2E — Verifikasi Snapshot & Rapihin Arsitektur

  $$
  Selesai
  $$

  :
  - Cek hasil `captureChartOnly()` dan `captureFullWorkspace()` di `src/core/snapshot.ts` agar overlay/sub-pane indikator dan tombol `Indicators` di header ikut ter-render akurat.

  - Opsional: pecah file >500 baris yang sering disentuh (`src/chart/ChartCanvas.tsx`, `src/App.tsx`) bila mulai sesak, lalu perbarui `CONTEXT.md`.

- **Fase 3 — Tick & Orderflow Indicators:** Tambah indikator orderflow berbasis volume/delta di atas chart (Volume Profile, Footprint, dll.) satu per satu. `Footprint (Candle/Table)` dibangun sebagai modul terpisah `src/indicators/footprint/` yang membaca shared 1m bucket store dari `Fase 2D.2` tanpa request REST/WS tambahan, dengan opsi highlight sel absorption memakai aturan yang selaras dengan `src/indicators/absorption/`.

- **Fase 4 — Multi-Exchange Adapter:** Tambah adapter bursa kedua (misalnya Bybit/OKX/Spot) untuk indikator komparasi lintas bursa (Spot CVD, Aggregated Liquidations).

## 5. Log Progres

_Log Fase 1–1.7 diringkas ke bagian Status Terkini._

### Polish Pra-Fase 2 — Token `--tsh-highlight` & Warna HUD/Badge Snapshot

- Memisahkan `--tsh-accent` (`#f4f4f5` monokrom, UI chrome) dan `--tsh-highlight` (`#d97706` dark / `#b45309` light, highlight data market) di `src/core/theme.ts`, lalu mengarahkan DOM wall (`PRICE`/`SIZE`/`USDT`), HUD OHLCV, `TimelineStrip`, `HmrBadge`, dan `TimelineTooltip` ke `--tsh-highlight`.

- `src/core/snapshot.ts`: tambah mapping highlight untuk `<HmrBadge />` dan baca warna `[data-chart-hud]` langsung via `getComputedStyle(...).color` + weight `600` pada pair/timeframe.

### Fase 2A — `ChartContext`, Registry Indikator & Menu `Indicators`

- **File utama:** `src/chart/ChartContext.tsx`, `src/indicators/{types,registry,storage,IndicatorMount,IndicatorsMenu,IndicatorSettingsModal}.tsx`, `ChartCanvas.tsx`, `MultiChartGrid.tsx`, `App.tsx`.

- Ekspos `ChartContext` (`chart`, `candleSeries`, `paneId`, `symbol`, `timeframe`, `theme`) + `attachChartPrimitive()` tanpa coupling indikator di `ChartCanvas`; tambah `renderPaneIndicators` di `MultiChartGrid`.

- Store `tsh_chart_v2_indicators` (`byPane`, `symbolOverrides`, `lastParamsBySymbol`, `presets`), popover header v1-style, dan modal settings live-update dengan snapshot revert (`Close`/`X`/`Esc`/backdrop).

### Fase 2B–2B.4 — Indikator `Big Trades`, Cache Hybrid IndexedDB & Sinkronisasi `TsPanel`

- **File utama:** `src/indicators/big-trades/*`, `src/data/binance.ts` (`fetchAggTradesPage()`), `src/indicators/registry.ts`, `src/panels/ts/{useTimeAndSales,TsPanel}.tsx`, `src/App.tsx`.

- **Overlay & Settings (`2B`–`2B.1`):** Modul mandiri `@aggTrade` dengan clustering split-fill searah, `symbolScopedKeys`, `BigTradesPrimitive` (`zOrder: "top"`, `filled`/`ring`, palette, `findBubbleAt()` + tooltip hover), `BigTradesSettings` 2 tab (`Display range` session/`N candles`, mode `USDT`/`Qty`, max filter), serta `Liquidity Zones` ditunda.

- **Cache & Backfill (`2B.2`–`2B.3`):** `bigTradesCache.ts` hybrid `notable` (IndexedDB `tsh_chart_v2_big_trades`, retensi 30 hari, cap 50K RAM, `getNotableMinUsd`: `BTC` `$50K`, `ETH`/`SOL`/`XAU` `$25K`, lain `$10K`, auto-pruning saat hydrate tanpa bump `DB_VERSION`) + `raw` (20K RAM). Backfill mundur per window 20 menit (`pacing 220ms`, backoff `15s`/`60s` untuk `429`/`418`, tombol `Retry`), plus flush live IDB tiap `10 detik` & `pagehide`.

- **Sinkronisasi T&S (`2B.4`):** Bridge `bigTradesSync.ts` + `subscribeBigTradesCache()` / `getCachedTradesDesc()` menyinkronkan histori & threshold/unit ke toggle `Big only` (print mentah tanpa clustering, divider pergantian hari, tooltip tanggal lengkap, dan empty state dinamis).

### Fase 2C — Indikator CVD Sub-Pane (Hybrid Candle, Readout & Polaritas Tema)

- **File Dibuat:** `src/indicators/cvd/types.ts`, `src/indicators/cvd/cvdMath.ts`, `src/indicators/cvd/useCvdFeed.ts`, `src/indicators/cvd/cvdLabelPrimitive.ts`, `src/indicators/cvd/CvdRenderer.tsx`, `src/indicators/cvd/CvdSettings.tsx`, `src/indicators/cvd/index.ts`

- **File Berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/indicators/registry.ts`

- **Ditambah/Diubah:**
  - Tambah field opsional `quoteVolume`, `takerBuyVolume`, dan `takerBuyQuoteVolume` di `CandleBar`, `fetchKlines()` (plus `startTimeMs` & `signal`), dan `subscribeKlineStream()` (`k.q`, `k.V`, `k.Q`).

  - Modul mandiri `CVD` pada sub-pane Lightweight Charts v5 (`chart.addSeries(..., targetPaneIndex)` & `pane.setStretchFactor()`) tanpa menyentuh `ChartCanvas.tsx`, `ChartContext.tsx`, `IndicatorMount.tsx`, `IndicatorSettingsModal.tsx`, maupun `App.tsx`.

  - Default mode `Candle` hybrid (`Open/Close` dari `takerBuyVolume` anti-drift, wick histori dari fold sub-timeframe `1m`/`5m`/`15m`/`1h` maks 3×1000 bar jeda `160ms`, wick live tick-by-tick `@aggTrade` cache beku sesi `base`/`quote`). Mendukung mode `Candle`/`Line`/`Delta`/`Line+Delta`, reset `Daily (00:00 UTC)`/`Session (00/08/13 UTC)`/`None`, unit `Base Qty`/`USDT`, palette `Mono`/`Classic`/`Terminal`/`Custom`, tinggi sub-pane (`Compact`/`Normal`/`Tall`), zero line, dan label hover `ISeriesPrimitive`.

  - Perbaiki inferensi generic TypeScript (`ts(2365)`/`ts(2339)`) pada `pointByTimeRef` (`CvdRenderer.tsx`) dan `subWicksRef` (`useCvdFeed.ts`) memakai `useRef(new Map<...>())`.

  - Samakan readout sub-pane di `cvdLabelPrimitive.ts` dengan HUD chart utama: judul `textPrimary` weight `600`, label `textMuted`, dan semua nilai (`O`, `H`, `L`, `C`, `d`, `Delta`, `CVD`) memakai `--tsh-highlight`.

  - Pisahkan token `borderUp`/`borderDown`/`wickUp`/`wickDown`/`deltaUp`/`deltaDown` di `ResolvedCvdColors` (`cvdMath.ts` & `CvdRenderer.tsx`) agar mode `Mono` di `Paper Light` mengikuti polaritas chart utama (naik `#ffffff` ber-border/wick `#18181b`, turun solid `#18181b`), sementara histogram `Delta` tetap kontras (`deltaUp: #18181b`, `deltaDown: #a1a1aa`).

- **Keputusan Teknis:**
  - `CvdRenderer` memasang series baru di `pane.paneIndex()` yang sama sebelum menghapus series lama saat ganti `displayMode` agar sub-pane tidak berkedip atau runtuh.

  - Warna tema dibaca langsung dari token CSS `--tsh-*` via `getComputedStyle(document.documentElement)` agar otomatis sinkron dengan `Obsidian Dark` & `Paper Light`.

  - `useCvdFeed.ts` sudah melewati 500 baris (>750 baris); tetap dibiarkan utuh selama fase ini, kandidat refactor pemecahan (cache wick beku, loader sub-bar, tracker live `@aggTrade`) jika nanti dikembangkan lebih lanjut.

- **Belum Selesai:**
  - Opsional lanjutan CVD: tampilkan `useCvdFeedMeta` di `CvdSettings.tsx`, lazy-load wick sub-bar saat scroll jauh ke kiri, reset `Session` DST-aware dari `src/timeline/sessions.ts`, dan pecah `useCvdFeed.ts` bila akan diperluas.

  - Fase 2D: Modul `src/indicators/absorption/` (tick step mandiri berbasis `getSymbolSpec()`).

  - Fase 2E: Verifikasi icon/badge `Indicators` & render overlay/sub-pane di `src/core/snapshot.ts`.

### Fase 2D — Indikator Absorption Detector (Tick Step Mandiri & Fold Bucket)

- **File Dibuat:** `src/indicators/absorption/types.ts`, `src/indicators/absorption/absorptionMath.ts`, `src/indicators/absorption/useAbsorptionFeed.ts`, `src/indicators/absorption/absorptionPrimitive.ts`, `src/indicators/absorption/AbsorptionRenderer.tsx`, `src/indicators/absorption/AbsorptionSettings.tsx`, `src/indicators/absorption/index.ts`

- **File Berubah:** `src/indicators/registry.ts`

- **Ditambah/Diubah:**
  - Registrasi modul mandiri `Absorption Detector` di `ALL_INDICATOR_CATALOG` berbasis stream `@aggTrade` + `klines` (`500` bar) tanpa coupling ke `Big Trades`, `CVD`, maupun `ChartCanvas.tsx`.

  - Pengaturan `Tick Step` mandiri berbasis `getSymbolSpec()` (preset `5x`–`500x` + `Custom step`), terpisah dari L2 DOM, dengan `symbolScopedKeys` (`tickMultiplier`, `customTickStep`, `minBucketNotional`). Default `BTC`: `100x` / `$300K` (`ETH`/`SOL`: `50x` / `$100K`, `XAU`/`PAXG`: `25x` / `$75K`, lain: `25x` / `$50K`).

  - Hapus cap raw `25K` trade di `useAbsorptionFeed.ts`; trade langsung dilipat ke `MinuteBucketMap` (`minuteSec -> priceTickIdx -> [buy, sell, fills]`) dengan dedupe `oldestId`/`highestId`, rolling cap `48 jam` (`2880` menit), cache LRU maks `2` symbol, auto-backfill `25` halaman (`350ms` pacing), tombol `Scan older` (`+30p`) / `Stop`, backoff `429` (`15s`) / `418` (`60s`), dan indikator status tipis `ABS loading · since HH:MM` di sudut chart.

  - Deteksi Effort-vs-Result (`detectAbsorptionSignals()`): 1 sinyal terkuat per `(barTime, side)`, pelacakan status `Holding`/`Broken`, dengan `zoneLengthMode` default `"until_broken"` (memanjang sampai candle live dengan end-cap vertikal tipis, `broken` putus-putus) serta opsi `"fixed"`.

  - Sederhanakan `AbsorptionSettings.tsx` menjadi 2 tab ringkas: `Data` (status/scan, `Tick Step`, `Min Volume`, `Sensitivity`: `Low`/`Balanced`/`Strict`, `Side Filter`) dan `Plot` (`Zone Length`, `Zone Height`: `Thin`/`Med`/`Bold`, `Color Preset` `Mono`/`Classic`/`Terminal`/`Custom`, `Fill Opacity`, toggle `Show candle-tip markers`, toggle `Show broken zones`).

  - `AbsorptionPrimitive` merender zona bersih + marker segitiga opsional di luar ujung wick candle sinyal (`barLow`/`barHigh`), dilengkapi tooltip hover crosshair (`Passive buy/sell`, `Aggr Sell / Buy`, `Delta (ratio)`, jam, `fills`).

- **Keputusan Teknis:**
  - Fold langsung ke bucket 1-menit di memori membuat switch timeframe dan perubahan `Tick Step` bisa re-aggregate instan tanpa refetch serta mencegah histori mentok di \~26 menit pada pair ramai seperti `BTCUSDT`.

  - Marker segitiga diletakkan di luar ujung wick candle dan bisa di-toggle agar tidak bertumpuk dengan bubble lingkaran `Big Trades`.

- **Belum Selesai:**
  - Klik `Reset` sekali di modal `Absorption Detector` jika override lama `BTCUSDT` masih tersimpan di `localStorage`, lalu cek visual cepat di `Obsidian Dark` & `Paper Light`.

  - Fase 2E: Verifikasi icon/badge `Indicators` & render overlay/sub-pane (`Big Trades`, `CVD`, `Absorption`) di `src/core/snapshot.ts`, plus opsi refactor file >500 baris.

### Fase 2D.1 — Patch Wick Edge & Separasi Hitbox Absorption

- **File Berubah:** `src/indicators/absorption/absorptionMath.ts`, `src/indicators/absorption/absorptionPrimitive.ts`

- **Ditambah/Diubah:**
  - `absorptionMath.ts` (`detectAbsorptionSignals()`): hapus fallback `|| bar.close >= bucketMid` (bullish) dan `|| bar.close <= bucketMid` (bearish), diganti pengecekan wajib ujung wick + rejection (`atWickEdge && rejected`).

  - `absorptionPrimitive.ts` (`draw()`): pisahkan `HitBox` batang zona horizontal dan `HitBox` marker segitiga di luar ujung wick.

- **Keputusan Teknis:**
  - Menghilangkan zona yang melayang di tengah body candle dan mencegah tooltip muncul di ruang kosong akibat gabungan bounding box zona + marker.

  - Storage 1m bucket baru di rencana `Fase 2D.2` dipisah dari `tsh_chart_v2_big_trades` (raw notable trade) karena format datanya beda (padat `TypedArray` per menit untuk `Absorption`, `Footprint`, dan `Volume Profile`).

- **Belum Selesai:**
  - `Fase 2D.2`: bikin shared 1m bucket store `TypedArray` (retensi 7 hari) + feed coordinator `@aggTrade` di `src/data/`, auto-backfill berbasis rentang layar/scroll, optimasi incremental candle live, accordion `Advanced` (`minDeltaRatio %`, `maxPenetrationTicks`), dan perapihan zona `Holding` bertumpuk (area sekitar `46200` dan `46800-46900`).

  - Bangun modul `src/indicators/footprint/` (`Candle`/`Table`, `Bid x Ask`, POC, imbalance) di atas shared store `2D.2`.

  - Cek cell `Indicators` di topbar (pada screenshot terbaru hanya tampil ikon tanpa teks/angka badge) sambil masuk `Fase 2E` (`src/core/snapshot.ts` & audit file >500 baris).

### Fase 2E — Verifikasi Snapshot Indikator, Sub-Pane & CVD Price Line

- **File Berubah:** `src/indicators/IndicatorsMenu.tsx`, `src/core/snapshot.ts`, `src/indicators/cvd/CvdRenderer.tsx`

- **Ditambah/Diubah:**
  - `IndicatorsMenu.tsx`: tambah `data-header-text` pada label `Indicators` dan `data-header-badge` pada badge count.

  - `snapshot.ts`: tambah render `[data-header-badge]` + toleransi subpixel `1px` untuk SVG di `drawWorkspaceHeader()`, tambah pembacaan pane separator & border CSS dari `table` Lightweight Charts di `drawChartContainer()`, serta jangkar watermark `captureChartOnly()` ke bawah-kiri pane utama (`mainPaneRow`).

  - `CvdRenderer.tsx`: set `priceLineVisible: false` pada `CandlestickSeries` dan `LineSeries` (badge `lastValueVisible: true` tetap aktif) agar garis full-width tidak memotong bar CVD saat candle live naik.

- **Keputusan Teknis:**
  - Pemisah pane dan border CSS dibaca langsung dari `<table>` LWC v5 agar sinkron antar tema dan tidak muncul saat opsi border dimatikan.

  - Refactor file >500 baris ditunda agar Fase 2 selesai cepat sebelum masuk `2D.2` & `Footprint`.

- **Belum Selesai:**
  - Opsi redam garis pemisah pane `CVD` di `snapshot.ts` di-skip dulu (tampilan sekarang sudah cukup).

  - Lanjut `Fase 2D.2` dalam 4 step: `2D.2a` (storage `TypedArray` 7 hari), `2D.2b` (shared `@aggTrade` coordinator & auto-backfill), `2D.2c` (integrasi `Absorption` + incremental live), dan `2D.2d` (accordion `Advanced` + perapihan zona `Holding`).

### Fase 2D.2a — Storage Layer Bucket 1m (`TypedArray`)

- **File Dibuat:** `src/data/orderflowBucketTypes.ts`, `src/data/orderflowBucketStore.ts`

- **Ditambah:** DB IndexedDB terpisah `tsh_chart_v2_orderflow_buckets` (v1, retensi rolling 7 hari), object store `minutes` (`["symbol", "minuteSec"]` + index `by_minute`) menyimpan `Float64Array` stride 4 `[priceIdx, buyNotional, sellNotional, fills]` + `baseTick`, object store `coverage` (merged sorted `[startSec, endSec]` untuk gap tracking), helper pack/unpack/decode, range gap math (`findMissingCoverageRanges`), lazy-read window (`loadOrderflowMinuteRange`), batch put (`putOrderflowMinutes`), pruning (`pruneExpiredOrderflowBuckets`), stats, dan clear per symbol.

- **Keputusan Teknis:** `baseTick` disimpan per record menit agar decode `priceIdx * baseTick` tetap akurat bila spec berubah; `toOwnedArrayBuffer()` menjaga keamanan slice/TS strict `ArrayBufferLike`; belum di-wire ke indikator mana pun (masuk `2D.2b` & `2D.2c`).

- **Belum Selesai:** `2D.2b` (shared `@aggTrade` coordinator & auto-backfill), `2D.2c` (integrasi `Absorption` + incremental live), `2D.2d` (accordion `Advanced` + rapihin zona `Holding`).

### Fase 2D.2b — Shared `@aggTrade` Feed Coordinator

- **File Dibuat:** `src/data/orderflowFeedTypes.ts`, `src/data/orderflowFeedCoordinator.ts`

- **File Berubah (opsional 1 baris):** `src/data/binance.ts` (fix typo `nance aggTrades REST error` -> `Binance aggTrades REST error` di baris 590)

- **Ditambah:** Singleton ref-counted coordinator per `symbol` (`acquireOrderflowFeed`) dengan 1 WS `@aggTrade` + 1 REST backfill queue, dedupe `IdRange` per menit, 3 strategi gap-fill (backward live `fromId`, backward anchor ID RAM/IDB, forward `startTime`+`fromId` + bridge reconnect), auto-backfill mengikuti union `ensureRange()` (clamp 7 hari), pacing adaptif (`300ms` burst 20 req/mnt -> `1000ms` sustained), backoff `429` (`15s`) / `418` (`60s`) auto-resume, RAM 2 lapis (`hotMinutes` + `packedWindow` cap `2880` menit), flush IDB tiap `8s` + `pagehide`/`visibilitychange`, throttle notify `250ms`, dan grace dispose `3s`.

- **Keputusan Teknis:** `Big Trades` dan `CVD` tetap berjalan mandiri dulu; referensi `OrderflowMinuteEntry` dipertahankan immutable selama menit tidak berubah untuk memudahkan optimasi incremental candle live di `2D.2c`.

- **Belum Selesai:** `2D.2c` (integrasi `Absorption` + incremental live), `2D.2d` (accordion `Advanced` + rapihin zona `Holding`).

### Fase 2D.2c — Integrasi `Absorption` ke Shared Store & Incremental Live

- **File Berubah:** `src/indicators/absorption/absorptionMath.ts`, `src/indicators/absorption/useAbsorptionFeed.ts`, `src/indicators/absorption/AbsorptionRenderer.tsx`

- **Ditambah/Diubah:**
  - `absorptionMath.ts`: ganti `foldTradesIntoMinutes`/`pruneOldestMinutes`/`detectAbsorptionSignals` dengan class `AbsorptionSignalEngine` yang membaca `OrderflowMinuteEntry` (`Float64Array` stride 4) langsung dan mendiff referensi objek menit; agregasi & kandidat candle closed dibekukan sehingga update live hanya menghitung ulang bar yang kotor.

  - `useAbsorptionFeed.ts`: menyusut dari 514 baris menjadi \~245 baris dengan memakai `acquireOrderflowFeed()` (1 WS + 1 queue backfill bersama); `requestScanOlderAbsorption` meminta `+6 jam` lebih mundur (clamped 7 hari), `requestStopAbsorptionScan` memanggil `pause()`, `reachedChartStart` memakai `findMissingCoverageRanges()`, dan `ensureRange` dijaga per kombinasi `(symbol, timeframe)`.

  - `AbsorptionRenderer.tsx`: pakai `AbsorptionSignalEngine` via `useState` lazy init, hubungkan `chart.timeScale().subscribeVisibleTimeRangeChange` (debounce `200ms`, lookahead kiri `20` bar) ke `ensureRange`, dan tambah ticker `1s` kondisional hanya saat `backoffUntil > now`.

- **Keputusan Teknis:** `AbsorptionFeedMeta` dan export kontrol scan dipertahankan agar kompatibel penuh dengan `AbsorptionSettings.tsx`; lazy-load klines lebih tua dari `PRIMARY_BAR_LIMIT` (500 bar) ditunda sampai signature argumen `fetchKlines` dicek.

- **Belum Selesai:** `2D.2d` (accordion `Advanced` untuk override `minDeltaRatio %` & `maxPenetrationTicks`, serta perapihan zona `Holding` bertumpuk).

### Fase 2D.2d — Accordion `Advanced` & Perapihan Zona `Holding`

- **File Berubah:** `src/indicators/absorption/types.ts`, `src/indicators/absorption/absorptionMath.ts`, `src/indicators/absorption/absorptionPrimitive.ts`, `src/indicators/absorption/AbsorptionSettings.tsx`, `src/indicators/absorption/AbsorptionRenderer.tsx`

- **Ditambah/Diubah:**
  - `types.ts`: tambah `customMinDeltaRatioPct` (`5–95` | `null`), `customMaxPenetrationTicks` (`0–20` | `null`), helper `resolveEffectiveThresholds()`, serta metadata opsional `touchCount`, `anchorBarTime`, dan `lastTouchBarTime`; `getAbsorptionSummary()` memberi tanda `*` saat override aktif.

  - `absorptionMath.ts`: sambungkan `resolveEffectiveThresholds()` ke `AbsorptionSignalEngine` dan tambah `mergeHoldingSignals()` (strongest-first greedy clustering dalam `±max(1, maxPenetrationTicks)` bucket tanpa chaining drift) untuk menggabungkan zona `Holding` searah yang bertumpuk sekaligus mengakumulasi volume/fills/deltaRatio.

  - `absorptionPrimitive.ts`: urutkan gambar `broken` di belakang dan `holding` dari lemah ke kuat (zona terkuat selalu tajam di atas), redam alpha/stroke zona `holding` yang tetap tabrakan secara piksel saat zoom out, jangkar marker segitiga ke `anchorBarTime`, serta render badge `2x`/`3x` ringkas pada shelf hasil merge.

  - `AbsorptionSettings.tsx`: tambah accordion `Advanced` (default tertutup) di tab `Data` dengan input draft-safe, tombol `Use preset`, penanda override pada pill `Sensitivity` (klik preset mereset override), serta perbaikan karakter `路` -> `·` di baris status.

  - `AbsorptionRenderer.tsx`: tampilkan jumlah touch (`· Nx`) dan rentang waktu merge di tooltip.

- **Keputusan Teknis:** Memakai `null` untuk override default agar nilai `0` pada `maxPenetrationTicks` tetap sah sebagai batas wick eksak; `broken` zone tidak di-merge agar histori attempt tetap utuh; `id` cluster dikunci ke `anchor.id` agar tooltip tidak berkedip saat tick live masuk.

- **Belum Selesai:** Fase 2D.2 (`2D.2a`–`2D.2d`) tuntas; opsional lazy-load klines >500 bar saat scroll jauh kiri. Tahap berikutnya: **Fase 3 (`src/indicators/footprint/`)** di atas shared 1m bucket store.
