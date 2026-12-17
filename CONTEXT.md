# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini

**Fase 1 sampai Fase 2A selesai — fondasi `ChartContext`, registry indikator, dan menu `Indicators` siap; lanjut Fase 2B (`Big Trades`).**

Fondasi terminal charting dan context layer untuk **Binance USDT-M Perpetual Futures** sudah berjalan penuh di sisi client:

- **Chart & Navigasi:** Candlestick real-time multi-pane (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), Snap Layout picker, drag-resize divider, `SWAP`/`MAX` pane, free 2D pan, axis double-click reset, `Jump to Present`, badge harga + countdown penutupan candle, garis & label `Bid`/`Ask`, readout OHLCV crosshair, `tickSize`/`precision` dinamis, auto gap-fill, dan lazy-load histori.
- **UI Chrome & Konfigurasi:** Topbar v1 hairline (`h-9`), modal search pair (`/` & `Ctrl+K`), grouped timeframe dropdown (`MINUTES`/`HOURS`/`DAYS`) dengan pin favorit, right-click context menu, fullscreen, popover Snapshot (`Chart Only` & `Full Workspace` berbasis DOM-to-Canvas walker), serta modal Settings 5 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`, `Timeline`) dengan preset `Obsidian Dark` dan `Paper Light`.
- **Panel Dockable Live:** Slot panel `left`/`right`/`bottom` dengan drag-resize dan `SWAP` urutan yang sudah terhubung ke **L2 DOM** (`REST /depth` + WS `@depth`, tick grouping, Wall Highlight `USDT`, layout mirrored di dock bawah) dan **Time & Sales (T&S)** (`@aggTrade`, ring buffer/throttle, toggle `All` / `Big only` nonaktif sebagai slot sinkronisasi indikator Big Trades nanti).
- **Timeline Strip (Sessions, News & HMR):** Strip canvas `18px` di bawah sumbu waktu untuk sesi DST-aware (`ASIA`, `LDN`, `NY`, overlap `#d97706`), garis vertikal sesi opsional, marker **Economic News** (`High Impact` + `USD` default via `/api/news` proxy & cache `localStorage`), serta window **HMR** default `On` (arsiran `#d97706` + `<HmrBadge />` countdown di topbar).
- **Persistensi:** Workspace utama tersimpan di `tsh_chart_v2_workspace`, konfigurasi timeline di `tsh_chart_v2_timeline`, cache news di `tsh_chart_v2_news_cache`, pengaturan indikator di `tsh_chart_v2_indicators`, dan pengaturan panel DOM di `tsh-chart:dom-settings:v1`.

### Struktur File Aktif

