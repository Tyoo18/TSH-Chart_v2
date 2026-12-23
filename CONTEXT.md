# **TSH-Chart v2 — Project Context**

Dokumen ini merupakan **single source of truth operasional** untuk melanjutkan development TSH-Chart v2.

Fokus dokumen:

- Kondisi dan progres project terkini.
- Arsitektur serta keputusan teknis yang wajib dipertahankan.
- Standar UI, kode, dan kolaborasi.
- TODO aktif, technical debt, dan prioritas berikutnya.

Riwayat implementasi detail disimpan di `CHANGELOG.md`.

## **1. Project Overview**

- **Project:** TSH-Chart v2 — terminal charting untuk Binance USDT-M Perpetual Futures.
- **Stack:** React, TypeScript, Lightweight Charts v5, Tailwind CSS v4, localStorage, IndexedDB, Binance REST/WebSocket.
- **Arsitektur:** multi-pane chart, modular indicators, shared orderflow data layer, modular drawing tools, dockable panels.
- **Themes:** `Obsidian Dark` dan `Paper Light`.
- **Fase aktif:** Fase 3 (verifikasi), verifikasi sisa Snapshot (`Chart Only` / `Paper Light`), 4B (verifikasi), & 4C (parkir sebagai usable).
- **Fase berikutnya:** Fase 5 (Absorption Zone Rail & Proximity); Fase 4D (Paper Trade & Auto-Journal) opsional/parkir.

## **2. Status Implementasi**

### **2.1 Selesai / Sudah Diimplementasikan**

**Terminal Foundation**

- Multi-chart layout dan chart navigation.
- Topbar, symbol/timeframe picker, Settings.
- Snapshot, fullscreen, dan context menu.
- L2 DOM dan Time & Sales (T&S), dengan dock `left`, `right`, dan `bottom`.
- Timeline sesi ASIA/LDN/NY DST-aware, Economic News, dan HMR.

**Fase 2 — Indicators**

- `ChartContext` dan Indicators registry/menu.
- Big Trades.
- CVD.
- Absorption Detector.
- Shared 1m bucket store dan incremental processing.
- Holding merge dan marker pin-extend.

**Fase 3 — Footprint**

- Footprint 3A–3D: core/data, renderer/primitives, settings/registry.
- Stacked imbalance zones.
- FP TABLE dan responsive dock.
- Layer toggles.
- Candle Spine di tengah `Bid x Ask`.
- WebSocket guard/watchdog.
- Cache flush rollback.
- Candle race protection.
- Rollover tail-resync.
- Penanganan batas histori backfill Binance `-4166`.

**Volume Profile**

- 3E.1–3E.3: core/data, renderer/primitive, settings, dan registry.

**Fase 4 — Drawing Tools**

- 4A — Drawing Core + 4 Basic Tools (`Trendline`, `Horizontal Ray`, `Ray`, `Rectangle`) dan 4A Polish (Rectangle 8-handle, Redo, Duplicate, Copy/Paste, `Shift` angle/square/ortho lock, toggle icon-only `w-9` di kiri logo `TSH-Chart`). Build/typecheck, visual `Obsidian Dark`/`Paper Light`, dan interaksi multi-pane sudah terverifikasi.

### **2.2 Belum Terverifikasi**

Implementasi berikut belum boleh dianggap selesai sepenuhnya sebelum pengujian terkait dilakukan:

- Build dan TypeScript typecheck setelah integrasi Footprint Candle Spine dan Volume Profile.
- Verifikasi visual Candle Spine pada seluruh konfigurasi dock dan tema.
- Verifikasi Volume Profile untuk Daily/Session, developing anchor, previous levels, dan kline fallback.
- Validasi perilaku data tick dan estimasi pada rentang histori yang berbeda.
- Fase 4B — Measure & Position Tools (`Fib Retracement`, `Price Range`, `Long/Short Position`, inline `PositionRiskBar`): menunggu `tsc --noEmit && npm run build` dan verifikasi visual/interaksi (`Obsidian Dark` & `Paper Light`).
- Fase 4C — Orderflow Drawing (`FRVP`, `AVP`, `ProfileControlBar`, `src/drawings/profile/`): visual `FRVP`/`AVP` di `Obsidian Dark` sudah jalan & diparkir sebagai usable; polish minor (tag `FRVP tick` nabrak OHLC legend), cek `Paper Light`, `Price Range`, dan konfirmasi build ditunda.
- Fix Snapshot (rail kiri `DrawingToolbar`, `<svg>` dock, overlay teks indikator): `Full Workspace` `Obsidian Dark` 2x1 sudah terverifikasi visual; tersisa cek `Chart Only`, `Paper Light`, dan konfirmasi `tsc --noEmit && npm run build`.

