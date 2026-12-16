# TSH-Chart v2 — Project Context & Architecture Rules

Dokumen ini menjadi sumber kebenaran utama (single source of truth) untuk struktur folder, kontrak tipe/fungsi, aturan arsitektur, standar UI/kode, serta log progres pengembangan **TSH-Chart v2**.

## 1. Status Terkini (Baseline MVP)

Aplikasi berada pada tahap **Base Chart MVP** (Fase 1 selesai): menampilkan candlestick real-time dari Binance Futures, pergantian pair dan timeframe, `tickSize` & `precision` dinamis, auto gap-fill saat tab kembali aktif atau WebSocket reconnect, readout OHLCV mengikuti crosshair, serta lazy-load histori saat chart digeser ke kiri.

### Struktur File Aktif

```text
src/
├── index.css          # Token --tsh-* & palet OBSIDIAN_DARK_THEME (#0c0e12 base, #d97706 accent) & reset layout 100dvh
├── types.ts           # Kontrak tipe inti: PairSymbol, Timeframe, ConnectionStatus, CandleBar
├── binance.ts         # REST fetchKlines(), getSymbolSpec(), normalizeBars() & WebSocket subscribeKlineStream() dengan auto-reconnect
├── ChartCanvas.tsx    # Wrapper Lightweight Charts v5, ResizeObserver, auto gap-fill, readout OHLCV & lazy-load histori
└── App.tsx            # Layout utama & topbar minimal (pair switcher, timeframe, status koneksi)
```

### Kontrak Tipe, Fungsi & Komponen Aktif

- **`src/types.ts`**
  - `PairSymbol`: `'XAUUSDT' | 'BTCUSDT' | 'ETHUSDT' | 'SOLUSDT'`
  - `Timeframe`: `'1m' | '5m' | '15m' | '1h' | '4h' | '1d'`
  - `ConnectionStatus`: `'connecting' | 'live' | 'reconnecting' | 'disconnected'`
  - `CandleBar`: `{ time: UTCTimestamp, open, high, low, close, volume }`

- **`src/binance.ts`**
  - `fetchKlines(symbol, timeframe, endTimeMs?, limit = 500): Promise<CandleBar[]>`
  - `getSymbolSpec()` — mengambil `tickSize` & `precision` dinamis dari `exchangeInfo` Binance.
  - `normalizeBars()` — menormalisasi array `CandleBar`.
  - `subscribeKlineStream(symbol, timeframe, onCandle, onStatus): () => void`

- **`src/ChartCanvas.tsx`**
  - Props: `{ symbol: PairSymbol, timeframe: Timeframe, onStatusChange: (status: ConnectionStatus) => void }`
  - Mengelola lifecycle `createChart` (candle monokrom `#e4e4e7`/`#52525b`, grid nonaktif, `attributionLogo: false`), `CandlestickSeries`, `ResizeObserver`, `tickSize` & `precision` dinamis via `getSymbolSpec()`, `subscribeVisibleLogicalRangeChange` (memicu fetch histori saat `range.from <= 25`), auto gap-fill saat `visibilitychange` dan WebSocket `onReconnect`, serta readout OHLCV di pojok kiri atas chart yang mengikuti crosshair.

- **`src/App.tsx`**
  - Mengatur state aktif `symbol`, `timeframe`, dan `status` koneksi serta merender topbar minimal dan `ChartCanvas`.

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

- **Tema Dark Industrial (`OBSIDIAN_DARK_THEME`):** Token `--tsh-*` dengan base `#0c0e12`, satu warna aksen fungsional `#d97706`, candle monokrom `#e4e4e7`/`#52525b`, grid nonaktif, border tajam, dan kontras yang jelas.
- **Dilarang:** Efek neon glow, box-shadow/text-shadow dekoratif, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.
- **Layout:** Gunakan `100dvh` agar stabil di desktop maupun mobile tanpa scroll bocor.

### Standar Kode & Repo

- **Ukuran Modul:** Jika satu file mulai melewati 500 baris, pecah berdasarkan tanggung jawab (data/logic, renderer, dan UI/settings) agar tetap modular (<300 baris per modul bila memungkinkan).
- **Kebersihan Kode:** Tulis kode yang ringkas dan mudah dibaca tanpa abstraksi atau dependensi yang tidak perlu, serta tanpa sisa `console.log` debug.
- **Tanpa Emoji:** Dilarang menggunakan emoji di dalam kode, komentar, teks UI, log, maupun pesan commit.
- **Conventional Commits:** Gunakan format ringkas (`feat:`, `fix:`, `refactor:`, `docs:`, dll.) tanpa emoji.

### Alur Update Dokumen Ini

Setiap selesai mengerjakan fitur, refactor, atau perbaikan bug, perbarui bagian **Status Terkini** dan tambahkan entri baru di **Log Progres** dengan format ringkas: `File Berubah`, `Ditambah/Diubah`, `Keputusan Teknis`, dan `Belum Selesai`.

## 4. Roadmap Bertahap

- [x] **Fase 1 — Base Chart MVP:** Candlestick real-time Binance Futures, lazy-load histori, dan switcher pair/timeframe.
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