```text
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
│   └── binance.ts              # REST & WS Binance Futures: klines, markets, spec, bookTicker, depth, aggTrades (749 baris)
├── chart/                      # Engine chart utama, grid & context menu
│   ├── ChartCanvas.tsx         # Wrapper Lightweight Charts v5, badge harga/countdown, bid/ask, timeline & menu (1069 baris)
│   ├── MultiChartGrid.tsx      # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
│   ├── ChartContext.tsx        # Kontrak ChartContext (chart, candleSeries, paneId, symbol, timeframe, theme) & attachChartPrimitive()
│   └── ChartContextMenu.tsx    # Menu klik kanan kanvas chart (Reset View, Auto-Scale, Copy Price, Snapshot, Settings)
├── indicators/                 # Registry, persistensi & UI modular indikator (terisolasi dari ChartCanvas)
│   ├── types.ts                # Kontrak tipe indikator, instance, override & preset
│   ├── registry.ts             # ALL_INDICATOR_CATALOG (kosong sampai Fase 2B)
│   ├── storage.ts              # Persistensi tsh_chart_v2_indicators (byPane, symbolOverrides, lastParamsBySymbol, presets)
│   ├── IndicatorMount.tsx      # Slot mount deklaratif indikator per pane
│   ├── IndicatorsMenu.tsx      # Cell hairline Indicators + popover Templates, Chart Area & picker katalog
│   └── IndicatorSettingsModal.tsx # Shell modal settings indikator (live update + snapshot revert)
├── panels/                     # Container dock & panel live samping/bawah
│   ├── DockableWorkspace.tsx   # Slot panel dockable (left, right, bottom) dengan resize divider & swap urutan
│   ├── dom/
│   │   ├── orderbook.ts        # Merge snapshot + diff WS (pu/u/U), tick grouping, notional USDT & spread
│   │   ├── useOrderBook.ts     # Queue event pre-snapshot, auto re-sync & throttle flush UI 150ms
│   │   └── DomPanel.tsx        # UI panel L2 DOM + Wall Highlight & layout mirrored dock bawah (550 baris)
│   └── ts/
│       ├── useTimeAndSales.ts  # Buffer useRef, dedupe REST + WS trade ID, limit 150 & throttle 120ms
│       └── TsPanel.tsx         # UI panel T&S (toggle All / Big only nonaktif, adaptif dock L/R/B)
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

- [x] **Fase 1 — Base Chart MVP:** Candlestick real-time Binance Futures, lazy-load histori, dan switcher pair/timeframe.
- [x] **Fase 1.2 — Search Pair, Countdown & Workspace Storage:** Modal search semua pair Binance Futures, dropdown timeframe favorit, countdown close candle di skala harga kanan, dan penyimpanan state workspace otomatis ke `localStorage`.
- [x] **Fase 1.3 — Snap Layout Grid, Multi-Chart Split View & Movable Panel Slots:** Pilihan Snap Layout wireframe (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), divider resizable, swap/max pane, slot dockable (`L`, `R`, `B`) untuk DOM & T&S, free 2D pan, axis double-click reset, dan tombol jump-to-present.
- [x] **Fase 1.4 — v1 Hairline Header, Fullscreen & Full-Detail Snapshot Popover:** Header `h-9` hairline ala v1, tombol fullscreen, serta popover Snapshot (`Chart Only` khusus mode `1x1` dan `Full Workspace` dengan render lengkap header, multi-pane, dan dock panel).
- [x] **Fase 1.5 — Right-Click Context Menu & Chart Settings Modal (Port v1):** Menu klik kanan pada kanvas chart ala TradingView (Reset View, Auto-Scale, Jump to Latest, Copy Price/Symbol, Snapshot, Settings) serta modal Chart Settings 4 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme` dengan preset `Obsidian Dark` & `Paper Light`) yang tersimpan di `localStorage`.
- [x] **Fase 1.6 — Live L2 DOM & Time & Sales (T&S):** Panel dockable `L2 DOM` (Full L2 snapshot + diff WS, tick grouping, `Wall Highlight` berbasis notional `USDT` `#d97706`, layout mirrored dock bawah) dan panel `T&S` (`@aggTrade`, buffer/throttle, toggle `All`/`Big only` placeholder nonaktif) beserta render live di Snapshot.
- [x] **Fase 1.7 — Timeline Strip (Sessions, News & HMR):** Strip horizontal `18px` di bawah sumbu waktu untuk `Sessions` (DST-aware IANA), `Economic News` (High Impact + USD via proxy/cache), dan `HMR` window (default **On** + `<HmrBadge />` countdown di topbar), dilengkapi tab ke-5 `Timeline` di `SettingsModal.tsx`.
- [ ] **Fase 2 — ChartContext, Menu Indicators & 3 Indikator Pertama:** Ekspos `ChartContext`, bangun registry/menu `Indicators` di header, lalu pasang `Big Trades`, `CVD`, dan `Absorption Detector` secara terisolasi di `src/indicators/` (rincian 2A–2E di bawah).

### Rencana Fase 2 — ChartContext, Menu Indicators & 3 Indikator Pertama