### **2.3 Belum Diimplementasikan**

- **3E.4 — Volume Profile Extension:** Weekly/Monthly, IndexedDB Daily Rollup Cache 30–90 hari, dan opsi estimasi Delta dari kline. Diparkir sementara.
- **Fase 4D — Paper Trade & Journal:** opsional / belum mulai implementasi.
- **Fase 5 — Absorption Zone Rail & Proximity:** belum mulai implementasi (detail rencana di `6.2`).
- **Fase 6 — Multi-Exchange Adapter:** opsional / parkir.

Status implementasi tidak otomatis berarti sudah lolos build atau verifikasi visual.

## **3. Arsitektur & Keputusan Teknis**

### **3.1 Indicator Isolation**

1. Satu indikator harus menjadi modul mandiri di `src/indicators/<indicator>/`.
2. Jangan membuat satu `ISeriesPrimitive` raksasa untuk menangani banyak indikator.
3. `ChartCanvas.tsx` harus tetap agnostik terhadap logika indikator.
4. Integrasi indikator dilakukan melalui `ChartContext` dan `attachChartPrimitive()`.
5. Menghapus atau menonaktifkan satu indikator tidak boleh merusak logika maupun koordinat render indikator lain.

### **3.2 Shared Orderflow Data**

- `orderflowFeedCoordinator.ts` menyediakan singleton ref-counted `acquireOrderflowFeed()` per symbol.
- Setiap symbol menggunakan satu WebSocket `@aggTrade` dan satu antrean REST backfill bersama.
- Bucket 1m disimpan di IndexedDB `tsh_chart_v2_orderflow_buckets` dengan rolling retention 7 hari.
- Footprint dan Volume Profile wajib menggunakan shared feed/store.
- FRVP dan AVP nantinya juga wajib menggunakan shared feed/store.
- Jangan menambahkan WebSocket atau REST `@aggTrade` paralel tanpa alasan dan desain koordinasi yang jelas.
- Lifecycle coordinator berbasis symbol harus dipisahkan dari klines yang dapat bergantung pada `[symbol, timeframe]`. Pergantian timeframe tidak boleh memutus feed.

**Binance History Limitation**

- Binance `/aggTrades` memiliki batas histori sekitar 48 jam.
- Error `400 / -4166` harus diperlakukan sebagai batas histori, bukan kegagalan koneksi.
- Error backfill tidak boleh mengubah status koneksi utama menjadi `OFFLINE`.

**Batas operasional sementara:**

- Hindari menjalankan Big Trades dan Footprint bersamaan pada chart yang sama sampai cold-start rate-limit hardening selesai.

### **3.3 Footprint — UI & Rendering**

- Mode `Delta` pada FP TABLE tidak ikut diubah oleh implementasi Candle Spine.
- Candle Spine menggunakan `colors.candleUp` dan `colors.candleDown` dari tema aktif.
- Marker `close` menggunakan `--tsh-text-primary` agar tetap kontras pada candle bullish/bearish dan tidak berkonflik dengan highlight POC.
- Pada mode `Bar`, padding vertikal berada di cell teks agar spine dan heatmap tersambung mulus antar-row.
- Detail implementasi tersimpan di `CHANGELOG.md`.

### **3.4 Volume Profile — Data & Visual**

**Data source priority:**

1. Tick data dari shared 1m bucket store dengan retensi 7 hari.
2. Kline fallback untuk histori di luar data tick.

Ketentuan:

- Sumber data harus dibedakan: `tick`, `est`, atau `mix`.
- Jangan mengarang Delta dari kline.
- Mode `delta` tidak menampilkan VA/POC/VAH/VAL.
- Periode estimasi harus memberi penanda bahwa Delta tidak tersedia.

**Default sementara:**

- `Day Anchor`: `UTC 00:00`.
- `Previous Levels`: `Current Period`.
- `Profile Mode`: `Vol + Delta`.

### **3.5 Drawing Tools — Keputusan Arsitektur Fase 4**

**Module isolation**

- Semua drawing tool ditempatkan di `src/drawings/`, terpisah dari `src/indicators/`.
- Integrasi menggunakan `ChartContext` dan `attachChartPrimitive()`.
- `ChartCanvas.tsx` tetap agnostik terhadap drawing logic.

