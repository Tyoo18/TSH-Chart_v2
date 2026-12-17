# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini (Fase 1.5 Selesai — Struktur Folder Dirapikan)

Right-click context menu pada kanvas chart (Reset View, Auto-Scale, Jump to Latest, Copy Price/Symbol, Snapshot, Settings) serta modal Chart Settings 4 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme` dengan preset `Obsidian Dark` & `Paper Light`) telah aktif, terhubung ke CSS token `--tsh-*`, dan tersimpan otomatis di `localStorage`. Seluruh file di `src/` sudah dipisah ke subfolder berdasarkan tanggung jawab dan aset ikon statis dari v1 sudah disalin ke `public/`.

### Struktur File Aktif

```text
public/                       # Aset ikon & PWA (disalin dari v1)
├── icon-512.png              # Ikon aplikasi 512x512
├── icon-maskable-512.png     # Ikon maskable PWA 512x512
├── icons.svg                 # Aset ikon SVG
├── manifest.webmanifest      # Web app manifest PWA
└── sw.js                     # Service worker PWA
src/
├── index.css                 # Token --tsh-* & palet OBSIDIAN_DARK_THEME / PAPER_LIGHT_THEME & reset 100dvh
├── App.tsx                   # Topbar v1 hairline cells, grouped timeframe menu, snapshot, fullscreen, settings & state
├── core/                     # Tipe global, tema, persistensi & canvas snapshot
│   ├── types.ts              # Kontrak tipe inti: Timeframe, CandleBar, LayoutPreset, ChartThemeSettings, WorkspaceState
│   ├── theme.ts              # Preset OBSIDIAN_DARK_THEME, PAPER_LIGHT_THEME, sanitasi tema & applyThemeCssVars()
│   ├── storage.ts            # Persistensi workspace penuh ke localStorage (panes, splitRatios, panelDocks, favorites, theme)
│   └── snapshot.ts           # Komposisi offscreen canvas DOM-accurate untuk Chart Only dan Full Workspace (.png & clipboard)
├── data/                     # Feed & adapter data market (siap multi-exchange)
│   └── binance.ts            # REST fetchKlines(), fetchBinanceMarkets(), getSymbolSpec(), fetchBookTicker(), server clock sync & WS stream
├── chart/                    # Engine chart utama, grid & context menu
│   ├── ChartCanvas.tsx       # Wrapper Lightweight Charts v5, badge harga + countdown, bid/ask tags, timezone lokal, free 2D pan, axis reset & context menu
│   ├── MultiChartGrid.tsx    # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
│   └── ChartContextMenu.tsx  # Menu klik kanan pada kanvas chart (Reset View, Auto-Scale, Copy Price, Snapshot, Settings)
├── panels/                   # Container dock & modul panel samping/bawah
│   ├── DockableWorkspace.tsx # Slot panel dockable (left, right, bottom) dengan resize divider & swap untuk DOM/T&S
│   ├── dom/                  # Slot modul L2 Orderbook (DOM) — belum diimplementasi
│   └── ts/                   # Slot modul Time & Sales (T&S) — belum diimplementasi
├── components/               # UI chrome, modal & popover
│   ├── LayoutPicker.tsx      # Snap Layout wireframe icon button & grid popover (1x1, 2x1, 1x2, 1+2, 2+1, 2x2)
│   ├── SymbolSearchModal.tsx # Modal pencarian pair Binance Futures (/ & Ctrl+K), filter kategori, keyboard nav & favorit
│   ├── SettingsModal.tsx     # Modal Chart Settings 4 tab (Symbol, Scales and lines, Canvas, UI Theme) port dari v1
│   ├── ColorPicker.tsx       # Swatch & hex color picker untuk pengaturan warna candle, grid, garis harga & token UI
│   └── SnapShotPopover.tsx   # Popover Snapshot (Chart Only vs Full Workspace, Save .png & Copy)
└── indicators/               # Slot modul indikator terisolasi Fase 2 (1 indikator = 1 folder)
```

### Kontrak Tipe, Fungsi & Komponen Aktif

- **`src/core/types.ts`**
  - `Timeframe`: `'1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d'`
  - `ConnectionStatus`: `'connecting' | 'live' | 'reconnecting' | 'disconnected'`
  - `LayoutPreset`: `'1x1' | '2x1' | '1x2' | '1+2' | '2+1' | '2x2'`
  - `DockPosition`: `'left' | 'right' | 'bottom'`, `DockPanelId`: `'dom' | 'ts'`
  - `CandleBar`, `BookTicker`, `SymbolSpec`, `BinanceMarketItem`, `ChartPaneConfig`, `PanelDockConfig`, `ChartThemeSettings`, `WorkspaceState`

- **`src/core/theme.ts`**
  - `OBSIDIAN_DARK_THEME`, `PAPER_LIGHT_THEME`, sanitasi konfigurasi tema, dan `applyThemeCssVars()` untuk sinkronisasi token `--tsh-*`.

- **`src/core/storage.ts`**
  - `loadWorkspace()` / `saveWorkspace()` — persistensi dan sanitasi `panes`, `layout`, `activePaneId`, `splitRatios`, `panelDocks`, `favoriteSymbols`, `favoriteTimeframes`, dan `theme` ke `localStorage`.

- **`src/data/binance.ts`**
  - `fetchKlines()`, `fetchBinanceMarkets()`, `getSymbolSpec()`, `fetchBookTicker()`, `normalizeBars()`, `getServerNowMs()`, `subscribeKlineStream()` (auto-reconnect + watchdog 12 detik), dan `subscribeBookTickerStream()`.

- **`src/core/snapshot.ts` & `src/components/SnapShotPopover.tsx`**
  - `captureChartOnly()`, `captureFullWorkspace()`, `downloadPngBlob()`, `copyPngBlobToClipboard()`, serta UI popover snapshot di header (`Chart Only` khusus mode `1x1` dan `Full Workspace` dengan render DOM-accurate yang membaca token warna tema aktif `--tsh-*`).

- **`src/components/SettingsModal.tsx`, `src/components/ColorPicker.tsx` & `src/chart/ChartContextMenu.tsx`**
  - Modal Chart Settings 4 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`), swatch & hex color picker, serta menu klik kanan kanvas chart (`Reset View`, `Auto-Scale`, `Jump to Latest`, `Copy Price/Symbol`, `Snapshot`, `Settings`).