- **Fase 2A — Fondasi Arsitektur & Menu `Indicators` (Header) [Selesai]:**
  - Buat kontrak `ChartContext` di `src/chart/ChartCanvas.tsx` yang mengekspos instance `chart` dan `candleSeries` agar tiap modul indikator dapat memanggil `attachPrimitive` / `detachPrimitive` secara deklaratif (plus opsi `subPane` dan lifecycle cleanup saat pane di-unmount atau ganti pair/timeframe).
  - Buat folder `src/indicators/` berisi tipe & registry inti (`types.ts`, `registry.ts`) serta persistensi `localStorage` terpisah untuk daftar indikator aktif per pane, status visibility, template, dan parameter tick/threshold per kombinasi `(indikator, symbol)` agar `XAUUSDT` dan `BTCUSDT` tidak saling menimpa.
  - Tambah cell hairline `Indicators` (beserta badge count) di topbar `src/App.tsx` mengikuti pola `h-9` v1, popover daftar indikator (`TEMPLATES`, `Chart Area`, `Trash` / Nama+param / `Gear` / `Eye`, `Add indicator +`), katalog pilih indikator, dan shell modal Settings modular per indikator (memakai `--tsh-accent` monokrom untuk UI chrome dan `--tsh-highlight` untuk sinyal data market).

- **Fase 2B — Indikator 1: Big Trades (Overlay + Sinkronisasi `TsPanel`):**
  - Buat modul mandiri `src/indicators/big-trades/` memakai feed `@aggTrade` yang sudah ada (`fetchRecentAggTrades()` & `subscribeAggTradeStream()` di `src/data/binance.ts`), lengkap dengan buffer, `Min Notional (USDT)` per pair, opsi opsional clustering ms / max tick range, primitive renderer di atas candle, dan UI setting.
  - Hubungkan threshold Big Trades ke toggle `Big only` di `src/panels/ts/TsPanel.tsx` yang saat ini masih nonaktif.

- **Fase 2C — Indikator 2: CVD (Uji Coba Sub-Pane):**
  - Buat modul mandiri `src/indicators/cvd/` untuk menguji indikator pane terpisah di bawah chart utama tanpa input tick harga.
  - Sediakan kalkulasi `Buy Vol - Sell Vol`, pilihan tampilan (`line` / `histogram` / `candle`), dan opsi reset (`None` / `Daily` / `Session`).

- **Fase 2D — Indikator 3: Absorption Detector (Tick Mandiri):**
  - Buat modul mandiri `src/indicators/absorption/` dengan setting `Tick Step` mandiri berbasis `getSymbolSpec()` (preset multiplier + custom step), terpisah dari tick L2 DOM.
  - Bangun kalkulasi bucketing volume/delta terhadap pergerakan harga, threshold rasio, renderer zona/marker, serta UI setting-nya.

- **Fase 2E — Verifikasi Snapshot & Rapihin Arsitektur:**
  - Cek hasil `captureChartOnly()` dan `captureFullWorkspace()` di `src/core/snapshot.ts` agar overlay/sub-pane indikator dan tombol `Indicators` di header ikut ter-render akurat.
  - Opsional: pecah file >500 baris yang sering disentuh (`src/chart/ChartCanvas.tsx`, `src/App.tsx`) bila mulai sesak, lalu perbarui `CONTEXT.md`.
- [ ] **Fase 3 — Tick & Orderflow Indicators:** Tambah indikator orderflow berbasis volume/delta di atas chart (Volume Profile, Big Trades + sinkronisasi `Big only` di T&S, Footprint) satu per satu.
- [ ] **Fase 4 — Multi-Exchange Adapter:** Tambah adapter bursa kedua (misalnya Bybit/OKX/Spot) untuk indikator komparasi lintas bursa (Spot CVD, Aggregated Liquidations).

## 5. Log Progres

### Fase 1 — Baseline MVP

- **File Dibuat:** `src/index.css`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:** Implementasi `fetchKlines()`, `subscribeKlineStream()` dengan auto-reconnect, `ChartCanvas` (`ResizeObserver`, auto-precision, lazy-load histori `range.from <= 25`), serta topbar minimal.

### Fase 1.1 — Theme Port, Dynamic Precision, Gap-Fill & OHLCV Readout