**Toolbar**

- Left vertical rail tradisional dengan lebar `36px` (`w-9`).
- Posisi di tepi paling kiri layar, di luar `DockableWorkspace` sisi `left`, agar tidak bertabrakan dengan DOM/T&S/FP.
- Menggunakan token `--tsh-*` dengan gaya hairline sharp industrial.
- Toggle show/hide berbentuk tombol icon-only `w-9` di tepi paling kiri `<header>` (sebelah kiri logo `TSH-Chart`), sejajar dengan rail kiri `w-9`, dan tersimpan di localStorage.
- Hanya tampilkan tool yang sudah aktif; jangan menampilkan tombol tool yang belum berfungsi.

**Persistence & Synchronization**

- Storage key: `tsh_chart_v2_drawings`.
- Struktur utama berbasis `bySymbol[symbol]`.
- Simpan juga `toolbarVisible`, `magnetEnabled`, dan `defaultRiskUsd` (default `$100`).
- Pair berbeda harus terpisah otomatis.
- Multi-pane dengan pair sama harus sync real-time melalui `useSyncExternalStore`.
- Mengganti pair di satu pane tidak boleh mencampur atau menimpa drawing pair sebelumnya.
- State interaksi seperti selection, hover node, dan preview tetap terisolasi per `paneId`.
- Opsi toggle Sync per pane dapat ditambahkan belakangan jika diperlukan.

**Interaction & Coordinates**

- Kunci sementara scroll/zoom chart saat drawing sedang di-drag.
- Gunakan fallback ekstrapolasi koordinat X melewati candle live, mengikuti pola `src/timeline/timeCoord.ts`.
- Magnet OHLC bersifat opsional.
- Setelah selesai menggambar 1 shape, tool otomatis kembali ke mode `select` dan shape baru langsung terpilih.
- `activeTool` bersifat global lintas pane; Undo/Redo stack di-scope per `symbol` (maks 50 aksi, redo stack terhapus saat ada mutasi baru, klik tanpa perubahan koordinat diabaikan).
- Rectangle menggunakan 8 handle (4 sudut + 4 sisi tengah; midpoint otomatis disembunyikan saat rentang sisi `< 22px`).
- Measure & Position (4B): `long_position`/`short_position` menyimpan `points: [entryLeft, targetRight, stopRight]` + optional `riskUsd`, memakai 4 handle (`entry`, `tp`, `sl`, `right`) dengan guard anti-crossing/anti-negatif dan placement 1-klik R:R 1:2 selebar 24 bar; `Shift` pada Fib/Price Range hanya bypass magnet tanpa angle snap paksa.
- Shortcut QoL pada pane aktif (diabaikan saat fokus di input/textarea/select/contentEditable): `Esc`, `Delete`, `Backspace`, `Ctrl+Z`, `Ctrl+Shift+Z` / `Ctrl+Y`, `Ctrl+D`, `Ctrl+C` (internal clipboard, skip jika ada seleksi teks), `Ctrl+V` (khusus symbol sama dengan cascading offset), serta modifier `Shift` (angle snap 45° untuk `Trendline`/`Ray`, rasio 1:1 untuk `Rectangle`, lock sumbu dominan saat drag body).

**FRVP & AVP**

- Menggunakan ulang kalkulasi `vpMath` (`buildPeriodProfile`) dan shared feed `acquireOrderflowFeed()` tanpa menambah stream WS/REST `@aggTrade`.
- Fallback `kline_est` untuk rentang di luar data tick lokal memakai `fetchKlines()` dengan cache in-memory + range merging di `src/drawings/profile/profileData.ts` (belum ada store klines global lintas modul).
- `FRVP`: 2-klik, mode `vol_delta` / `volume` / `delta`, sisi `left` / `right`, tanpa fabrikasi Delta pada `kline_est`.
- `AVP`: 1-klik, sisi `left` / `right` menempel tepi viewport, 7 warna kustom (`AvpStyle`) + `Reset`, tanpa Delta palsu pada `kline_est`.
- Dirender oleh `ProfilePrimitive` terpisah dari `DrawingsPrimitive`; `ChartCanvas.tsx` tetap agnostik.

**Paper Trade & Journal**

- Implementasi diposisikan pada tahap akhir Fase 4.
- Tracking virtual PnL dilakukan secara client-side.
- Tidak perlu broker engine penuh seperti funding fee, partial fill, atau liquidation.

