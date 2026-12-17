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