- **File Berubah:** `src/index.css`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`
- **Ditambah/Diubah:** Port token `--tsh-*` dan `OBSIDIAN_DARK_THEME` dari v1, `getSymbolSpec()` dari `exchangeInfo`, `normalizeBars()` + auto gap-fill saat `visibilitychange`/`onReconnect`, dan readout OHLCV crosshair.

### Fase 1.2 — Search Pair, Timeframe Dropdown, Countdown & Workspace Storage

- **File Dibuat/Berubah:** `src/storage.ts`, `src/SymbolSearchModal.tsx`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:** Modal pencarian pair (`Ctrl+K`), bar timeframe favorit + dropdown pin/unpin, countdown close candle dengan sinkronisasi clock server & watchdog 12 detik, serta persistensi `localStorage`.
- **Keputusan Teknis:** Mengadopsi sintaks kanonik Tailwind CSS v4 `(--tsh-*)`.

### Fase 1.3 — Snap Layout Grid, Multi-Chart Split View, Movable Panel Slots & Chart Navigation

- **File Dibuat/Berubah:** `src/LayoutPicker.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/ChartCanvas.tsx`, `src/types.ts`, `src/storage.ts`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:** `LayoutPicker` wireframe (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), `MultiChartGrid` (fokus pane, drag resize, `SWAP`, `MAX`), `DockableWorkspace` (`left`, `right`, `bottom`), fix `onStatusChange` ref, free 2D pan, axis double-click reset, dan `Jump to Present`.

### Fase 1.4 — v1 Hairline Header, Fullscreen & Full-Detail Snapshot Popover

- **File Dibuat/Berubah:** `src/snapshot.ts`, `src/SnapShotPopover.tsx`, `src/LayoutPicker.tsx`, `src/ChartCanvas.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:** Topbar `h-9` hairline ala v1 (`${symbol}.P`, shortcut `/`, grouped timeframe menu `MINUTES`/`HOURS`/`DAYS`), tombol Fullscreen, dan popover Snapshot (`Chart Only` & `Full Workspace`).

### Fase 1.5 — Right-Click Context Menu, Chart Settings Modal & Bid/Ask Polish

- **File Dibuat/Berubah:** `src/theme.ts`, `src/ColorPicker.tsx`, `src/SettingsModal.tsx`, `src/ChartContextMenu.tsx`, `src/types.ts`, `src/storage.ts`, `src/index.css`, `src/ChartCanvas.tsx`, `src/snapshot.ts`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:** Preset `OBSIDIAN_DARK_THEME` & `PAPER_LIGHT_THEME`, `SettingsModal` 4 tab + `ColorPicker`, `ChartContextMenu`, sinkronisasi `Line span` (`Current candle to right` vs `Full width`) ke garis & kotak label `Bid`/`Ask`, serta tema dinamis di `snapshot.ts`.

### Refactor — Reorganisasi Struktur Folder `src/` & Aset Ikon `public/`

- **File Berubah:** Pemindahan file `src/` ke `core/`, `data/`, `chart/`, `panels/`, dan `components/`; penyalinan aset ikon & PWA ke `public/`; pembaruan `CONTEXT.md`.
- **Keputusan Teknis:** Struktur dangkal 1 level di bawah `src/` dengan relative import biasa tanpa path alias tambahan.

### Fase 1.6 (Part 1 & 1.1) — Live Full L2 DOM, Wall Highlight & Mirrored Bottom Dock

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/panels/dom/orderbook.ts`, `src/panels/dom/useOrderBook.ts`, `src/panels/dom/DomPanel.tsx`, `src/panels/DockableWorkspace.tsx`
- **Ditambah/Diubah:** `fetchOrderBookSnapshot()` + `subscribeDepthStream()`, validasi sequence `pu`/`u`/`U` + auto re-sync, tick grouping, throttle 150ms, `Wall Highlight` notional `USDT` (`#d97706`), serta layout mirrored horizontal dengan vertical spread bar di dock bawah.
- **Keputusan Teknis:** Settingan DOM disimpan terpisah di `tsh-chart:dom-settings:v1`.

