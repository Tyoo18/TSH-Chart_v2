# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini (Fase 1.3 Selesai — Fondasi Chart Kosongan Lengkap)

Seluruh fondasi workspace chart kosongan telah selesai: candlestick real-time multi-pane dengan Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), divider resizable dan swap/maximize pane, slot panel dockable (`L`, `R`, `B`) yang bisa di-resize untuk `DOM` dan `T&S`, pencarian pair modal (`Ctrl+K`), dropdown timeframe favorit, countdown close candle di skala harga kanan, readout OHLCV, serta persistensi penuh di `localStorage`.

### Struktur File Aktif

```text
src/
├── index.css               # Token --tsh-* & palet OBSIDIAN_DARK_THEME (#09090b canvas, #0c0c0e surface) & reset 100dvh
├── types.ts                # Kontrak tipe inti: Timeframe, CandleBar, LayoutPreset, DockPosition, WorkspaceState
├── storage.ts              # Persistensi workspace penuh ke localStorage (panes, splitRatios, panelDocks, favorites)
├── binance.ts              # REST fetchKlines(), fetchBinanceMarkets(), getSymbolSpec(), server clock sync & WS stream
├── SymbolSearchModal.tsx   # Modal pencarian pair Binance Futures (Ctrl+K), filter kategori, keyboard nav & favorit
├── LayoutPicker.tsx        # Snap Layout wireframe icon button & grid popover (1x1, 2x1, 1x2, 1+2, 2+1, 2x2)
├── ChartCanvas.tsx         # Wrapper Lightweight Charts v5, badge harga + countdown axis kanan, OHLCV HUD & lazy-load histori
├── MultiChartGrid.tsx      # Grid multi-chart dengan active pane focus, drag resize & swap/max pane
├── DockableWorkspace.tsx   # Slot panel dockable (left, right, bottom) dengan resize divider & swap untuk DOM/T&S
└── App.tsx                 # Topbar workspace, layout picker, toggle panel dock & koordinasi state
```

### Kontrak Tipe, Fungsi & Komponen Aktif

- **`src/types.ts`**
  - `Timeframe`: `'1m' | '5m' | '15m' | '1h' | '4h' | '1d'`
  - `ConnectionStatus`: `'connecting' | 'live' | 'reconnecting' | 'disconnected'`
  - `CandleBar`: `{ time: UTCTimestamp, open, high, low, close, volume }`
  - `SymbolSpec`, `BinanceMarketItem`, `LayoutPreset`, `DockPosition`, `WorkspaceState`

- **`src/storage.ts`**
  - `loadWorkspace()` / `saveWorkspace()` — persistensi penuh state workspace (`panes`, `splitRatios`, `panelDocks`, `favorites`) ke `localStorage`.

- **`src/binance.ts`**
  - `fetchKlines(symbol, timeframe, endTimeMs?, limit = 500): Promise<CandleBar[]>`
  - `fetchBinanceMarkets()` — mengambil daftar kontrak USDT-M Perpetual Binance Futures.
  - `getSymbolSpec()` — mengambil `tickSize` & `precision` dinamis dari `exchangeInfo` Binance.
  - `normalizeBars()` — menormalisasi array `CandleBar`.
  - `subscribeKlineStream()` & server clock sync + WebSocket watchdog.

- **`src/SymbolSearchModal.tsx`**
  - Modal pencarian seluruh pair USDT-M Perpetual Binance Futures (`Ctrl+K` / klik tombol pair di topbar) dengan filter kategori, keyboard navigation, dan pin favorit.

- **`src/LayoutPicker.tsx`**
  - Snap Layout wireframe icon button & grid popover untuk memilih preset `1x1`, `2x1`, `1x2`, `1+2`, `2+1`, dan `2x2`.

- **`src/ChartCanvas.tsx`**
  - Mengelola lifecycle `createChart` (candle monokrom `#e4e4e7`/`#52525b`, grid nonaktif, `attributionLogo: false`), `CandlestickSeries`, `ResizeObserver`, `tickSize` & `precision` dinamis via `getSymbolSpec()`, badge harga + countdown penutupan candle di skala harga kanan (`Math.max(latest.time, Math.floor(nowSec / tfSec) * tfSec)` + sinkronisasi clock server), OHLCV HUD mengikuti crosshair, auto gap-fill saat `visibilitychange` dan WebSocket `onReconnect`, `onStatusChange` via `useRef` agar tidak memicu loop reconnect, serta lazy-load histori (`range.from <= 25`).

- **`src/MultiChartGrid.tsx`**
  - Grid multi-chart dengan active pane focus, drag resize divider (`splitRatios`), serta tombol `SWAP` dan `MAX` pane.

- **`src/DockableWorkspace.tsx`**
  - Slot panel dockable (`left`, `right`, `bottom`) dengan resize divider dan swap urutan untuk calon panel `DOM` & `T&S`.

- **`src/App.tsx`**
  - Mengatur topbar workspace, layout picker, toggle panel dock, koordinasi state multi-pane, `SymbolSearchModal`, `MultiChartGrid`, dan `DockableWorkspace`.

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