- **`src/chart/ChartCanvas.tsx`**
  - Mengelola instance `createChart`, `CandlestickSeries`, `ResizeObserver`, badge harga + countdown di skala harga kanan, garis & kotak label `Bid`/`Ask`, `Line span` (`Current candle to right` vs `Full width`), formatter timezone lokal, OHLCV HUD, free 2D pan, axis double-click reset, tombol `Jump to Present` (`>>`), right-click context menu, auto gap-fill, dan lazy-load histori.

- **`src/chart/MultiChartGrid.tsx` & `src/components/LayoutPicker.tsx`**
  - Mengatur tampilan grid 1 sampai 4 pane dengan fokus pane aktif, drag-resize kolom/baris (`splitRatios`), `SWAP`, dan `MAX` pane.

- **`src/panels/DockableWorkspace.tsx`**
  - Menyediakan slot panel dockable (`left`, `right`, `bottom`) dengan drag-resize dan `SWAP` urutan untuk calon modul `DOM` dan `T&S`.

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

- **Tema Dark Industrial (`OBSIDIAN_DARK_THEME` & `PAPER_LIGHT_THEME`):** Token `--tsh-*` (`#09090b` canvas, `#0c0c0e` surface untuk Obsidian Dark; beserta preset Paper Light via `applyThemeCssVars()`), satu warna aksen fungsional `#d97706`, candle monokrom `#e4e4e7`/`#52525b`, grid default nonaktif, border tajam, dan kontras yang jelas.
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
- [x] **Fase 1.6 — Live L2 DOM & Time & Sales (T&S):** Implementasi panel dockable `L2 DOM` menggunakan Full L2 orderbook (`REST /depth` snapshot + WS `@depth` diff sync, tick grouping, dan `Wall Highlight` berbasis notional `USDT` dengan toggle `Off`/`On` + threshold `#d97706`) serta panel `T&S` berbasis stream `@aggTrade` dengan ring buffer/throttle dan toggle `All` / `Big only` (placeholder nonaktif untuk sinkronisasi indikator Big Trades nanti).
- [x] **Fase 1.7 — Timeline Strip (Sessions, News & HMR):** Satu strip horizontal tipis (`16-18px`) di bawah sumbu waktu untuk penanda `Sessions` (DST-aware IANA), `Economic News` (High Impact), dan `HMR` window (default **On** + countdown ringkas di topbar), dilengkapi tab ke-5 `Timeline` di `SettingsModal.tsx`.
- [ ] **Fase 2 — Extension Slot & Indikator Pertama:** Ekspos `ChartContext` di `ChartCanvas.tsx`, lalu pasang indikator pertama secara terisolasi di `src/indicators/`.
- [ ] **Fase 3 — Tick & Orderflow Layer:** Tambah layer agregasi tick (`aggTrade`) untuk indikator orderflow berbasis volume/delta (Volume Profile, Big Trades, Footprint, L2 DOM) satu per satu.
- [ ] **Fase 4 — Multi-Exchange Adapter:** Tambah adapter bursa kedua (misalnya Bybit/OKX/Spot) untuk indikator komparasi lintas bursa (Spot CVD, Aggregated Liquidations).

## 5. Log Progres

### Fase 1 — Baseline MVP

- **File Dibuat:** `src/index.css`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Implementasi `fetchKlines()` dan `subscribeKlineStream()` dengan auto-reconnect.
  - Implementasi `ChartCanvas` dengan `ResizeObserver`, auto-precision per pair, dan lazy-load histori saat `range.from <= 25`.
  - Setup topbar minimal untuk pergantian `PairSymbol`, `Timeframe`, dan indikator `ConnectionStatus`.
