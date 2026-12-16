# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini (Fase 1.4 — Penyempurnaan Header v1 & Snapshot Full WS)

Workspace multi-pane telah memiliki header ramping `32px` (`h-8`), tombol Fullscreen, serta fitur Snapshot (`Chart Only` khusus mode `1x1` dan `Full Workspace` dengan opsi `Save .png` & `Copy`). Saat ini sedang dilakukan penyelarasan styling header 1:1 dengan TSH-Chart v1 serta perbaikan render elemen lengkap pada Snapshot Full Workspace.

### Struktur File Aktif

```text
src/
├── index.css               # Token --tsh-* & palet OBSIDIAN_DARK_THEME (#09090b canvas, #0c0c0e surface) & reset 100dvh
├── types.ts                # Kontrak tipe inti: Timeframe, CandleBar, LayoutPreset, DockPosition, WorkspaceState
├── storage.ts              # Persistensi workspace penuh ke localStorage (panes, splitRatios, panelDocks, favorites)
├── binance.ts              # REST fetchKlines(), fetchBinanceMarkets(), getSymbolSpec(), server clock sync & WS stream
├── snapshot.ts             # Komposisi offscreen canvas untuk capture Chart Only dan Full Workspace (.png & clipboard)
├── SnapshotPopover.tsx     # Popover Snapshot (Chart Only vs Full Workspace, Save .png & Copy)
├── SymbolSearchModal.tsx   # Modal pencarian pair Binance Futures (Ctrl+K), filter kategori, keyboard nav & favorit
├── LayoutPicker.tsx        # Snap Layout wireframe icon button & grid popover (1x1, 2x1, 1x2, 1+2, 2+1, 2x2)
├── ChartCanvas.tsx         # Wrapper Lightweight Charts v5, badge harga + countdown, free 2D pan, axis reset & jump-to-present
├── MultiChartGrid.tsx      # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
├── DockableWorkspace.tsx   # Slot panel dockable (left, right, bottom) dengan resize divider & swap untuk DOM/T&S
└── App.tsx                 # Topbar slim v1, layout picker, snapshot, fullscreen, toggle panel dock & koordinasi state
```

### Kontrak Tipe, Fungsi & Komponen Aktif

- **`src/types.ts`**
  - `Timeframe`: `'1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d'`
  - `ConnectionStatus`: `'connecting' | 'live' | 'reconnecting' | 'disconnected'`
  - `LayoutPreset`: `'1x1' | '2x1' | '1x2' | '1+2' | '2+1' | '2x2'`
  - `DockPosition`: `'left' | 'right' | 'bottom'`, `DockPanelId`: `'dom' | 'ts'`
  - `CandleBar`, `SymbolSpec`, `BinanceMarketItem`, `ChartPaneConfig`, `PanelDockConfig`, `WorkspaceState`

- **`src/storage.ts`**
  - `loadWorkspace()` / `saveWorkspace()` — persistensi dan sanitasi `panes`, `layout`, `activePaneId`, `splitRatios`, `panelDocks`, `favoriteSymbols`, dan `favoriteTimeframes` ke `localStorage`.

- **`src/binance.ts`**
  - `fetchKlines()`, `fetchBinanceMarkets()`, `getSymbolSpec()`, `normalizeBars()`, `getServerNowMs()`, dan `subscribeKlineStream()` dengan auto-reconnect + watchdog 12 detik.

- **`src/snapshot.ts` & `src/SnapshotPopover.tsx`**
  - `captureChartOnly()`, `captureFullWorkspace()`, `downloadPngBlob()`, `copyPngBlobToClipboard()`, serta UI popover snapshot di header (`Chart Only` khusus mode `1x1` dan `Full Workspace`).

- **`src/ChartCanvas.tsx`**
  - Mengelola instance `createChart`, `CandlestickSeries`, `ResizeObserver`, badge harga + countdown di skala harga kanan, OHLCV HUD, free 2D pan (melepas `autoScale` saat drag vertikal), axis double-click reset (sumbu harga kanan untuk `autoScale`, sumbu tanggal bawah untuk reset `barSpacing` & real-time), tombol `Jump to Present` (`>>`), auto gap-fill, dan lazy-load histori.

- **`src/MultiChartGrid.tsx` & `src/LayoutPicker.tsx`**
  - Mengatur tampilan grid 1 sampai 4 pane dengan fokus pane aktif, drag-resize kolom/baris (`splitRatios`), `SWAP`, dan `MAX` pane.

- **`src/DockableWorkspace.tsx`**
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

- **Tema Dark Industrial (`OBSIDIAN_DARK_THEME`):** Token `--tsh-*` (`#09090b` canvas, `#0c0c0e` surface), satu warna aksen fungsional `#d97706`, candle monokrom `#e4e4e7`/`#52525b`, grid default nonaktif, border tajam, dan kontras yang jelas.
- **v1 Slim & Borderless Chrome:** Styling topbar mengacu 1:1 pada TSH-Chart v1 (`h-8` / `32px`, tanpa border kotak 4 sisi antar-tombol, pemisah garis vertikal tipis `1px` dengan `w-px h-3.5 bg-(--tsh-border)`, hover flat halus, serta pola warna/tipografi/spacing yang identik sebagai acuan komponen UI berikutnya).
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
- [ ] **Fase 1.4 — v1 Slim Borderless Header, Fullscreen & Snapshot Popover:** Header ramping ala v1 (`h-8`), tombol fullscreen, serta popover Snapshot (`Chart Only` khusus mode `1x1` dan `Full Workspace`, masing-masing dengan opsi `Save .png` dan `Copy`). _(Sedang polish parity styling header v1 & kelengkapan elemen snapshot Full Workspace)._
- [ ] **Fase 1.5 — Right-Click Context Menu & Chart Settings Modal (Port v1):** Menu klik kanan pada kanvas chart ala TradingView (Reset View, Auto-Scale, Copy Price, Snapshot, Settings) serta modal Chart Settings dengan tab `Symbol`, `Scales and lines`, `Canvas`, dan `UI Theme` (port dari v1, tersimpan di `localStorage`).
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

### Fase 1.4 — v1 Slim Borderless Header, Fullscreen & Snapshot Popover (WIP Polish)

- **File Dibuat/Berubah:** `src/snapshot.ts`, `src/SnapshotPopover.tsx`, `src/LayoutPicker.tsx`, `src/ChartCanvas.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Rampingkan topbar ke `h-8` (`32px`) tanpa border kotak antar-tombol, menggunakan garis vertikal tipis `1px` dan hover flat ala v1.
  - Tambah tombol toggle Fullscreen di header kanan.
  - Tambah `src/snapshot.ts` dan `src/SnapshotPopover.tsx` dengan opsi `Chart Only` (aktif khusus mode `1x1`) dan `Full Workspace`, masing-masing mendukung `Save .png` dan `Copy` ke clipboard.
  - Tambah aturan pengiriman kode & pengecekan context window di `CONTEXT.md`.
- **Belum Selesai:**
  - Menyamakan styling header 1:1 dengan contekan kode header TSH-Chart v1.
  - Melengkapi render kontrol header, tombol-tombol topbar, dan header dock panel pada hasil Snapshot Full Workspace.
  - Fase 1.5: Right-click context menu pada kanvas chart dan modal Chart Settings (port dari v1).
  - Fase 2: Ekspos `ChartContext` di `ChartCanvas.tsx` untuk indikator terisolasi pertama.
