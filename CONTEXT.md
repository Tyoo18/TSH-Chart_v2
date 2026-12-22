# TSH-Chart v2 — Project Context

Dokumen ini adalah **single source of truth operasional** untuk melanjutkan development TSH-Chart v2. Simpan hanya kondisi terkini, aturan yang wajib dipatuhi, keputusan teknis penting, masalah yang masih terbuka, dan prioritas berikutnya. Riwayat implementasi detail berada di [`CHANGELOG.md`](./CHANGELOG.md).

## 1. Project Overview

- **Project:** TSH-Chart v2 — terminal charting untuk Binance USDT-M Perpetual Futures.
- **Stack utama:** React, TypeScript, Lightweight Charts v5, Tailwind CSS v4, browser storage (localStorage + IndexedDB), Binance REST/WebSocket.
- **Arah arsitektur:** chart multi-pane, indikator modular, shared orderflow data layer, dockable panels, tema `Obsidian Dark` dan `Paper Light`.
- **Fase aktif:** Fase 3 — Tick & Orderflow Indicators.

## 2. Status Terkini

### Selesai / Sudah Diimplementasikan

- **Fondasi terminal:** multi-chart layout, chart navigation, topbar, symbol/timeframe picker, Settings, Snapshot, fullscreen, context menu.
- **Live panels:** L2 DOM dan Time & Sales (T&S), dock `left` / `right` / `bottom`.
- **Timeline:** sesi ASIA/LDN/NY DST-aware, Economic News, dan HMR.
- **Fase 2:** `ChartContext`, registry/menu Indicators, Big Trades, CVD, Absorption Detector, termasuk shared 1m bucket store, incremental processing, merge Holding, dan marker pin-extend.
- **Footprint 3A–3D:** core/data, renderer/primitives, settings/registry, stacked imbalance zones, FP TABLE, responsive dock, layer toggles, dan Candle Spine di tengah `Bid x Ask`.
- **Footprint hardening:** WebSocket guard/watchdog, cache flush rollback, candle race protection, rollover tail-resync, serta penanganan batas backfill Binance `-4166`.
- **Volume Profile 3E.1–3E.3:** core/data, renderer/primitive, settings, dan registry sudah diimplementasikan.

### Belum Terverifikasi / Sedang Berjalan

- Build/typecheck dan verifikasi visual menyeluruh setelah integrasi Footprint Candle Spine dan Volume Profile.
- Verifikasi Candle Spine pada `Bar` dock L/R/B (lebar sempit dan lebar) serta `Matrix` dock B, tema `Obsidian Dark` dan `Paper Light`.
- Verifikasi Volume Profile untuk `Daily` / `Session`, `right_edge`, `until_touched`, dan data `kline_est` di luar jangkauan tick lokal.
- `3E.4` — `Weekly` / `Monthly`, IndexedDB Daily Rollup Cache 30–90 hari, dan opsi estimasi Delta dari kline — belum dikerjakan.

Status implementasi tidak otomatis berarti sudah lolos verifikasi visual atau build. Pertahankan label tersebut sampai benar-benar diuji.

## 3. Arsitektur & Keputusan Teknis Penting

### Indicator Isolation

1. Satu indikator = satu modul mandiri di `src/indicators/<indicator>/`.
2. Jangan membuat satu `ISeriesPrimitive` raksasa untuk banyak indikator.
3. `ChartCanvas.tsx` harus tetap agnostik terhadap logika indikator. Integrasi dilakukan melalui `ChartContext` dan `attachChartPrimitive()`.
4. Menghapus/menonaktifkan satu indikator tidak boleh merusak logika atau koordinat render indikator lain.

### Shared Orderflow Data