- **Belum Selesai:**
  - Slot ekstensi `ChartContext` di `ChartCanvas.tsx`.
  - Layer stream tick (`aggTrade`).
  - Modul indikator pertama di `src/indicators/`.

### Fase 1.1 — Theme Port, Dynamic Precision, Gap-Fill & OHLCV Readout

- **File Berubah:** `src/index.css`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`
- **Ditambah/Diubah:**
  - Port token `--tsh-*` dan palet `OBSIDIAN_DARK_THEME` dari v1 (candle monokrom `#e4e4e7`/`#52525b`, grid nonaktif, `attributionLogo: false`).
  - Tambah `getSymbolSpec()` dari `exchangeInfo` Binance untuk `tickSize` & `precision` dinamis.
  - Tambah `normalizeBars()` serta auto gap-fill saat `visibilitychange` dan WebSocket `onReconnect`.
  - Tambah readout OHLCV di pojok kiri atas chart yang mengikuti crosshair.
- **Belum Selesai:**
  - Slot ekstensi `ChartContext` di `ChartCanvas.tsx`.
  - Layer stream tick (`aggTrade`).
  - Modul indikator pertama di `src/indicators/`.

### Fase 1.2 — Search Pair, Timeframe Dropdown, Countdown & Workspace Storage

- **File Dibuat/Berubah:** `src/storage.ts`, `src/SymbolSearchModal.tsx`, `src/types.ts`, `src/binance.ts`, `src/ChartCanvas.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Tambah `SymbolSearchModal` (`Ctrl+K` / klik tombol pair di topbar) untuk mencari seluruh kontrak USDT-M Perpetual Binance Futures beserta kategori dan pin favorit.
  - Ubah kontrol timeframe di topbar menjadi bar timeframe favorit + dropdown semua timeframe dengan fitur pin/unpin.
  - Perbaiki perhitungan countdown candle memakai `Math.max(latest.time, Math.floor(nowSec / tfSec) * tfSec)` + sinkronisasi clock server Binance dan watchdog WebSocket 12 detik.
  - Tambah `src/storage.ts` (`loadWorkspace` / `saveWorkspace`) untuk menyimpan state workspace ke `localStorage`.
- **Keputusan Teknis:**
  - Mengadopsi sintaks kanonik Tailwind CSS v4 `(--tsh-*)` untuk seluruh utilitas CSS variable.

### Fase 1.3 — Snap Layout Grid, Multi-Chart Split View, Movable Panel Slots & Chart Navigation

- **File Dibuat/Berubah:** `src/LayoutPicker.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/ChartCanvas.tsx`, `src/types.ts`, `src/storage.ts`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Tambah `LayoutPicker` dengan ikon SVG wireframe bergaya Snap Layouts (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) dan popover `w-max`.
  - Tambah `MultiChartGrid` dengan fokus pane aktif, drag-resize kolom/baris (`splitRatios`), `SWAP` antar-pane, dan `MAX` pane.
  - Tambah `DockableWorkspace` sebagai slot panel dockable (`left`, `right`, `bottom`) yang dapat di-resize dan ditukar urutannya untuk calon modul `DOM` dan `T&S`.
  - Perbaiki stabilitas stream multi-pane dengan menyimpan `onStatusChange` ke dalam `useRef`.
  - Aktifkan free 2D pan (melepas `autoScale` saat drag vertikal), axis double-click reset (sumbu harga kanan & sumbu waktu bawah), serta tombol `Jump to Present` (`>>`).

### Fase 1.4 — v1 Hairline Header, Fullscreen & Full-Detail Snapshot Popover

- **File Dibuat/Berubah:** `src/snapshot.ts`, `src/SnapShotPopover.tsx`, `src/LayoutPicker.tsx`, `src/ChartCanvas.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Selaraskan topbar dengan TSH-Chart v1 (`h-9`, full-height hairline `border-r` / `border-l` cells, `${symbol}.P`, shortcut `/`, grouped timeframe dropdown `MINUTES` / `HOURS` / `DAYS`, dan `bg-(--tsh-subtle)` active state).
  - Tambah tombol toggle Fullscreen dan popover Snapshot (`Chart Only` khusus mode `1x1` dan `Full Workspace`).
  - Tingkatkan renderer `captureFullWorkspace()` di `src/snapshot.ts` agar merender seluruh cell header, timeframe aktif, status dot, ikon, header pane multi-chart, serta header & kontrol panel dock (`L2 DOM` & `T&S`).

### Fase 1.5 — Right-Click Context Menu & Chart Settings Modal (Port v1)