### Fase 1.6 (Part 2) — Live Time & Sales (T&S)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/panels/ts/useTimeAndSales.ts`, `src/panels/ts/TsPanel.tsx`, `src/panels/DockableWorkspace.tsx`
- **Ditambah/Diubah:** `fetchRecentAggTrades()` + `subscribeAggTradeStream()` (watchdog 30 detik), buffer `useRef` + dedupe trade ID (`a`), limit 150 print, throttle 120ms, ringkasan buy/sell ratio & net delta, serta toggle `All` / `Big only` (placeholder nonaktif).

### Fase 1.6 (Part 3) — Live DOM & T&S Snapshot Rendering

- **File Berubah:** `src/core/snapshot.ts`
- **Ditambah/Diubah:** DOM-to-Canvas walker (`drawDomSubtree()`) untuk merender isi `[data-dock-panel]` apa adanya di Snapshot `Full Workspace`, lengkap dengan normalisasi warna `color(srgb ...)`, clipping scroll, layer `sticky`/`z-index`, dan header dock.

### Fase 1.7A — Timeline Strip & Sessions (DST-Aware)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/timeline/sessions.ts`, `src/timeline/timeCoord.ts`, `src/timeline/sessionLinesPrimitive.ts`, `src/timeline/TimelineStrip.tsx`, `src/components/TimelineSettingsTab.tsx`, `src/components/SettingsModal.tsx`, `src/chart/ChartCanvas.tsx`, `src/core/snapshot.ts`
- **Ditambah/Diubah:** Kalkulasi sesi DST-aware (`Asia/Tokyo`, `Europe/London`, `America/New_York`), overlap highlight (`#d97706`), `sessionLinesPrimitive` (default `Off`), strip canvas `18px` DPR-aware, tab ke-5 `Timeline` di `SettingsModal`, serta penyesuaian watermark `captureChartOnly()`.
- **Keputusan Teknis:** Settingan timeline disimpan di `tsh_chart_v2_timeline` dengan listener reaktif.

### Fase 1.7B — Economic News Markers (High Impact)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/api/news.ts`, `src/timeline/news.ts`, `src/timeline/TimelineTooltip.tsx`, `src/timeline/TimelineStrip.tsx`, `src/components/TimelineSettingsTab.tsx`
- **Ditambah/Diubah:** Proxy `/api/news` (dev via `vite.config.ts`), singleton fetch store + cache `tsh_chart_v2_news_cache` (30 menit), filter `High Impact` / `Medium+High` & currency (`USD` default), clustering marker, tooltip multi-event (`A`/`F`/`P`), serta tick vertikal + titik marker di strip bawah.

### Fase 1.7C — HMR Window, Topbar Countdown & Hover Polish

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/timeline/sessions.ts`, `src/timeline/hmr.ts`, `src/timeline/HmrBadge.tsx`, `src/timeline/TimelineTooltip.tsx`, `src/timeline/TimelineStrip.tsx`, `src/timeline/HmrSettingsSection.tsx`, `src/components/TimelineSettingsTab.tsx`, `src/App.tsx`
- **Ditambah/Diubah:** Konfigurasi HMR default `On` (news offset `-15m`/`+5m` + jadwal `America/New_York` DST-aware), arsiran diagonal `45deg` HMR di strip bawah, area tangkap hover news `+-12px`, serta `<HmrBadge />` sebagai cell `data-header-cell` mandiri tepat di sebelah kiri cell `LIVE` di topbar `src/App.tsx`.
- **Belum Selesai:**
  - Penyesuaian proxy `/api/news` sesuai target hosting produksi.
  - Opsional: refactor pemecahan file >500 baris.
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama di `src/indicators/`.

### Polish Pra-Fase 2 — Token `--tsh-highlight` (`#d97706`), DOM Wall, OHLCV & Snapshot