- `orderflowFeedCoordinator.ts` menyediakan singleton ref-counted `acquireOrderflowFeed()` per symbol: satu WS `@aggTrade` dan satu antrean REST backfill bersama.
- Bucket 1m disimpan di IndexedDB `tsh_chart_v2_orderflow_buckets` dengan retensi rolling 7 hari.
- Footprint dan Volume Profile harus menggunakan shared feed/store; jangan menambah WS atau REST `@aggTrade` paralel tanpa alasan dan desain koordinasi yang jelas.
- Lifecycle coordinator berbasis symbol dipisahkan dari klines yang dapat bergantung pada `[symbol, timeframe]`, agar pergantian timeframe tidak memutus feed.
- Binance `/aggTrades` memiliki batas histori sekitar 48 jam. Error `400 / -4166` diperlakukan sebagai batas histori, bukan kegagalan koneksi; jangan mengubah status koneksi utama menjadi `OFFLINE` hanya karena batas backfill.
- **Batas operasional sementara:** hindari menjalankan Big Trades dan Footprint bersamaan pada chart yang sama sampai cold-start rate-limit hardening menyatukan/menata antrean backfill keduanya.

### Footprint — Keputusan UI/Rendering

- Mode `Delta` pada FP TABLE tidak ikut diubah oleh implementasi Candle Spine.
- Candle Spine menggunakan `colors.candleUp` / `colors.candleDown` dari tema aktif.
- Marker `close` menggunakan `--tsh-text-primary` untuk menjaga kontras pada candle bullish/bearish dan menghindari konflik visual dengan highlight POC.
- Di mode `Bar`, padding vertikal berada pada cell teks agar spine dan heatmap tersambung mulus antar-row.
- Detail implementasi dan file terkait tercatat di `CHANGELOG.md`.

### Volume Profile — Keputusan Data/Visual

- Tier 1: tick data dari shared 1m bucket store (retensi 7 hari).
- Tier 2: kline fallback untuk histori di luar data tick; sumber estimasi harus tetap dibedakan dari data tick (`tick` / `est` / `mix`). Jangan mengarang Delta dari kline.
- `delta` mode tidak menampilkan VA/POC/VAH/VAL; periode estimasi perlu memberi penanda bahwa Delta tidak tersedia.
- `Day Anchor` default sementara `UTC 00:00`; `Previous Levels` default sementara `Current Period`; `Profile Mode` default `Vol + Delta`.

## 4. Standar UI, Kode & Kolaborasi

### UI / Visual

- Gunakan token tema `--tsh-*` dan dukung `Obsidian Dark` serta `Paper Light`.
- Gaya visual: dark industrial, hairline/border tajam, hierarchy tipografi jelas, kontras data yang baik.
- Hindari neon glow, decorative shadow, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.
- Layout viewport menggunakan `100dvh` untuk menghindari scroll bocor.

### Kode

- Tailwind CSS v4: gunakan canonical CSS-variable shorthand seperti `bg-(--tsh-canvas)`, `text-(--tsh-text-primary)`, `border-(--tsh-border)`. Hindari `bg-[var(--tsh-...)]`.
- Jaga modul ringkas, single-responsibility, tanpa abstraksi/dependensi yang tidak perlu dan tanpa sisa `console.log`.
- Tidak menggunakan emoji di kode, komentar, UI, log, atau commit message.
- Gunakan Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, dan sejenisnya).
- Jika file melebihi 500 baris, pertimbangkan pemecahan berdasarkan tanggung jawab; target ideal di bawah 300 baris bila masuk akal.

### Pengiriman Kode

- Full file untuk file baru dan file lama di bawah 500 baris.
- Untuk file lama di atas 500 baris, berikan blok perubahan lengkap beserta lokasi penempatannya, bukan potongan kecil yang terpisah-pisah.
- Jika isi file yang akan diedit tidak tersedia di context, minta file/area relevan terlebih dahulu. Jangan menebak isi file.
- Saat diminta mengedit file, periksa sumber aktual sebelum membuat perubahan dan pertahankan bagian yang tidak terkait.

## 5. Struktur Modul Penting