## **4. Standar UI, Kode & Kolaborasi**

### **4.1 UI / Visual**

- Gunakan design token `--tsh-*`.
- Wajib mendukung `Obsidian Dark` dan `Paper Light`.
- Arah visual: dark industrial, hairline/sharp border, hierarchy tipografi jelas, dan kontras data yang baik.
- Hindari neon glow, decorative shadow, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.
- Layout viewport menggunakan `100dvh` untuk mencegah scroll bocor.

### **4.2 Coding Standards**

- Tailwind CSS v4 menggunakan canonical CSS-variable shorthand:
  - `bg-(--tsh-canvas)`
  - `text-(--tsh-text-primary)`
  - `border-(--tsh-border)`
- Hindari format `bg-[var(--tsh-...)]`.
- Terapkan single-responsibility dan DRY tanpa abstraksi atau dependency yang tidak diperlukan.
- Jangan meninggalkan `console.log` yang tidak diperlukan.
- Tidak menggunakan emoji di kode, komentar, UI, log, atau commit message.
- Gunakan Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, dan sejenisnya).
- Jika file melebihi 500 baris, evaluasi pemecahan berdasarkan tanggung jawab. Target ideal di bawah 300 baris jika masuk akal.

### **4.3 Code Delivery**

- File baru dan file lama di bawah 500 baris: berikan full file.
- File lama di atas 500 baris: berikan blok perubahan lengkap beserta lokasi penempatannya, bukan potongan kecil yang terpisah.
- Jika source file tidak tersedia, minta file atau area relevan terlebih dahulu.
- Jangan menebak isi file.
- Selalu periksa source aktual sebelum mengedit.
- Pertahankan bagian yang tidak berkaitan dengan perubahan.

## 5. Struktur Modul Penting