- **File Dibuat/Berubah:** `src/theme.ts`, `src/ColorPicker.tsx`, `src/SettingsModal.tsx`, `src/ChartContextMenu.tsx`, `src/types.ts`, `src/storage.ts`, `src/index.css`, `src/ChartCanvas.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Tambah `src/theme.ts` dengan preset `OBSIDIAN_DARK_THEME`, `PAPER_LIGHT_THEME`, sanitasi tema, dan `applyThemeCssVars()`.
  - Tambah `SettingsModal.tsx` (4 tab: `Symbol`, `Scales and lines`, `Canvas`, `UI Theme`) beserta `ColorPicker.tsx`, tombol `Reset Default`, `Cancel`, dan `Ok` yang tersimpan otomatis ke `localStorage`.
  - Tambah `ChartContextMenu.tsx` untuk menu klik kanan pada kanvas chart (`Reset View`, `Auto-Scale`, `Jump to Latest`, `Copy Price/Symbol`, `Snapshot`, `Settings`).

### Fase 1.5 — Penyempurnaan Bid/Ask Tag, Line Span & Snapshot Theme Sync

- **File Dibuat/Berubah:** `src/ChartCanvas.tsx`, `src/snapshot.ts`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Sinkronkan `Line span` (`Current candle to right` vs `Full width`) ke garis `Bid` dan `Ask` di `src/ChartCanvas.tsx`.
  - Tambah kotak label `Ask` dan `Bid` yang menjorok ke kiri di luar kolom price scale saat `Bid and ask (lines & labels)` aktif.
  - Perbarui `src/snapshot.ts` agar merender garis `Current candle to right`, garis & label `Ask`/`Bid`, serta membaca token warna tema aktif (`--tsh-*`) secara dinamis.
- **Belum Selesai:**
  - Fase 2: Ekspos `ChartContext` di `ChartCanvas.tsx` untuk indikator terisolasi pertama.
  - Fase 3: Layer agregasi tick (`aggTrade`) untuk Volume Profile, Big Trades, Footprint, L2 DOM, dan T&S.

### Refactor — Reorganisasi Struktur Folder `src/` & Aset Ikon `public/`

- **File Berubah:** Seluruh file `src/` dipindah ke `src/core/`, `src/data/`, `src/chart/`, `src/panels/`, dan `src/components/` beserta penyesuaian path import; aset ikon dari v1 dipindah ke `public/`; `CONTEXT.md` diperbarui.
- **Ditambah/Diubah:**
  - Pisah struktur datar `src/` menjadi subfolder per tanggung jawab (`core`, `data`, `chart`, `panels`, `components`, `indicators`) serta siapkan slot `panels/dom/` dan `panels/ts/`.
  - Salin aset ikon statis dari v1 ke `public/`.
- **Keputusan Teknis:**
  - Refactor pemindahan folder dilakukan terpisah tanpa perubahan logika agar diff Git tetap bersih sebagai rename.
  - Pakai struktur dangkal 1 level di bawah `src/` dengan relative import biasa tanpa path alias tambahan.
- **Belum Selesai:**
  - Implementasi data & UI live untuk panel `T&S` (`@aggTrade`) dan `L2 DOM` (`@depth`) di `src/panels/`.
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama di `src/indicators/`.

### Rencana Fase 1.6 — Live L2 DOM & Time & Sales (T&S)

- **Keputusan Desain:**
  - **L2 DOM (`src/panels/dom/`):** Gunakan Full L2 orderbook (`REST /depth` snapshot + WS `@depth` diff stream) dengan sinkronisasi urutan update dan auto re-sync, plus `Tick Grouping` per step harga.
  - **Wall Highlight (DOM):** Kontrol `Off` / `On` di bagian atas panel DOM dengan input threshold dalam satuan notional **USDT** (`price * qty`). Level order dengan ukuran `>=` threshold di-highlight menggunakan aksen `#d97706`.
  - **Time & Sales (`src/panels/ts/`):** Gunakan stream `@aggTrade` dengan buffer `useRef` + throttle render agar ringan pada pair ramai. Sediakan toggle `All` / `Big only` dengan status **`Big only` nonaktif dulu** sebagai slot sinkronisasi untuk indikator Big Trades di fase berikutnya.
- **Target File:**
  - `src/data/binance.ts` (tambah `fetchOrderBookSnapshot()`, `subscribeDepthStream()`, dan `subscribeAggTradeStream()`)
  - `src/panels/dom/` (state/sync orderbook, grouping, dan UI panel DOM + Wall Highlight)
  - `src/panels/ts/` (buffer/throttle trade dan UI panel T&S)
  - `src/panels/DockableWorkspace.tsx` (hubungkan slot placeholder ke komponen live `DOM` dan `T&S`)
- **Status:** Menunggu implementasi.