- **File Berubah:** `src/core/theme.ts`, `src/panels/dom/DomPanel.tsx`, `src/chart/ChartCanvas.tsx`, `src/timeline/TimelineStrip.tsx`, `src/timeline/HmrBadge.tsx`, `src/timeline/TimelineTooltip.tsx`, `src/core/snapshot.ts`
- **Ditambah/Diubah:**
  - Tambah token statis `--tsh-highlight` di `applyThemeCssVars()` (`#d97706` untuk dark, `#b45309` untuk light) tanpa mengubah `types.ts`, `storage.ts`, atau `SettingsModal.tsx`; `OBSIDIAN_DARK_THEME.uiAccent` tetap `#f4f4f5` (`uiAccentForeground` `#09090b`) agar UI chrome (`SettingsModal`, checkbox, tombol `Ok`, tombol threshold DOM `100K`) tetap monokrom bersih.
  - Arahkan highlight data market ke `--tsh-highlight`: wall DOM (`PRICE`, `SIZE`, `USDT` + bar/border di `renderVerticalRow()` dan `renderBottomRow()`), nilai `O`/`H`/`L`/`C`/`%`/`V` di HUD OHLCV (`ChartCanvas.tsx`), `TimelineStrip`, `HmrBadge`, `TimelineTooltip`, dan `snapshot.ts`.
  - Perbarui `src/core/snapshot.ts`: tambah mapping highlight di `getSnapshotPalette()`/`data-tone` untuk warna `<HmrBadge />` pada `Full Workspace`, serta perbarui blok render `[data-chart-hud]` agar memisahkan label (`O`, `H`, `L`, `C`, `V`) dan `<span>` nilai dengan pembacaan warna via `getComputedStyle(...).color` dan weight `600` pada pair/timeframe (`idx === 0`).
- **Keputusan Teknis:**
  - Memisahkan `--tsh-accent` (UI chrome) dari `--tsh-highlight` (data market) agar pengaturan warna di Settings tidak memengaruhi visual indikator/orderflow, dan membaca warna HUD langsung dari `getComputedStyle()` agar Snapshot otomatis mengikuti tema aktif tanpa hardcode hex tambahan.
- **Belum Selesai:**
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama di `src/indicators/`.

### Fase 2A — ChartContext, Registry Indikator & Menu Indicators Header

- **File Dibuat:** `src/chart/ChartContext.tsx`, `src/indicators/types.ts`, `src/indicators/registry.ts`, `src/indicators/storage.ts`, `src/indicators/IndicatorMount.tsx`, `src/indicators/IndicatorsMenu.tsx`, `src/indicators/IndicatorSettingsModal.tsx`
- **File Berubah:** `src/chart/ChartCanvas.tsx`, `src/chart/MultiChartGrid.tsx`, `src/App.tsx`
- **Ditambah/Diubah:**
  - Ekspos `ChartContext` (`chart`, `candleSeries`, `paneId`, `symbol`, `timeframe`, `theme`) dan helper `attachChartPrimitive()` dari `src/chart/ChartCanvas.tsx` tanpa mengimpor logika indikator apa pun.
  - Tambah prop `renderPaneIndicators` di `src/chart/MultiChartGrid.tsx` agar slot mount tetap terisolasi.
  - Bangun store persistensi `tsh_chart_v2_indicators` per pane (`byPane`), per kombinasi `(indicatorId, symbol)` (`symbolOverrides` + `lastParamsBySymbol`), dan `presets` scoped ke pane aktif.
  - Implementasi cell hairline `Indicators`, popover v1-style (`Templates`, collapsible `Chart Area 1..N`, multi-instance picker + search/kategori), dan `IndicatorSettingsModal` dengan live update + snapshot revert (`Close`/`X`/`Esc`/backdrop) serta commit `lastParamsBySymbol` saat `Apply`/`Reset`.
- **Keputusan Teknis:**
  - `ALL_INDICATOR_CATALOG` dimulai kosong sampai indikator pertama (`Big Trades`) masuk di Fase 2B.
  - Snapshot revert modal dipegang pada state `indicatorSettingsTarget.snapshot` di `App.tsx` tanpa mutasi ref saat render.
- **Belum Selesai:**
  - Fase 2B: Modul `src/indicators/big-trades/` + sinkronisasi toggle `Big only` di `TsPanel.tsx`.
  - Fase 2C: Modul `src/indicators/cvd/` (sub-pane).
  - Fase 2D: Modul `src/indicators/absorption/` (tick step mandiri).
  - Fase 2E: Verifikasi icon/badge `Indicators` & render overlay di `src/core/snapshot.ts`.