```text
src/
├── core/                 # Global types, theme, storage, snapshot
├── data/                 # Binance adapters, shared orderflow bucket/store/feed
├── chart/                # Chart engine, multi-chart, ChartContext
├── drawings/             # Fase 4: drawing store, geometry, measure, primitive, toolbar, icons, profile/ (FRVP/AVP)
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

| File                                           | Tanggung jawab                         |
| ---------------------------------------------- | -------------------------------------- |
| `src/chart/ChartContext.tsx`                   | Chart context dan primitive attachment |
| `src/data/orderflowFeedCoordinator.ts`         | Shared live feed dan REST backfill     |
| `src/data/orderflowBucketStore.ts`             | IndexedDB bucket 1m                    |
| `src/indicators/registry.ts`                   | Registry indikator                     |
| `src/indicators/footprint/`                    | Implementasi Footprint                 |
| `src/indicators/volume-profile/`               | Implementasi Volume Profile            |
| `src/panels/footprint/FootprintTablePanel.tsx` | FP TABLE dan Candle Spine              |
| `src/timeline/timeCoord.ts`                    | Ekstrapolasi koordinat X ke kanan      |

## **6. Known Issues & Todo**

TODO dibagi menjadi tiga kelompok agar prioritas implementasi tidak tercampur dengan pekerjaan maintenance.

### **6.1 Immediate Priority — Fase 3 Verification**

Pekerjaan yang perlu diselesaikan sebelum Fase 3 dianggap terverifikasi:

1. Jalankan build dan TypeScript typecheck setelah integrasi Footprint Candle Spine dan Volume Profile.
2. Perbaiki error yang benar-benar ditemukan dari source terkini.
3. Verifikasi visual FP TABLE Candle Spine:
   - `Bar` dock L/R/B.
   - Lebar panel sempit dan lebar.
   - `Matrix` dock B.
   - Tema `Obsidian Dark` dan `Paper Light`.
4. Verifikasi Volume Profile:
   - `Daily` dan `Session`.
   - Developing anchor `right_edge`.
   - Previous levels `until_touched`.
   - Kline fallback `kline_est`.
5. Setelah verifikasi, evaluasi apakah Volume Profile 3E.4 diperlukan.

### **6.2 Next Feature — Fase 4 Drawing Tools**

Total target: 10 drawing tools inti.

**4A — Drawing Core + 4 Basic Tools**

Status: Implementasi selesai; menunggu build/typecheck dan verifikasi visual/interaksi (lihat `2.2` dan `CHANGELOG.md`).

Modul awal di `src/drawings/`:

- `types.ts`
- `storage.ts`
- `geometry.ts`
- `drawingsPrimitive.ts`
- `DrawingLayer.tsx`
- `DrawingToolbar.tsx`

Fitur core:

- Left rail `w-9` dan toggle show/hide di topbar.
- Persistensi `tsh_chart_v2_drawings`.
- Storage berbasis `bySymbol`, `toolbarVisible`, dan `magnetEnabled`.
- Undo stack.
- Create, select, drag/move, resize node, dan delete.
- Magnet OHLC opsional.
- Lock scroll/zoom saat drag.
- Keyboard shortcut `Esc`, `Delete`, `Backspace`, dan `Ctrl+Z`.

Tools:

1. Trendline
2. Horizontal Ray
3. Ray
4. Rectangle

**4B — Measure & Position**

Status: Implementasi selesai; menunggu build/typecheck (`tsc --noEmit && npm run build`) dan verifikasi visual/interaksi (lihat `2.2` dan `CHANGELOG.md`).

Tools:

1. Fib Retracement
2. Price Range
3. Long Position
4. Short Position

Ketentuan:

- Price Range menampilkan persentase dan durasi/bar.
- Long/Short Position menampilkan R:R.
- Menampilkan jarak SL/TP dalam harga dan persentase.
- Kalkulasi ukuran posisi USDT berdasarkan nominal risk.

**4C — Orderflow Drawing**

Status: Implementasi selesai; menunggu build/typecheck setelah fix dan verifikasi visual/interaksi (lihat `2.2` dan `CHANGELOG.md`).

Tools:

1. FRVP — Fixed Range Volume Profile.
2. AVP — Anchored Volume Profile.

Ketentuan:

- Anchor manual.
- Reuse `vpMath` dan shared orderflow feed/store.
- Bedakan sumber data `tick` dan `est`.
- Fallback `kline_est` untuk rentang di luar data tick lokal.

**4D — Paper Trade & Auto-Journal (Opsional)**

- Trigger langsung dari kotak Long/Short Position.
- Auto-fill pair, timeframe, arah, entry, SL, TP, R:R, dan sesi ASIA/LDN/NY.
- Auto-snapshot entry/exit menggunakan `captureChartOnly()` atau `captureFullWorkspace()`.
- Tracking virtual PnL dari harga live.
- Pengecekan OHLC candle untuk mendeteksi SL/TP saat tab sempat tertutup.
- Tag setup, misalnya `Abs + FP POC`, untuk ringkasan winrate.

**4C — Orderflow Drawing**

Status: Implementasi selesai & usable; diparkir sementara (minor polish ditunda, prioritas kembali ke edge utama Absorption + Big Trades + Footprint).
Tag FRVP tick di tepi atas nabrak OHLC legend; teks status "FP · zoom in for Bid x Ask" tertumpuk candle tinggi.

Patch CHANGELOG.md

**Fase 5 — Absorption Zone Rail & Proximity (TODO Utama Besok)**

Status: Belum mulai implementasi.

Tujuan: Mengurangi visual clutter zona Absorption yang menumpuk saat chart makin lama online, supaya zona baru muncul saat harga mendekat atau saat dipilih manual.

Rencana fitur (kombo):

1. **Right-Edge Absorption Rail (klikable, sejajar price label):**
   - Strip vertikal tipis (sekitar `12-14px`) yang otomatis muncul hanya saat indikator Absorption aktif.
   - Menampilkan bar hijau/ungu sesuai rentang harga `[low..high]` zona `holding`, dengan clustering vertikal saat zoom-out (bucket Y sekitar `6px`).
   - Hover bar -> garis _ghost preview_ horizontal ke kiri + tooltip ringkas (rentang harga, `Nx`, waktu terbentuk).
   - Klik bar -> toggle pin-extend ke kiri sampai candle asal (reuse mekanisme pin-extend yang sudah ada di Absorption, plus blok event agar tidak memicu drag chart).
2. **Proximity Auto-Reveal:**
   - Rumus tampil zona: `isPinned || inProximity || mode === "all"`.
   - Radius berbasis persentase dari harga live dengan _hysteresis_ (contoh: muncul saat `<= 0.30%`, sembunyi lagi saat `>= 0.38%`) supaya tidak berkedip di tepi radius dan bebas efek "kulit zebra" saat harga rally/dump.
3. **Kontrol di `AbsorptionSettings`:**
   - `Zone Display`: `All` / `Proximity + Rail` / `Rail Only` / `Off`.
   - `Proximity Radius (%)` dan opsi sembunyikan zona `broken` di rail.

Keputusan yang perlu dikunci sebelum ngoding besok:

- Posisi rail: **dalam tepi kanan plot** (rekomendasi v1 via `ISeriesPrimitive`, 0ms lag, `ChartCanvas.tsx` tetap agnostik, otomatis ikut `snapshot.ts`; sedikit bersinggungan dengan tag `Ask`/`Bid` di titik live price) vs **luar kanan Price Axis** (paling bersih, tapi butuh sync koordinat Y di luar canvas LWC dan update `snapshot.ts`).
- Perilaku marker segitiga di candle saat mode `Rail Only` / `Proximity + Rail`: tetap tampil atau ikut disembunyikan.

File yang perlu dicek/dikirim besok:

- Isi folder `src/indicators/absorption/` (types/engine, primitive `zoneBoxes` / `markerBoxes` / `findMarkerAt()`, renderer, dan settings).

### **6.3 Technical Debt & Maintenance**

**Data Feed / Reliability**

- Cold-start rate-limit hardening REST `/aggTrades`.
  - Koordinasikan antrean `useBigTradesFeed.ts` dan `orderflowFeedCoordinator.ts`.
  - Batasi auto-backfill saat cache kosong.
  - Hormati `Retry-After`.
  - Auto-stop saat HTTP `418`.
  - Pisahkan error backfill indikator dari status `OFFLINE` topbar.
- Evaluasi lazy-load klines yang lebih tua dari `PRIMARY_BAR_LIMIT` pada `useAbsorptionFeed.ts`.
- Evaluasi Kline Fallback Volume Profile untuk rentang 2–7 hari yang tidak memiliki tick lokal dan tidak dapat di-backfill karena batas `-4166`.
- Belum ada cache/store klines ber-volume global lintas modul (`ChartCanvas`, `useAbsorptionFeed`, `useCvdFeed`, `useFootprintFeed`, `useVolumeProfileFeed` masih fetch sendiri; `profileData.ts` menyimpan cache in-memory lokal per `${symbol}:${tf}`).

**Code Quality / Refactoring**

- Refactor bertahap file besar:
  - `src/panels/footprint/FootprintTablePanel.tsx`
  - `src/indicators/footprint/FootprintRenderer.tsx`
  - `src/indicators/footprint/footprintMath.ts`
  - `src/indicators/footprint/footprintPrimitive.ts`
  - `src/data/orderflowFeedCoordinator.ts`
  - `src/chart/ChartCanvas.tsx`
  - `src/core/snapshot.ts` (>1.250 baris; evaluasi pecah modul util SVG/DOM/chart/header)
  - `src/drawings/storage.ts`, `src/drawings/geometry.ts`, `src/drawings/drawingsPrimitive.ts`, `src/drawings/DrawingLayer.tsx` (evaluasi pemecahan setelah 4B lolos tes, sebelum lanjut ke 4C)
  - `src/drawings/profile/profilePrimitive.ts` (>700 baris)
- Periksa kemungkinan duplikasi `interface CandleBar` di `src/core/types.ts`.
- Periksa header L2 DOM yang wrap pada panel sempit.
- Hapus duplikat `<div data-header-cell ...>` kosong di `src/App.tsx` (baris 926–931).
- Hapus duplikat `interface CandleBar` di `src/core/types.ts` (baris 46–53 vs 232–242).
- Hapus duplikat `setProperty("--tsh-accent")` dan `setProperty("--tsh-accent-fg")` di `src/core/theme.ts` (baris 167–170).

**Deployment / Integration**

- Sesuaikan deployment proxy `/api/news` dengan target hosting (Vercel atau Cloudflare Worker).
- Evaluasi integrasi `useCvdFeedMeta` di `CvdSettings.tsx`.
- Evaluasi reset Session DST-aware pada CVD.

## **7. Aturan Pemeliharaan Dokumen**

- Setelah fitur, refactor, atau bug fix selesai, perbarui bagian Status Implementasi dan Known Issues & Todo.
- Keputusan teknis yang masih relevan harus tetap berada di `CONTEXT.md`.
- Detail implementasi dan milestone historis dipindahkan ke `CHANGELOG.md`.
- Hapus TODO dari daftar aktif setelah benar-benar selesai.
- Pindahkan ringkasan penyelesaian TODO ke `CHANGELOG.md`.
- Jangan tandai fitur sebagai verified sebelum build/typecheck atau verifikasi relevan benar-benar dilakukan.
- Jangan menyimpan detail historis yang sudah tidak memengaruhi development aktif di `CONTEXT.md`.