### Fase 1.6 (Part 1) — Live Full L2 DOM & Wall Highlight

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/panels/dom/orderbook.ts`, `src/panels/dom/useOrderBook.ts`, `src/panels/dom/DomPanel.tsx`, `src/panels/DockableWorkspace.tsx`
- **Ditambah/Diubah:**
  - Tambah tipe `OrderBookLevelTuple`, `OrderBookSnapshot`, dan `DepthDiffEvent` di `src/core/types.ts`.
  - Tambah `fetchOrderBookSnapshot()` (`GET /fapi/v1/depth?limit=1000`) dan `subscribeDepthStream()` (`@depth` dengan auto-reconnect + watchdog 12 detik) di `src/data/binance.ts`.
  - Tambah `src/panels/dom/orderbook.ts` untuk merge snapshot + diff WS, validasi sequence `pu`/`u`/`U`, tick grouping (asks ceil, bids floor), dan kalkulasi notional USDT + spread.
  - Tambah `src/panels/dom/useOrderBook.ts` dengan queue event sebelum snapshot selesai, auto re-sync saat sequence lompat, serta throttle flush UI 150ms.
  - Tambah `src/panels/dom/DomPanel.tsx` dengan kontrol tick step per pair, pilihan rows (`10L`–`30L`), toggle `Wall` (`Off`/`On`) + threshold USDT & preset (`50K`–`1M`) dengan highlight aksen `#d97706`, adaptif untuk dock vertikal maupun bottom (2 kolom side-by-side).
  - Hubungkan `DomPanel` ke slot `dom` di `src/panels/DockableWorkspace.tsx`.
- **Keputusan Teknis:**
  - Pengaturan lokal panel DOM disimpan terpisah di `localStorage` (`tsh-chart:dom-settings:v1`) agar tidak mengubah `src/core/storage.ts`.
  - `src/data/binance.ts` melewati batas 500 baris setelah penambahan helper depth; pertimbangkan pemisahan REST vs WS di tahap refactor berikutnya.
- **Belum Selesai:**
  - Implementasi Live T&S (`src/panels/ts/` dengan `@aggTrade` dan placeholder `Big only` nonaktif).
  - Render isi DOM/T&S live di `src/core/snapshot.ts` (jika diperlukan).
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx`.

### Fase 1.6 (Part 1.1) — Layout Mirrored & Vertical Spread Bar untuk DOM Dock Bawah

- **File Berubah:** `src/panels/dom/DomPanel.tsx`
- **Ditambah/Diubah:**
  - Ubah layout `isBottom` menjadi horizontal: kontrol (`step`, `rows`, `Wall`, input `USDT`, preset) di sidebar kiri (`w-48`), tabel Bids di-mirror (`USDT | SIZE | BID`) menghadap tengah, tabel Asks (`ASK | SIZE | USDT`) menghadap tengah, dengan satu scrollbar gabungan.
  - Tambah kolom tengah vertikal (`w-18`, `sticky top-0`) berisi `SPREAD`, bar vertikal rasio Bid/Ask (`A %` / `B %`), dan harga `MID`.
  - Pastikan tampilan vertical dock (`L` / `R`) tetap sama seperti sebelumnya.
- **Belum Selesai:**
  - Implementasi Live T&S (`src/panels/ts/` dengan `@aggTrade` dan placeholder `Big only` nonaktif).
  - Render isi DOM/T&S live di `src/core/snapshot.ts` (jika diperlukan).
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx`.

### Fase 1.6 (Part 2) — Live Time & Sales (T&S)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/panels/ts/useTimeAndSales.ts`, `src/panels/ts/TsPanel.tsx`, `src/panels/DockableWorkspace.tsx`
- **Ditambah/Diubah:**
  - Tambah tipe `AggTrade` di `src/core/types.ts`.
  - Tambah `fetchRecentAggTrades()` (`GET /fapi/v1/aggTrades`) dan `subscribeAggTradeStream()` (`@aggTrade` dengan watchdog 30 detik dan auto-reconnect) di `src/data/binance.ts`.
  - Tambah `src/panels/ts/useTimeAndSales.ts` dengan buffer `useRef`, merge/dedupe REST + WS berdasarkan trade ID (`a`), batas 150 print terakhir, flush UI throttled 120ms, serta ringkasan buy/sell ratio & net delta.
  - Tambah `src/panels/ts/TsPanel.tsx` dengan toggle `All` / `Big only` (`Big only` nonaktif sebagai placeholder sinkronisasi indikator Big Trades), layout 4 kolom di dock vertikal (`L`/`R`), dan sidebar kiri `w-48` + 5 kolom dengan milidetik di dock bawah (`B`).
  - Hubungkan `TsPanel` ke slot `ts` di `src/panels/DockableWorkspace.tsx`.
- **Keputusan Teknis:**
  - Watchdog `@aggTrade` diset `30000ms` agar pair dengan transaksi lambat tidak sering reconnect.
  - `src/data/binance.ts` kini melewati 500 baris dan sebaiknya dipecah menjadi modul REST vs WS sebelum masuk integrasi feed berikutnya.
- **Belum Selesai:**
  - Render isi DOM/T&S live di `src/core/snapshot.ts` (opsional).
  - Refactor pemisahan `src/data/binance.ts` jika disetujui.
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama di `src/indicators/`.