```text
src/
├── core/                 # Global types, theme, storage, snapshot
├── data/                 # Binance adapters, shared orderflow bucket/store/feed
├── chart/                # Chart engine, multi-chart, ChartContext
├── indicators/
│   ├── big-trades/       # Big Trades
│   ├── cvd/              # CVD
│   ├── absorption/       # Absorption Detector
│   ├── footprint/        # Footprint engine/feed/renderer/settings
│   └── volume-profile/   # Volume Profile engine/feed/renderer/settings
├── panels/
│   ├── dom/              # L2 DOM
│   ├── ts/               # Time & Sales
│   └── footprint/        # FP TABLE dock panel
├── timeline/             # Sessions, news, HMR
└── components/           # App-level UI, modal, popover
```

File rujukan utama:

- `src/chart/ChartContext.tsx` — kontrak context chart dan primitive attachment.
- `src/data/orderflowFeedCoordinator.ts` — shared live feed dan REST backfill.
- `src/data/orderflowBucketStore.ts` — IndexedDB bucket 1m.
- `src/indicators/registry.ts` — katalog indikator.
- `src/indicators/footprint/` — implementasi Footprint.
- `src/indicators/volume-profile/` — implementasi Volume Profile.
- `src/panels/footprint/FootprintTablePanel.tsx` — FP TABLE dan Candle Spine.

## 6. Known Issues & Todo

### Prioritas Berikutnya

1. Jalankan build/typecheck dan perbaiki error yang benar-benar muncul dari kondisi source terkini.
2. Verifikasi visual FP TABLE Candle Spine: `Bar` dock L/R/B (sempit/lebar) dan `Matrix` dock B, pada kedua tema.
3. Verifikasi Volume Profile 3E.1–3E.3: `Daily` / `Session`, developing anchor `right_edge`, previous levels `until_touched`, dan fallback `kline_est`.
4. Setelah verifikasi, putuskan apakah `3E.4` (`Weekly` / `Monthly` + rollup cache 30–90 hari) memang diperlukan.

### Technical Debt / Tindak Lanjut

- Cold-start rate-limit hardening untuk REST `/aggTrades`: koordinasi antrean `useBigTradesFeed.ts` dan `orderflowFeedCoordinator.ts`, batasi auto-backfill saat cache kosong, hormati `Retry-After`, auto-stop saat HTTP `418`, dan pisahkan error backfill indikator dari status `OFFLINE` topbar.
- Refactor bertahap file besar, terutama `src/panels/footprint/FootprintTablePanel.tsx`, `src/indicators/footprint/FootprintRenderer.tsx`, `footprintMath.ts`, `footprintPrimitive.ts`, `src/data/orderflowFeedCoordinator.ts`, `src/chart/ChartCanvas.tsx`, dan `src/core/snapshot.ts`.
- Periksa header L2 DOM yang wrap pada panel sempit.
- Cleanup duplikat `interface CandleBar` di `src/core/types.ts` jika masih ada setelah memeriksa source.
- Evaluasi lazy-load klines lebih tua dari `PRIMARY_BAR_LIMIT` pada `useAbsorptionFeed.ts`.
- Evaluasi perluasan Kline Fallback Volume Profile untuk rentang 2–7 hari yang tidak memiliki tick lokal dan tidak dapat di-backfill karena batas `-4166`.
- Sesuaikan deployment proxy `/api/news` dengan target hosting (Vercel / Cloudflare Worker).
- Evaluasi integrasi `useCvdFeedMeta` di `CvdSettings.tsx` dan reset Session DST-aware pada CVD.

## 7. Aturan Pemeliharaan Dokumen

- Setelah fitur, refactor, atau bug fix selesai, perbarui **Status Terkini**, **Known Issues & Todo**, dan keputusan teknis yang masih relevan di dokumen ini.
- Tambahkan detail implementasi dan milestone ke `CHANGELOG.md`; jangan menumpuk seluruh riwayat di `CONTEXT.md`.
- Hapus todo dari daftar aktif setelah selesai, lalu pindahkan ringkasan penyelesaiannya ke changelog.
- Jangan tandai fitur sebagai verified sebelum build/typecheck atau verifikasi yang relevan benar-benar dilakukan.