- **Tema Dark Industrial (`OBSIDIAN_DARK_THEME`):** Token `--tsh-*` (`#09090b` canvas, `#0c0c0e` surface), satu warna aksen fungsional `#d97706`, candle monokrom `#e4e4e7`/`#52525b`, grid nonaktif, border tajam, dan kontras yang jelas.
- **Dilarang:** Efek neon glow, box-shadow/text-shadow dekoratif, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.
- **Layout:** Gunakan `100dvh` agar stabil di desktop maupun mobile tanpa scroll bocor.

### Standar Kode & Repo

- **Tailwind CSS v4 Canonical Syntax:** Wajib menggunakan shorthand kurung biasa untuk referensi CSS variable (contoh: `bg-(--tsh-canvas)`, `text-(--tsh-text-primary)`, `border-(--tsh-border)`). Dilarang menggunakan sintaks lama `bg-[var(--tsh-...)]` agar bebas warning `suggestCanonicalClasses`.
- **Ukuran Modul:** Jika satu file mulai melewati 500 baris, pecah berdasarkan tanggung jawab (data/logic, renderer, dan UI/settings) agar tetap modular (<300 baris per modul bila memungkinkan).
- **Kebersihan Kode:** Tulis kode yang ringkas dan mudah dibaca tanpa abstraksi atau dependensi yang tidak perlu, serta tanpa sisa `console.log` debug.
- **Tanpa Emoji:** Dilarang menggunakan emoji di dalam kode, komentar, teks UI, log, maupun pesan commit.
- **Conventional Commits:** Gunakan format ringkas (`feat:`, `fix:`, `refactor:`, `docs:`, dll.) tanpa emoji.

### Alur Update Dokumen Ini

Setiap selesai mengerjakan fitur, refactor, atau perbaikan bug, perbarui bagian **Status Terkini** dan tambahkan entri baru di **Log Progres** dengan format ringkas: `File Berubah`, `Ditambah/Diubah`, `Keputusan Teknis`, dan `Belum Selesai`.

## 4. Roadmap Bertahap

- [x] **Fase 1 — Base Chart MVP:** Candlestick real-time Binance Futures, lazy-load histori, dan switcher pair/timeframe.
- [x] **Fase 1.2 — Search Pair, Countdown & Workspace Storage:** Modal search semua pair Binance Futures, dropdown timeframe favorit, countdown close candle di skala harga kanan, dan penyimpanan state workspace otomatis ke `localStorage` (dengan schema siap multi-pane).
- [x] **Fase 1.3 — Multi-Chart Split View & Movable Panel Slots:** Pilihan layout split (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`), divider yang bisa di-drag untuk resize, swap/maximize pane, plus slot dockable (`L`, `R`, `B`) untuk calon panel `DOM` & `T&S`.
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
  - Tambah `SymbolSearchModal` (`Ctrl+K` / klik tombol pair di topbar) untuk mencari seluruh kontrak USDT-M Perpetual Binance Futures beserta kategori dan pin favorit (tanpa deretan tombol pair statis di topbar).
  - Ubah kontrol timeframe di topbar menjadi bar timeframe favorit + dropdown semua timeframe dengan fitur pin/unpin.
  - Perbaiki perhitungan countdown candle memakai `Math.max(latest.time, Math.floor(nowSec / tfSec) * tfSec)` + sinkronisasi clock server Binance dan watchdog WebSocket 12 detik agar timer tidak pernah stuck di `00:00`.
  - Tambah `src/storage.ts` (`loadWorkspace` / `saveWorkspace`) untuk menyimpan pair aktif, timeframe, dan daftar favorit ke `localStorage` dengan struktur siap multi-pane.
- **Keputusan Teknis:**
  - Mengadopsi sintaks kanonik Tailwind CSS v4 `(--tsh-*)` untuk seluruh utilitas CSS variable.

### Fase 1.3 — Snap Layout Grid, Multi-Chart Split View & Movable Panel Slots

- **File Dibuat/Berubah:** `src/LayoutPicker.tsx`, `src/MultiChartGrid.tsx`, `src/DockableWorkspace.tsx`, `src/ChartCanvas.tsx`, `src/types.ts`, `src/storage.ts`, `src/App.tsx`, `CONTEXT.md`
- **Ditambah/Diubah:**
  - Tambah `LayoutPicker` dengan ikon SVG wireframe bergaya Snap Layouts (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`).
  - Tambah `MultiChartGrid` dengan fokus pane aktif, drag-resize kolom/baris (`splitRatios`), `SWAP` antar-pane, dan `MAX` pane.
  - Tambah `DockableWorkspace` sebagai slot panel dockable (`left`, `right`, `bottom`) yang dapat di-resize dan ditukar urutannya untuk calon modul `DOM` dan `T&S`.
  - Perbaiki loop reconnect/flicker pada `ChartCanvas` dengan menyimpan callback `onStatusChange` ke dalam `useRef` sehingga tidak memicu ulang `useEffect` stream saat status berubah.
- **Belum Selesai:**
  - Fase 2: Ekspos `ChartContext` di `ChartCanvas.tsx` sebagai slot ekstensi untuk indikator terisolasi pertama.