### Fase 1.6 (Part 3) — Live DOM & T&S Snapshot Rendering

- **File Berubah:** `src/core/snapshot.ts`
- **Ditambah/Diubah:**
  - Ganti fallback subtitle statis di `drawDockPanel()` dengan DOM-to-Canvas walker (`drawDomSubtree()` dan helper warna/border/teks/select/input) yang merender seluruh isi `[data-dock-panel]` apa adanya.
  - Mendukung normalisasi warna `color(srgb ...)`, `opacity`, `borderRadius`, border per sisi, `textTransform`, clipping area scroll, layer `z-index` / `sticky`, serta layout dock `L`/`R` dan `B` untuk `L2 DOM` & `T&S` beserta tombol `SWAP` header.
- **Keputusan Teknis:**
  - Pendekatan DOM-walker dipilih agar snapshot otomatis sinkron dengan perubahan UI panel tanpa menduplikasi layout vertikal/bawah di `snapshot.ts`.
  - `src/core/snapshot.ts` kini melewati 500 baris; pertimbangkan pemecahan modul (`snapshotHeader`, `snapshotDock`, `snapshotChart`) jika diminta.
- **Belum Selesai:**
  - Opsional: refactor pemecahan `src/data/binance.ts` dan `src/core/snapshot.ts` (>500 baris).
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama di `src/indicators/`.

### Rencana Fase 1.7 — Timeline Strip (Sessions, News & HMR)

Seluruh penanda digabung dalam satu strip horizontal tipis (`16-18px`) tepat di bawah sumbu waktu chart (area candle tetap bersih), sinkron dengan koordinat `timeScale`, dan dapat diatur lewat tab ke-5 di `SettingsModal` (`Timeline`).

- **Keputusan Desain Inti:**
  - **1 Strip Bawah:** `Sessions`, `News`, dan `HMR` tampil di satu jalur khusus di bawah label jam/tanggal sehingga tidak menabrak wick candle maupun mengganggu pan/zoom Lightweight Charts.
  - **DST-Aware (IANA Timezone):** Seluruh jam sesi dan window berbasis `America/New_York` menggunakan konversi timezone IANA (`Asia/Tokyo`, `Europe/London`, `America/New_York`) agar otomatis mengikuti perubahan DST (Standard Time vs Daylight Saving) di tampilan WIB.
  - **Default HMR On:** HMR dijadikan fitur utama (default **On**), bukan opsional, karena langsung berdampak pada eksekusi margin/leverage di akun broker user.
  - **Isolasi Modul:** Logika dan komponen strip dipisah ke modul sendiri di luar inti `ChartCanvas.tsx`, dengan schema setting tersimpan di `src/core/storage.ts` dan dukungan render di `src/core/snapshot.ts`.

- **Fase 1.7A — Timeline Strip & Sessions (Client-Side):**
  - Bangun strip bawah `16-18px` yang sinkron dengan `timeScale` (`visibleLogicalRange` / `timeToCoordinate`).
  - Tampilkan segmen sesi `ASIA`, `LDN`, dan `NY` dengan border hairline tipis dan pembeda shade netral, plus highlight aksen `#d97706` khusus zona **overlap** (`LDN-NY`, opsional `ASIA-LDN`).
  - Opsi default hanya tampil pada timeframe intraday (`<= 4h`), otomatis sembunyi di `1d` agar tidak padat.
  - Tambah tab ke-5 `Timeline` di `SettingsModal.tsx` (toggle strip, checklist sesi, highlight overlap, batas timeframe, dan opsi garis vertikal chart default `Off`).
  - Sinkronkan render strip bawah ke `src/core/snapshot.ts`.

- **Fase 1.7B — Economic News (High Impact):**
  - Integrasi feed kalender ekonomi via proxy tipis/cache (menghindari CORS dari browser).
  - Default filter: `High Impact` + `USD` (relevan untuk pergerakan `XAUUSDT` dan `BTCUSDT`), dengan opsi `Medium+High` serta checklist currency tambahan (`EUR`, `GBP`, `JPY`).
  - Marker di strip bawah berupa tick vertikal `1px` + titik kecil (`#d97706` untuk High Impact, abu-abu redup untuk Medium); detail event (jam WIB, currency, nama rilis, Forecast/Previous/Actual) tampil lewat tooltip saat hover.

- **Fase 1.7C — HMR Window & Topbar Countdown:**
  - Status default **On**, dirender sebagai pita/arsiran tipis `#d97706` pada strip bawah yang sama.
  - Mendukung pemicu berbasis:
    1. Offset otomatis di sekitar `High Impact News` (default `-15m` s/d `+5m`, dapat diubah).
    2. Jadwal rutin berbasis IANA timezone (opsional: rollover harian, penutupan akhir pekan, dan custom window `America/New_York` untuk meng-cover jam rawan seperti open pasar AS).
  - Indikator countdown ringkas di topbar sebelah dot `LIVE` (misal `HMR 12M` teks aksen `#d97706`, tanpa animasi kedip) yang hanya muncul saat mendekati (`< 15m`) atau sedang berada di dalam window HMR.

### Fase 1.7A — Timeline Strip & Sessions (DST-Aware)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/timeline/sessions.ts`, `src/timeline/timeCoord.ts`, `src/timeline/sessionLinesPrimitive.ts`, `src/timeline/TimelineStrip.tsx`, `src/components/TimelineSettingsTab.tsx`, `src/components/SettingsModal.tsx`, `src/chart/ChartCanvas.tsx`, `src/core/snapshot.ts`
- **Ditambah/Diubah:**
  - Tambah tipe `SessionId`, `TimelineMaxTimeframe`, dan `TimelineSettings` di `src/core/types.ts`.
  - Tambah `DEFAULT_TIMELINE_SETTINGS`, `sanitizeTimelineSettings()`, `loadTimelineSettings()`, `saveTimelineSettings()`, dan `subscribeTimelineSettings()` di `src/core/storage.ts` (key `tsh_chart_v2_timeline`).
  - Tambah `src/timeline/sessions.ts` untuk kalkulasi sesi DST-aware via timezone IANA (`Asia/Tokyo`, `Europe/London`, `America/New_York`), partisi blok `ASIA`/`LDN`/`NY`/`ASIA-LDN`/`LDN-NY`, batas timeframe intraday, dan preview jam lokal.
  - Tambah `src/timeline/timeCoord.ts` untuk deteksi interval candle dari `series.data()` serta interpolasi/ekstrapolasi koordinat X (`logicalToCoordinate`).
  - Tambah `src/timeline/sessionLinesPrimitive.ts` (`ISeriesPrimitive`, `zOrder: "bottom"`) untuk opsi garis vertikal pemisah sesi di chart (default `Off`).
  - Tambah `src/timeline/TimelineStrip.tsx` (strip canvas `18px` DPR-aware di bawah sumbu waktu, label gutter kanan aktif/offset UTC, dan tooltip hover) yang otomatis sinkron dengan tema `--tsh-*` dan ter-render langsung di snapshot.
  - Tambah tab ke-5 `Timeline` di `SettingsModal.tsx` lewat komponen `src/components/TimelineSettingsTab.tsx`, lengkap dengan rollback `Cancel`/`Esc` dan tombol `Reset timeline`.
  - Geser posisi watermark `captureChartOnly()` di `src/core/snapshot.ts` mengikuti tinggi `[data-timeline-strip]`.
- **Keputusan Teknis:**
  - Settingan timeline disimpan di key terpisah `tsh_chart_v2_timeline` dengan listener reaktif agar `src/App.tsx` dan `src/chart/MultiChartGrid.tsx` tidak perlu diubah.
  - Strip memakai `<canvas>` agar pan/zoom ringan dan otomatis ikut tertangkap di `captureChartOnly()` maupun `captureFullWorkspace()` tanpa duplikasi DOM walker.
- **Belum Selesai:**
  - Fase 1.7B: Economic News (`High Impact` + `USD` via proxy/cache + tooltip di strip bawah).
  - Fase 1.7C: HMR Window (default `On` + pita `#d97706` + badge countdown di topbar).
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama.

### Fase 1.7B — Economic News Markers (High Impact)

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/timeline/news.ts`, `src/timeline/TimelineTooltip.tsx`, `src/timeline/TimelineStrip.tsx`, `src/components/TimelineSettingsTab.tsx` (opsional `api/news.ts` / proxy Vite `/api/news`)
- **Ditambah/Diubah:**
  - Tambah tipe `NewsImpact`, `NewsImpactFilter`, `NewsCurrency`, `ALL_NEWS_CURRENCIES`, `EconomicNewsEvent`, serta field `newsEnabled`, `newsImpactFilter`, `newsCurrencies`, dan `newsEndpoint` di `TimelineSettings`.
  - Perbarui sanitasi dan default di `src/core/storage.ts` (`newsEnabled: true`, `newsImpactFilter: "high"`, `newsCurrencies: ["USD"]`, `newsEndpoint: ""`) dengan kompatibilitas mundur terhadap data `tsh_chart_v2_timeline` dari 1.7A.
  - Tambah `src/timeline/news.ts` dengan singleton fetch store + deduplikasi multi-pane, cache `localStorage` 30 menit (`tsh_chart_v2_news_cache`), timeout 8 detik, normalisasi payload JSON fleksibel (ISO offset DST-aware), filter currency/impact, dan clustering marker berdekatan.
  - Pisah tooltip sesi & news ke `src/timeline/TimelineTooltip.tsx` (mendukung multi-event per jam, `A`/`F`/`P`).
  - Perbarui `src/timeline/TimelineStrip.tsx` untuk menggambar tick vertikal `1px` di belakang label sesi dan titik marker di tepi atas (`#d97706` untuk High Impact, netral untuk Medium) dengan prioritas hit-test news saat hover.
  - Tambah kontrol `Economic News` (toggle, impact filter, currency buttons, `Proxy URL`, `Refresh`, dan status feed) di `src/components/TimelineSettingsTab.tsx`.
- **Keputusan Teknis:**
  - Default endpoint memakai `/api/news` (dapat dioverride via `VITE_NEWS_API_URL` atau field `Proxy URL`) agar tidak terikat satu platform hosting dan tidak mengubah `ChartCanvas.tsx`, `SettingsModal.tsx`, maupun `snapshot.ts`.
  - `TimelineTooltip.tsx` dipisah agar seluruh file tetap berada di bawah 500 baris.
- **Belum Selesai:**
  - Penyesuaian proxy produksi sesuai target hosting (Vercel `api/news.ts` atau Cloudflare Worker jika static-only).
  - Fase 1.7C: HMR Window (default `On` + pita `#d97706` + badge countdown di topbar).

### Fase 1.7C — HMR Window, Topbar Countdown & Hover Polish

- **File Dibuat/Berubah:** `src/core/types.ts`, `src/core/storage.ts`, `src/timeline/sessions.ts`, `src/timeline/hmr.ts`, `src/timeline/HmrBadge.tsx`, `src/timeline/TimelineTooltip.tsx`, `src/timeline/TimelineStrip.tsx`, `src/components/HmrSettingsSection.tsx`, `src/components/TimelineSettingsTab.tsx`
- **Ditambah/Diubah:**
  - Tambah konfigurasi HMR default `On` di `TimelineSettings` (`hmrEnabled`, `hmrNewsEnabled`, `hmrNewsBeforeMin: 15`, `hmrNewsAfterMin: 5`, `hmrRolloverEnabled`, `hmrWeekendEnabled`, `hmrCustomEnabled`, `hmrCustomLabel: "NY Open"`, `hmrCustomStart: "09:15"`, `hmrCustomEnd: "09:45"`, `hmrTopbarEnabled: true`) beserta sanitasi kompatibel mundur di `src/core/storage.ts`.
  - Export `getTzParts()` dan `zonedLocalToUtcSec()` dari `src/timeline/sessions.ts` untuk dipakai ulang tanpa duplikasi formatter IANA.
  - Tambah `src/timeline/hmr.ts` untuk kalkulasi & merge window HMR berbasis High Impact news + jadwal `America/New_York` DST-aware (rollover harian, weekend close/reopen, dan custom window) serta `getHmrCountdownState()`.
  - Tambah `src/timeline/HmrBadge.tsx` (countdown ringkas tanpa animasi kedip, muncul saat `< 15m` atau sedang aktif) untuk dipasang di sebelah dot `LIVE` topbar.
  - Perbarui `src/timeline/TimelineStrip.tsx` dan `src/timeline/TimelineTooltip.tsx` dengan arsiran diagonal `45deg` HMR, gutter kanan `HMR` saat aktif, footer `HMR window` di tooltip news, area tangkap hover news `+-12px`, ring fokus, dan `cursor-pointer`.
  - Pisah UI settings HMR ke `src/components/HmrSettingsSection.tsx` agar seluruh file tetap modular di bawah 500 baris.
- **Belum Selesai:**
  - Pemasangan `<HmrBadge />` ke topbar `src/App.tsx` (menunggu potongan file).
  - Update bagian `Status Terkini` di `CONTEXT.md` serta opsi pemecahan `src/data/binance.ts` dan `src/core/snapshot.ts` (>500 baris).
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama.

### Fase 1.7C — Selesai (Pemasangan `<HmrBadge />` di Topbar)

- **File Berubah:** `src/timeline/HmrBadge.tsx`, `src/App.tsx`
- **Ditambah/Diubah:**
  - Bungkus output `HmrBadge` sebagai cell hairline `data-header-cell` mandiri (`border-l border-(--tsh-border)`) agar tidak menyisakan divider kosong saat inactive dan tidak menggeser icon kanan.
  - Pasang `<HmrBadge />` tepat di sebelah kiri cell `LIVE` pada topbar `src/App.tsx`.
- **Keputusan Teknis:**
  - Menambahkan `data-tone="accent"` pada `data-header-text` badge; perlu verifikasi apakah `src/core/snapshot.ts` sudah memetakan tone tersebut saat capture `Full Workspace`.
- **Belum Selesai:**
  - Verifikasi mapping `data-tone="accent"` di `src/core/snapshot.ts` (jika warna badge di snapshot masih netral).
  - Opsional refactor pemecahan file >500 baris: `src/App.tsx` (700+ baris), `src/data/binance.ts`, dan `src/core/snapshot.ts`.
  - Fase 2: Ekspos `ChartContext` di `src/chart/ChartCanvas.tsx` untuk indikator terisolasi pertama.
