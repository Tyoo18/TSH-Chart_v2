# TSH-Chart v2 — Project Context

Single source of truth operasional untuk AI coding assistant dan developer dalam melanjutkan pengembangan **TSH-Chart v2**.

Cakupan dokumen:
- Arsitektur, aturan isolasi modul, dan kontrak integrasi yang wajib dipatuhi.
- Inventaris lengkap seluruh file (`src/`, `public/`, root config) beserta fungsi dan jumlah baris kode aktual.
- Daftar storage key (`localStorage` & `IndexedDB`), endpoint eksternal, dan batasan API.
- TODO aktif, roadmap parkir, dan technical debt yang sudah terverifikasi terhadap source code.

Riwayat implementasi detail dan log verifikasi disimpan di `CHANGELOG.md`.

---

## 1. AI Assistant Quick Protocol

Saat membaca repo atau menerima tugas pada TSH-Chart v2:

1. **Hormati isolasi modul:** Jangan menaruh logika indikator, drawing, alert, atau panel di dalam `src/chart/ChartCanvas.tsx`. Integrasikan melalui `ChartContext` dan `attachChartPrimitive()`.
2. **Gunakan shared orderflow feed:** Semua fitur yang membutuhkan data `@aggTrade` (Footprint, Volume Profile, Absorption, FRVP, AVP) wajib memakai `acquireOrderflowFeed()` dari `src/data/orderflowFeedCoordinator.ts` tanpa membuat koneksi WebSocket/REST paralel baru.
3. **Verifikasi state management:** Project ini **tidak menggunakan Zustand** (lihat `package.json`). State global ringan menggunakan React hooks, `useSyncExternalStore`, `localStorage`, dan `IndexedDB`.
4. **Cek ukuran file sebelum edit:** Target ideal modul `< 300` baris. File `> 500` baris masuk kandidat split berdasarkan tanggung jawab; evaluasi pemecahan sebelum menambah logika besar.
5. **Konvensi perubahan kode:**
   - File baru / file `< 500` baris: berikan full file.
   - File lama `> 500` baris: berikan blok perubahan lengkap beserta lokasi penempatannya, bukan potongan kecil terpisah.
   - Selalu cek source aktual; jangan menebak isi file atau signature.
6. **Gaya UI & commit:**
   - Wajib mendukung kedua tema (`Obsidian Dark` & `Paper Light`) menggunakan token CSS `--tsh-*`.
   - Tailwind CSS v4 canonical shorthand: `bg-(--tsh-canvas)`, `text-(--tsh-text-primary)`, `border-(--tsh-border)`, `rounded-(--tsh-radius-control)` (`4px`), `rounded-(--tsh-radius-panel)` (`8px`). Hindari `bg-[var(--tsh-...)]` dan angka radius/border tersebar.
   - Styling konsisten: sudut membulat halus hanya pada kontrol (`4px`) dan panel melayang/modal/tooltip/toast/context menu (`8px`); canvas chart, sel footprint, baris DOM/T&S/FP table, pembatas pane, dan panel menempel tepi tetap lancip. Border tipis seragam `1px` (`--tsh-border-width`), tanpa `shadow-xl`. Zona absorption hanya blok warna transparan tanpa border solid/dashed (status dibedakan dengan opacity). Input angka manual tanpa tombol preset value dan tanpa spinner arrow bawaan browser (dapat dikosongkan saat mengetik dan kembali ke nilai sebelumnya saat blur/Apply).
   - Tanpa emoji di kode, komentar, UI, log, maupun commit message.
   - Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
   - Tidak menggunakan icon library eksternal (semua ikon memakai inline SVG).

---

## 2. Project Overview & Tech Stack

- **Project:** TSH-Chart v2 — terminal charting orderflow & likuiditas client-side untuk Binance USDT-M Perpetual Futures.
- **Core Stack (terverifikasi dari `package.json`):**
  - `react` `^19.3.1`, `react-dom` `^19.3.1`
  - `typescript` `~6.0.3`
  - `vite` `^8.4.3`, `@vitejs/plugin-react` `^6.3.1`
  - `tailwindcss` `^4.3.5`, `@tailwindcss/vite` `^4.3.5`
  - `lightweight-charts` `^5.4.0` (termasuk `fancy-canvas` untuk DPR canvas rendering)
  - `eslint` `^10.17.0`, `typescript-eslint` `^8.75.0`
- **State & Persistence:** React hooks, `useSyncExternalStore`, `localStorage`, `IndexedDB`.
- **PWA:** Service Worker (`public/sw.js`, cache `tsh-chart-shell-v5`), Web App Manifest (`public/manifest.webmanifest`), safe-area insets, dynamic `theme-color`.
- **Themes:** `Obsidian Dark` (`OBSIDIAN_DARK_THEME`) dan `Paper Light` (`PAPER_LIGHT_THEME`).
- **Themes / Assets:** System UI fonts (`ui-sans-serif, system-ui, -apple-system, sans-serif`) dan pure inline SVG.
- **Fase Aktif:** Technical Debt & Maintenance (lihat Bagian 7).
- **Parkir / Opsional:** Fase `4D` (Paper Trade & Auto-Journal), Fase `6` (Multi-Exchange Adapter).
- **Total Kode Sumber (`src/`):** 127 file teks/kode (tidak termasuk aset gambar/SVG). **53.046 baris**.

---

## 3. Baseline Fitur

### 3.1 Tersedia (Baseline)

- **Terminal Foundation:** multi-chart layout (`1x1`–`2x2`, resizable dividers, `SWAP`/`MAX`), chart navigation & lazy-load history, topbar `h-9` hairline (`overflow-x-auto sm:overflow-visible`), symbol search (`/` / `Ctrl+K`), timeframe picker dengan favorites, Settings modal 5-tab, PNG Snapshot (`Chart Only` / `Full Workspace`), fullscreen, context menu, serta dukungan resmi PWA dan mobile layout (portrait `< 768px` tabbed bottom-sheet dock, landscape pendek `max-height: 500px` kompak).
- **Dockable Orderflow Panels:**
  - `L2 DOM`: depth `10L–100L`, independent Asks/Bids scroll, price step grouping, mirrored bottom-dock layout, notional `USDT` Wall Highlight, dan strip **Speed of Tape (SoT)** (`Trades/s` berbasis `l - f + 1` / `USDT/s`, window `1s`/`5s`/`10s`, warmup `60s`, baseline `5m`, spike highlight `2×`, update maks 4×/detik).
  - `Time & Sales (T&S)`: buffered `@aggTrade` tape dengan dedup, buy/sell ratio & net delta, sync `Big only` dengan Big Trades.
  - `FP TABLE`: dockable footprint table dengan `CandleSpine`.
- **Indicators (terkelompok di menu `Orderflow` & `Volumes`):**
  - `Orderflow`: `Absorption Detector`, `Big Trades`, `Footprint`, `TPO (Market Profile)`, `Wall Heatmap`.
  - `Volumes`: `CVD`, `Open Interest (OI)`, `Volume Profile`.
- **Wall Heatmap:** rolling liquidity trail tersinkron ke threshold `L2 DOM` via `domSync.ts`, `Min persist` dwell filter, toggle `Hide pulled`, ordered Bayer 4x4 bitmap dither / `Solid`, 16-tier `CanvasPattern` cache, adaptive column bucketing, horizontal RLE span merging, dan persistensi IndexedDB.
- **Footprint & Volume Profile:** Footprint `3A–3D` (stacked imbalance zones, `FP TABLE` + `CandleSpine`, WS guard/watchdog, rollback cache flush, rollover tail-resync, penanganan `-4166`) dan Auto Volume Profile `3E.1–3E.4` (`Daily`/`Weekly`/`Monthly`/`Session`, developing anchor, previous levels, fallback `kline_est`, serta garis `VWAP`, `Peak`/HVN, dan `Valley`/LVN di dalam histogram volume — juga tersedia untuk `FRVP`/`AVP`).
- **Drawing Tools (`4A–4C`):** `Trendline`, `Horizontal Ray`, `Ray`, `Rectangle` (8 handle), `Fib Retracement`, `Price Range`, `Long Position`, `Short Position` (inline `PositionRiskBar`), `FRVP`, dan `AVP` (`ProfileControlBar`), plus Undo/Redo per symbol (maks 50 aksi), internal clipboard, magnet OHLC, dan `Shift` modifiers.
- **Price Alerts:** horizontal draggable lines (`cross_above` / `cross_below` / `both`), monitoring `@bookTicker`, floating control bar (`bottom-10`, tutup otomatis saat klik di luar area bar/garis alert), toast stack bottom-left per chart, Web Audio chime opsional, dan notifikasi PWA Service Worker.
- **Timeline Strip:** sesi `ASIA` / `LDN` / `NY` DST-aware, Economic News markers (via `/api/news`), dan countdown window HMR.

### 3.2 Belum Diimplementasikan (Parkir / Opsional)

- **Fase 4D — Paper Trade & Auto-Journal:** client-side virtual PnL trigger dari Long/Short Position, auto-snapshot entry/exit, cek OHLC saat tab tertutup, tag setup.
- **Fase 6 — Multi-Exchange Adapter:** abstraksi exchange di luar Binance USDT-M Futures.

---

## 4. Arsitektur & Kontrak Teknis Wajib

### 4.1 Indicator & Drawing Isolation
1. 1 indikator = 1 modul mandiri di `src/indicators/<indicator>/` dengan `index.ts` terdaftar di `src/indicators/registry.ts`.
2. Drawing tools berada di `src/drawings/` (profile tools di `src/drawings/profile/`), terpisah dari `src/indicators/`.
3. Price alerts berada di `src/alerts/`.
4. `src/chart/ChartCanvas.tsx` tetap agnostik terhadap logika indikator, drawing, maupun alert. Semua integrasi dilakukan lewat `ChartContext` dan `attachChartPrimitive()`.
5. Jangan menggabungkan banyak indikator ke dalam satu `ISeriesPrimitive` raksasa.

### 4.2 Shared Orderflow Data Layer
- `src/data/orderflowFeedCoordinator.ts` menyediakan singleton ref-counted `acquireOrderflowFeed()` per symbol.
- Satu symbol berbagi satu WebSocket `@aggTrade` dan satu antrean REST backfill.
- Bucket 1m disimpan di IndexedDB `tsh_chart_v2_orderflow_buckets` dengan rolling retention 7 hari.
- Lifecycle coordinator berbasis `symbol` dan terpisah dari klines `[symbol, timeframe]` agar pergantian timeframe tidak memutus feed.
- **Batas operasional sementara:** hindari menjalankan `Big Trades` dan `Footprint` bersamaan pada chart yang sama hingga cold-start rate-limit hardening selesai.

### 4.3 External APIs & Rate-Limit Rules
- **Binance USDT-M Futures REST:** `https://fapi.binance.com/fapi/v1` (klines, exchangeInfo, server time, depth snapshot, aggTrades).
- **Binance USDT-M Futures WebSocket:** `wss://fstream.binance.com/ws` (`@kline_*`, `@aggTrade`, `@depth`, `@bookTicker`).
- **Batas histori `/aggTrades`:** maksimal sekitar 48 jam. Error HTTP `400 / -4166` adalah batas histori, bukan kegagalan jaringan, dan tidak boleh mengubah status koneksi utama menjadi `OFFLINE`.
- **Economic News Feed:** `https://nfs.faireconomy.media/ff_calendar_thisweek.json` (di dev diproxy oleh `vite.config.ts` lewat `/api/news`; handler serverless tersedia di `api/news.ts`).

### 4.4 Volume Profile & Footprint Rules
- Prioritas sumber data Volume Profile: (1) tick data dari shared 1m bucket store (7 hari), (2) fallback klines (`est` / `mix`).
- Jangan mengarang nilai Delta dari data kline; mode `delta` tidak menampilkan VA/POC/VAH/VAL.
- Default sementara Volume Profile: `Day Anchor = UTC 00:00`, `Previous Levels = Current Period`, `Profile Mode = Vol + Delta`.
- Pada `FP TABLE`: mode `Delta` tidak terpengaruh `CandleSpine`; `CandleSpine` memakai `colors.candleUp` / `colors.candleDown`; marker `close` memakai `--tsh-text-primary`.

### 4.5 Drawing Tools & UI Layout Rules
- Toolbar rail kiri selebar `36px` (`w-9`) di luar `DockableWorkspace` sisi kiri; tombol toggle ada di paling kiri `<header>`.
- Storage `bySymbol[symbol]`, sinkron real-time antar pane bersymbol sama via `useSyncExternalStore`. State interaksi (selection, hover, preview) tetap terisolasi per `paneId`.
- `activeTool` global lintas pane; setelah selesai menggambar 1 shape, otomatis kembali ke `select`.
- Ekstrapolasi koordinat X melewati candle live mengikuti `src/timeline/timeCoord.ts`.
- Layout root memakai `100dvh` agar tidak bocor scroll.
- Hindari neon glow, decorative shadow, gradient ungu-biru/ungu-pink, glassmorphism, animasi dekoratif berlebihan, dan estetika terminal/hacker klise.

### 4.6 Storage & IndexedDB Keys (Terverifikasi)

| Key / DB Name | Tipe | Sumber Definisi | Kegunaan |
| --- | --- | --- | --- |
| `tsh_chart_v2_workspace` | `localStorage` | `src/core/storage.ts` | Layout pane, symbol/TF, dock state, theme, dan preferensi chart |
| `tsh_chart_v2_timeline` | `localStorage` | `src/core/storage.ts` | Pengaturan Timeline strip (sesi, news endpoint, HMR) |
| `tsh_chart_v2_indicators` | `localStorage` | `src/indicators/storage.ts` | Instance indikator aktif, parameter, preset, override per symbol |
| `tsh_chart_v2_drawings` | `localStorage` | `src/drawings/types.ts` | Shape per `bySymbol[symbol]`, `toolbarVisible`, `magnetEnabled`, `defaultRiskUsd` |
| `tsh_chart_v2_alerts` | `localStorage` | `src/alerts/types.ts` | Daftar price alerts dan preferensi suara/notifikasi |
| `tsh_chart_v2_news_cache` | `localStorage` | `src/timeline/news.ts` | Cache feed kalender ekonomi |
| `tsh-chart:sot-settings:v1` | `localStorage` | `src/panels/dom/useSpeedOfTape.ts` | Pengaturan Speed of Tape (metrik, window, spike threshold) |
| `tsh_chart_v2_orderflow_buckets` | `IndexedDB` | `src/data/orderflowBucketTypes.ts` | Bucket orderflow 1m (rolling retention 7 hari) |
| `tsh_chart_v2_big_trades` | `IndexedDB` | `src/indicators/big-trades/bigTradesCache.ts` | Cache transaksi besar / notable trades (30 hari) |
| `tsh_chart_v2_open_interest` | `IndexedDB` | `src/indicators/open-interest/oiCache.ts` | Cache histori Open Interest per `(symbol, period, time)` (>1 bulan) |
| `tsh_chart_v2_wall_heatmap` | `IndexedDB` | `src/indicators/wall-heatmap/wallHeatmapCache.ts` | Persistensi rolling trail Wall Heatmap per symbol |

---

## 5. Inventaris File Lengkap & Jumlah Baris Kode

> Catatan: Jumlah baris dihitung menggunakan `splitlines()` (konsisten dengan editor/GitHub). File biner gambar (`*.png`, `*.svg`) dan `package-lock.json` (3.153 baris lockfile) tidak dimasukkan ke total kode `src/`. File `> 500` baris ditandai sebagai kandidat refactor/split.

### 5.1 Root, Konfigurasi & PWA Public

| File | Baris | Fungsi |
| --- | ---: | --- |
| `.gitignore` | 24 | Daftar file/folder yang diabaikan Git |
| `CHANGELOG.md` | 500 | Riwayat implementasi detail, milestone, dan log verifikasi |
| `CONTEXT.md` | - | Dokumen konteks operasional dan inventaris file untuk AI/dev (file ini) |
| `README.md` | - | Dokumentasi publik, fitur, tech stack, setup, dan credits |
| `eslint.config.js` | 22 | Konfigurasi ESLint flat config untuk TypeScript & React |
| `index.html` | 31 | HTML entry point, meta PWA/mobile viewport, ikon, dan manifest |
| `package.json` | 33 | Definisi dependency dan script `dev`, `build`, `lint`, `preview` |
| `tsconfig.json` | 7 | Root TypeScript project references |
| `tsconfig.app.json` | 26 | Konfigurasi compiler TypeScript untuk aplikasi `src/` |
| `tsconfig.node.json` | 23 | Konfigurasi compiler TypeScript untuk tooling Node/Vite |
| `vite.config.ts` | 16 | Konfigurasi Vite + React + Tailwind v4 + dev proxy `/api/news` |
| `public/manifest.webmanifest` | 39 | Web App Manifest PWA (`TSH-Chart`, mode `standalone`, icons) |
| `api/news.ts` | 113 | Handler serverless proxy `/api/news` ke Forex Factory JSON dengan cache header `s-maxage=900` |
| `public/offline.html` | 51 | Halaman fallback offline untuk PWA Service Worker |
| `public/sw.js` | 87 | Service Worker (`tsh-chart-shell-v5`): cache shell offline, skip `/api/`, handler `notificationclick` |
| `public/favicon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `icons.svg` | asset | Ikon PWA dan favicon statis |

### 5.2 App Entry & Styling (`src/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/main.tsx` | 16 | Bootstrap React root dan registrasi Service Worker PWA |
| `src/index.css` | 168 | Import Tailwind v4, utility `no-scrollbar`, root CSS variables `--tsh-*`, base `100dvh` & scrollbar |
| `src/App.css` | 184 | Styling tambahan layout workspace, topbar, popover, dan responsivitas mobile |
| `src/App.tsx` | 1496 | Shell utama aplikasi: topbar `h-9`, orkestrasi layout multi-chart, dock panels, modal, alert, drawing toggle, dan sinkronisasi `theme-color` (`>500`) |

### 5.3 Core (`src/core/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/core/types.ts` | 248 | Tipe global (`PairSymbol`, `Timeframe`, `CandleBar`, `ConnectionStatus`, layout, workspace, timeline) |
| `src/core/theme.ts` | 364 | Definisi `OBSIDIAN_DARK_THEME` / `PAPER_LIGHT_THEME`, sanitasi tema, `applyThemeCssVars` (termasuk `--tsh-focus-ring`), `getReadableSignalText`, dan `getContrastTextColor` |
| `src/core/storage.ts` | 379 | Load/save/sanitize `localStorage` untuk workspace (`tsh_chart_v2_workspace`) dan timeline (`tsh_chart_v2_timeline`) |
| `src/core/snapshot.ts` | 1455 | Engine export PNG Snapshot (`Chart Only` & `Full Workspace`), compositing header/canvas/DOM, dan download/copy clipboard (`>500`) |
| `src/core/tactile.ts` | 193 | Helper feedback taktil (Web Audio & getaran opsional) dengan pengaturan tersimpan |
| `src/core/useIsPortraitMobile.ts` | 22 | Hook deteksi orientasi portrait pada viewport mobile |
| `src/core/useLiveTabTitle.ts` | 182 | Hook pembaruan judul tab browser dengan harga live simbol aktif |

### 5.4 Data Layer (`src/data/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/data/binance.ts` | 1092 | Adapter REST & WebSocket Binance USDT-M Futures: clock sync, klines, `exchangeInfo`, `@bookTicker`, `@depth`, `@aggTrade` (`>500`) |
| `src/data/orderflowBucketTypes.ts` | 249 | Konstanta & tipe IndexedDB `tsh_chart_v2_orderflow_buckets` (retensi 7 hari, layout binary `BUCKET_STRIDE`) |
| `src/data/orderflowBucketStore.ts` | 397 | Operasi baca/tulis/prune bucket orderflow 1m pada IndexedDB |
| `src/data/orderflowFeedTypes.ts` | 218 | Tipe `IdRange`, `HotMinuteBucket`, `OrderflowFeedMeta`, `OrderflowFeedHandle`, dan helper dedup trade ID |
| `src/data/orderflowFeedCoordinator.ts` | 1280 | Singleton ref-counted `acquireOrderflowFeed()`: 1 WS `@aggTrade` per symbol, antrean REST backfill bersama, rollback flush, dan penanganan `-4166` (`>500`) |

### 5.5 Chart Engine (`src/chart/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/chart/ChartContext.tsx` | 37 | Context React untuk instance Lightweight Charts (`chart`, `candleSeries`, `paneId`, `symbol`, `timeframe`, `theme`) dan helper `attachChartPrimitive()` |
| `src/chart/ChartCanvas.tsx` | 1105 | Wrapper Lightweight Charts v5 per pane: candlestick, lazy-load histori, WS watchdog, auto gap-fill, bid/ask lines, dan mount titik ekstensi agnostik (`>500`) |
| `src/chart/ChartContextMenu.tsx` | 328 | Context menu klik kanan pada pane chart |
| `src/chart/MultiChartGrid.tsx` | 362 | Grid layout multi-pane (`1x1`–`2x2`) dengan resizable divider, `SWAP`, dan `MAX` |
| `src/chart/chartCrosshairBus.ts` | 110 | Event bus ringan sinkronisasi crosshair antar pane chart dengan simbol sama |

### 5.6 App-Level Components (`src/components/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/components/AsyncState.tsx` | 102 | Komponen state loading/empty/error reusable lintas panel dan modal |
| `src/components/ColorPicker.tsx` | 126 | Komponen pemilih warna reusable berbasis token `--tsh-*` |
| `src/components/MobileBottomBar.tsx` | 110 | Navigasi bawah mobile untuk akses cepat pane, dock, dan tools |
| `src/components/MobileMoreSheet.tsx` | 187 | Bottom sheet mobile untuk menu sekunder, settings, dan aksi tambahan |
| `src/components/NumberInput.tsx` | 382 | Input angka manual reusable tanpa preset buttons dan tanpa spinner arrow bawaan browser |
| `src/components/LayoutPicker.tsx` | 288 | Popover wireframe Snap Layout picker |
| `src/components/SettingsModal.tsx` | 688 | Modal pengaturan 5-tab (Tema, Canvas/Candle, dll.) (`>500`) |
| `src/components/SnapShotPopover.tsx` | 275 | Popover kontrol PNG Snapshot (`Chart Only` / `Full Workspace`, Save/Copy, auto-close `850ms` setelah `Saved`/`Copied`) |
| `src/components/SymbolSearchModal.tsx` | 309 | Modal pencarian pair USDT-M Futures (`/` & `Ctrl+K`) |
| `src/components/TimelineSettingsTab.tsx` | 384 | Tab pengaturan Timeline strip (sesi, endpoint news, filter) |

### 5.7 Price Alerts (`src/alerts/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/alerts/types.ts` | 64 | Tipe alert (`AlertDirection`, `PriceAlert`, `AlertToastItem`) dan key `tsh_chart_v2_alerts` |
| `src/alerts/storage.ts` | 280 | Store `useSyncExternalStore` + persistensi CRUD alert ke `localStorage` |
| `src/alerts/alertEngine.ts` | 140 | Evaluasi crossing (`didCrossAlert`) dan hook `useAlertMonitor` via `@bookTicker` |
| `src/alerts/alertPrimitive.ts` | 168 | `AlertLinesPrimitive` (`ISeriesPrimitive`) untuk garis alert horizontal draggable |
| `src/alerts/notifications.ts` | 94 | Helper Web Audio chime opsional dan izin/trigger notifikasi browser/PWA |
| `src/alerts/AlertLayer.tsx` | 539 | Integrasi alert pada pane chart + floating control bar (`bottom-10`, tutup otomatis saat klik di luar area bar/garis alert) |
| `src/alerts/AlertToastStack.tsx` | 80 | Stack toast notifikasi alert di sudut kiri bawah chart |
| `src/alerts/AlertsMenu.tsx` | 339 | Popover daftar, pembuatan, dan manajemen alert di topbar |

### 5.8 Drawing Tools (`src/drawings/` & `src/drawings/profile/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/drawings/types.ts` | 361 | Tipe seluruh drawing tool, profil `FRVP`/`AVP`, dan key `tsh_chart_v2_drawings` |
| `src/drawings/storage.ts` | 1175 | Store `useSyncExternalStore` per symbol, Undo/Redo (maks 50), clipboard, magnet, dan persistensi (`>500`) |
| `src/drawings/geometry.ts` | 1216 | Kalkulasi hit-testing, handle rectangle 8-titik, angle snap, drag clamping, dan konversi koordinat (`>500`) |
| `src/drawings/measure.ts` | 176 | Perhitungan Fibonacci retracement, Price Range stats, dan Long/Short Position risk/reward |
| `src/drawings/icons.tsx` | 299 | Ikon inline SVG untuk semua drawing tool |
| `src/drawings/DrawingToolbar.tsx` | 234 | Rail vertikal kiri `w-9` dan tombol toggle `DrawingToolbarToggle` |
| `src/drawings/drawingsPrimitive.ts` | 1122 | `DrawingsPrimitive` (`ISeriesPrimitive`) untuk merender shape, Fibonacci, range, dan position box (`>500`) |
| `src/drawings/DrawingLayer.tsx` | 1055 | Handler interaksi mouse/keyboard shortcut, preview gambar, dan inline `PositionRiskBar` (`>500`) |
| `src/drawings/MobileDrawingBar.tsx` | 213 | Bar aksi drawing khusus mobile untuk kontrol cepat saat menggambar/edit |
| `src/drawings/MobileDrawSheet.tsx` | 249 | Bottom sheet pemilih drawing tools untuk layar mobile |
| `src/drawings/touchHelpers.ts` | 137 | Helper interaksi sentuh, hit scale, crosshair lock, dan clamping koordinat drawing |
| `src/drawings/profile/profileColors.ts` | 119 | Resolver warna default & kustom `AvpStyle` / `FrvpPalette` |
| `src/drawings/profile/profileData.ts` | 653 | Hook `useRangeProfiles` memakai shared feed + cache klines in-memory lokal untuk fallback `kline_est` (`>500`) |
| `src/drawings/profile/profilePrimitive.ts` | 818 | `ProfilePrimitive` terpisah untuk merender histogram `FRVP` dan `AVP` beserta garis VWAP/Peak/Valley (`>500`) |
| `src/drawings/profile/ProfileControlBar.tsx` | 561 | Floating control bar untuk konfigurasi `FRVP` / `AVP` (mode, sisi, warna, VWAP/Peak/Valley, reset) (`>500`) |

### 5.9 Indicators Core (`src/indicators/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/types.ts` | 69 | Tipe generik katalog, kategori (`Orderflow` / `Volumes`), instance, dan preset indikator |
| `src/indicators/registry.ts` | 26 | Registry pusat `ALL_INDICATOR_CATALOG` dan `getIndicatorDefinition()` |
| `src/indicators/storage.ts` | 473 | Persistensi `tsh_chart_v2_indicators`, preset, dan override parameter per symbol |
| `src/indicators/IndicatorMount.tsx` | 52 | Komponen mount dinamis renderer indikator aktif di dalam pane chart |
| `src/indicators/IndicatorSettingsModal.tsx` | 127 | Modal container pengaturan untuk setiap indikator |
| `src/indicators/IndicatorsMenu.tsx` | 654 | Menu `Indicators` terkelompok (`Orderflow` / `Volumes`) dan panel manajemen instance aktif (`>500`) |

### 5.10 Indicator: Absorption Detector (`src/indicators/absorption/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/absorption/index.ts` | 17 | Ekspor katalog `absorptionCatalogItem` |
| `src/indicators/absorption/types.ts` | 296 | Tipe parameter, sensitivitas, display mode, dan palette presets |
| `src/indicators/absorption/absorptionMath.ts` | 653 | `AbsorptionSignalEngine`: deteksi Effort-vs-Result berbasis tick-step, holding merge, wick-edge rejection (`>500`) |
| `src/indicators/absorption/absorptionRail.ts` | 313 | Helper clustering, render right-edge diamond rail, dan hit-testing klik dengan radius `11px` |
| `src/indicators/absorption/absorptionPrimitive.ts` | 302 | `AbsorptionPrimitive` (`ISeriesPrimitive`) untuk zona absorption dengan style seragam tanpa border/badge |
| `src/indicators/absorption/useAbsorptionFeed.ts` | 341 | Koneksi ke shared 1m bucket store, metadata scan, dan aksi `Scan older` |
| `src/indicators/absorption/AbsorptionRenderer.tsx` | 622 | Orkestrasi mount primitive, tooltip hover-only di kiri diamond rail, dan klik toggle zona (`>500`) |
| `src/indicators/absorption/AbsorptionSettings.tsx` | 621 | Panel pengaturan parameter dan override `Advanced` Absorption Detector (`>500`) |

### 5.11 Indicator: Big Trades (`src/indicators/big-trades/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/big-trades/index.ts` | 24 | Ekspor katalog `bigTradesCatalogItem` |
| `src/indicators/big-trades/types.ts` | 330 | Tipe filter, style bubble, unit mode, palette, dan parameter Big Trades |
| `src/indicators/big-trades/clustering.ts` | 136 | Logika `clusterAggTrades` untuk pengelompokan trade searah |
| `src/indicators/big-trades/bigTradesCache.ts` | 543 | Cache IndexedDB `tsh_chart_v2_big_trades` (retensi 30 hari) dan range coverage (`>500`) |
| `src/indicators/big-trades/bigTradesSync.ts` | 91 | Bridge sinkronisasi filter `Big only` antara Big Trades dan panel `T&S` |
| `src/indicators/big-trades/bigTradesPrimitive.ts` | 325 | `BigTradesPrimitive` untuk menggambar gelembung trade & hit-testing |
| `src/indicators/big-trades/useBigTradesFeed.ts` | 567 | Live feed & backfill `@aggTrade` khusus Big Trades (perlu koordinasi rate-limit) (`>500`) |
| `src/indicators/big-trades/BigTradesRenderer.tsx` | 161 | Mount primitive dan interaksi hover Big Trades pada pane chart |
| `src/indicators/big-trades/BigTradesSettings.tsx` | 624 | UI pengaturan filter notional/qty, clustering, dan warna Big Trades (`>500`) |

### 5.12 Indicator: CVD (`src/indicators/cvd/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/cvd/index.ts` | 17 | Ekspor katalog `cvdCatalogItem` |
| `src/indicators/cvd/types.ts` | 204 | Tipe mode (`Candle`/`Line`/`Delta`/`Line+Delta`), reset mode, unit, dan pane size |
| `src/indicators/cvd/cvdMath.ts` | 390 | Kalkulasi delta bar, sub-timeframe wick folding, reset boundary, dan merge series |
| `src/indicators/cvd/cvdLabelPrimitive.ts` | 148 | Primitive label nilai CVD terkini pada sub-pane |
| `src/indicators/cvd/useCvdFeed.ts` | 780 | Fetch klines sub-timeframe + update live `@aggTrade` dan meta hook (`>500`) |
| `src/indicators/cvd/CvdRenderer.tsx` | 505 | Mount sub-pane Lightweight Charts dan sinkronisasi zoom/scroll (`>500`) |
| `src/indicators/cvd/CvdSettings.tsx` | 309 | UI pengaturan mode tampilan, reset, dan warna CVD |

### 5.13 Indicator: Footprint (`src/indicators/footprint/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/footprint/index.ts` | 21 | Ekspor katalog `footprintCatalogItem` |
| `src/indicators/footprint/types.ts` | 340 | Tipe mode, tick multiplier presets, threshold LOD, dan symbol-scoped keys |
| `src/indicators/footprint/footprintMath.ts` | 772 | Engine agregasi Bid x Ask, stacked imbalance zones, POC, delta, dan auto tick-step (`>500`) |
| `src/indicators/footprint/footprintSync.ts` | 127 | Bridge `FootprintSyncSnapshot` dari chart ke dock panel `FP TABLE` |
| `src/indicators/footprint/footprintPrimitive.ts` | 1010 | `FootprintPrimitive` utama untuk cluster Bid x Ask, imbalance, dan profil per candle (`>500`) |
| `src/indicators/footprint/footprintSummaryPrimitive.ts` | 276 | Primitive baris ringkasan (delta/volume) di bagian bawah chart |
| `src/indicators/footprint/useFootprintFeed.ts` | 456 | Hook penghubung shared orderflow feed + kontrol scan/pause/resume/retry |
| `src/indicators/footprint/FootprintRenderer.tsx` | 592 | Mount primitive, publikasi snapshot ke `FP TABLE`, dan interaksi tooltip (`>500`) |
| `src/indicators/footprint/FootprintSettings.tsx` | 692 | UI pengaturan cluster, imbalance, tick step, dan layer toggles Footprint (`>500`) |

### 5.14 Indicator: Volume Profile (`src/indicators/volume-profile/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/volume-profile/index.ts` | 28 | Ekspor katalog `volumeProfileCatalogItem` dan symbol-scoped keys |
| `src/indicators/volume-profile/types.ts` | 383 | Tipe period mode (`Daily`/`Weekly`/`Monthly`/`Session`), day anchor, developing anchor, profile mode, dan node settings |
| `src/indicators/volume-profile/vpMath.ts` | 1126 | Builder periode profil (`Daily`/`Weekly`/`Monthly`/`Session`), row step resolver, kalkulasi POC/VAH/VAL, dan extended levels (`>500`) |
| `src/indicators/volume-profile/vpNodes.ts` | 268 | Modul murni kalkulasi `VWAP` serta deteksi `Peak` (HVN) dan `Valley` (LVN) berbasis smoothing & prominence |
| `src/indicators/volume-profile/vpPrimitive.ts` | 838 | `VolumeProfilePrimitive` untuk merender histogram mirrored volume/delta, garis level, dan VWAP/Peak/Valley (`>500`) |
| `src/indicators/volume-profile/useVolumeProfileFeed.ts` | 565 | Integrasi shared 1m bucket store + fallback `kline_est` dan kontrol scan (`>500`) |
| `src/indicators/volume-profile/VolumeProfileRenderer.tsx` | 374 | Mount primitive dan sinkronisasi data Volume Profile |
| `src/indicators/volume-profile/VolumeProfileSettings.tsx` | 739 | UI pengaturan periodisasi, anchor, tampilan, VWAP/Peak/Valley, dan warna Volume Profile (`>500`) |

### 5.14b Indicator: TPO (`src/indicators/tpo/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/tpo/index.ts` | 23 | Ekspor katalog `tpoCatalogItem` (kategori `orderflow`, `symbolScopedKeys`) |
| `src/indicators/tpo/types.ts` | 172 | Tipe mode (`collapsed`/`split`), jam mulai sesi UTC, parameter, dan normalizer |
| `src/indicators/tpo/tpoMath.ts` | 330 | Kalkulasi murni TPO dari candle 30m (`A–Z`/`a–v`), POC tie-break tengah range, VA 70%, IB A–B, Single Prints |
| `src/indicators/tpo/useTpoFeed.ts` | 124 | Fetch REST klines `30m` + langganan live pooled stream `30m` dan resync saat reconnect |
| `src/indicators/tpo/tpoPrimitive.ts` | 543 | `TpoPrimitive` (`ISeriesPrimitive`): render huruf/blok adaptif zoom, VA band, IB, POC, Single Prints |
| `src/indicators/tpo/TpoRenderer.tsx` | 135 | Mount primitive dan hover tooltip detail baris TPO |
| `src/indicators/tpo/TpoSettings.tsx` | 378 | Form pengaturan mode, jam mulai sesi UTC/WIB, row step per pair, dan toggle level |

### 5.14c Indicator: Open Interest (`src/indicators/open-interest/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/open-interest/index.ts` | 17 | Ekspor katalog `openInterestCatalogItem` (kategori `volumes`) |
| `src/indicators/open-interest/types.ts` | 137 | Tipe mode (`line`/`delta`), unit (`contracts`/`usdt`), resolver period (`1m -> 5m`), formatter |
| `src/indicators/open-interest/oiApi.ts` | 101 | Fetch REST `/fapi/v1/openInterest` dan `/futures/data/openInterestHist` (geser waktu ke open candle) |
| `src/indicators/open-interest/oiCache.ts` | 111 | Cache IndexedDB `tsh_chart_v2_open_interest` untuk akumulasi histori >1 bulan |
| `src/indicators/open-interest/oiPoller.ts` | 97 | Singleton ref-counted poller live per pair (default 5s) dipakai bersama semua pane |
| `src/indicators/open-interest/oiMath.ts` | 62 | Merge titik histori/live tanpa isi gap dengan nol, builder series Line & Delta |
| `src/indicators/open-interest/useOiFeed.ts` | 243 | Integrasi cache IndexedDB, lazy load histori, dan poller live terisolasi per `(symbol, period)` |
| `src/indicators/open-interest/oiLabelPrimitive.ts` | 129 | `OiLabelPrimitive` (`ISeriesPrimitive`): label inline teks polos di kiri atas sub-pane OI mengikuti pola CVD |
| `src/indicators/open-interest/OiRenderer.tsx` | 272 | Mount sub-pane OI (`LineSeries`/`HistogramSeries`) pola CVD, inline canvas label, + trigger lazy load scroll kiri |
| `src/indicators/open-interest/OiSettings.tsx` | 203 | Form pengaturan mode, unit, poll interval, pane size, line width, dan warna |

### 5.15 Indicator: Wall Heatmap (`src/indicators/wall-heatmap/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/indicators/wall-heatmap/index.ts` | 19 | Ekspor katalog `wallHeatmapCatalogItem` |
| `src/indicators/wall-heatmap/types.ts` | 120 | Tipe style (`dither`/`solid`), `WallTrailLevel`, `WallTrailSnapshot`, dan default params |
| `src/indicators/wall-heatmap/wallHeatmapCache.ts` | 120 | Persistensi IndexedDB `tsh_chart_v2_wall_heatmap` (save/delete trail) |
| `src/indicators/wall-heatmap/wallHeatmapStore.ts` | 264 | Store rolling trail, hydrate on mount, throttled flush, dan sinkron clear |
| `src/indicators/wall-heatmap/wallHeatmapPrimitive.ts` | 720 | `WallHeatmapPrimitive`: ordered Bayer 4x4 bitmap dither, 16-tier `CanvasPattern` cache, adaptive column bucketing, RLE span merging, dan filter `Hide pulled` (`>500`) |
| `src/indicators/wall-heatmap/WallHeatmapRenderer.tsx` | 127 | Penghubung `domSync.ts` ke `wallHeatmapStore.ts` dan mount primitive |
| `src/indicators/wall-heatmap/WallHeatmapSettings.tsx` | 235 | UI pengaturan style (`Dither`/`Solid`), `dotSize`, `Min persist`, dan `Hide pulled` |

### 5.16 Dockable Panels (`src/panels/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/panels/DockableWorkspace.tsx` | 348 | Container dock panel (`left`/`right`/`bottom`) + tabbed bottom-sheet responsif mobile (`< 640px`) |
| `src/panels/dom/domSync.ts` | 45 | Bridge snapshot orderbook live dari `DomPanel` ke `Wall Heatmap` |
| `src/panels/dom/orderbook.ts` | 279 | Buffer orderbook lokal, validasi sequence diff WS, dan price step grouping |
| `src/panels/dom/useOrderBook.ts` | 231 | Hook sinkronisasi REST snapshot + WebSocket `@depth` untuk L2 DOM |
| `src/panels/dom/DomPanel.tsx` | 645 | UI panel L2 DOM (`10L–100L`, independent Asks/Bids scroll, bottom horizontal mirror, wall highlight, mount SoT strip) (`>500`) |
| `src/panels/dom/useSpeedOfTape.ts` | 328 | Hook Speed of Tape berbasis shared `@aggTrade` pool (ring buffer `5m`, warmup `60s`, dedup `trade.id`, throttle 4 Hz) |
| `src/panels/dom/SpeedOfTapeStrip.tsx` | 230 | Strip UI Speed of Tape di atas header PRICE/SIZE/USDT dengan bar beli/jual, spike highlight, dan popover setting |
| `src/panels/ts/useTimeAndSales.ts` | 303 | Hook buffer `@aggTrade`, dedup, kalkulasi buy/sell ratio & net delta, serta filter `Big only` |
| `src/panels/ts/TsPanel.tsx` | 407 | UI panel Time & Sales adaptif (side dock / bottom dock) |
| `src/panels/footprint/FootprintTablePanel.tsx` | 1251 | UI dock panel `FP TABLE` dengan `CandleSpine` dan mode heatmap/bar/delta (`>500`) |

### 5.17 Timeline Strip (`src/timeline/`)

| File | Baris | Fungsi |
| --- | ---: | --- |
| `src/timeline/timeCoord.ts` | 125 | Utility `createTimeToX`, deteksi interval bar, dan ekstrapolasi koordinat X melewati candle live |
| `src/timeline/sessions.ts` | 420 | Definisi & kalkulasi sesi `ASIA`/`LDN`/`NY` DST-aware dan boundary lines |
| `src/timeline/sessionLinesPrimitive.ts` | 140 | `SessionLinesPrimitive` untuk garis vertikal batas sesi di chart |
| `src/timeline/news.ts` | 424 | Normalisasi, caching (`tsh_chart_v2_news_cache`), dan clustering marker Economic News |
| `src/timeline/hmr.ts` | 487 | Logika perhitungan dan merge countdown window HMR (High Market Risk) |
| `src/timeline/HmrBadge.tsx` | 88 | Komponen badge status/countdown HMR |
| `src/timeline/HmrSettingsSection.tsx` | 235 | Bagian pengaturan HMR di dalam tab Timeline Settings |
| `src/timeline/TimelineTooltip.tsx` | 132 | Tooltip detail sesi, marker berita ekonomi, dan HMR saat hover |
| `src/timeline/TimelineStrip.tsx` | 707 | Render canvas DPR-aware strip timeline di bawah sumbu waktu chart (`>500`) |

---

## 6. Known Bugs & Operational Decisions

- **Bug / Deferred Fix — Wall Heatmap saat reload dengan `DOM` terbuka:** Pada `src/indicators/wall-heatmap/wallHeatmapPrimitive.ts` (sekitar baris 351), logika `const hidePulled = data.params.hidePulled && data.hasSyncedDomBook;` dapat menyembunyikan trail hasil hydrate dari IndexedDB sebelum snapshot DOM live sejajar. Perlu guard tambahan pada koneksi snapshot DOM awal.
- **Operasional Sementara:** Hindari mengaktifkan `Big Trades` dan `Footprint` secara bersamaan pada chart yang sama sebelum hardening rate-limit cold-start REST `/aggTrades` selesai.

---

## 7. Active TODO & Technical Debt

### 7.1 Data Feed & Reliability
- Cold-start rate-limit hardening REST `/aggTrades`:
  - Koordinasikan antrean `useBigTradesFeed.ts` dan `orderflowFeedCoordinator.ts`.
  - Batasi auto-backfill saat cache kosong dan hormati `Retry-After` (cooldown HTTP `418` `60_000 ms` sudah ada di `orderflowFeedCoordinator.ts` dan `useBigTradesFeed.ts`).
  - Pisahkan error backfill indikator dari status `OFFLINE` topbar.
- Evaluasi lazy-load klines lebih tua dari `PRIMARY_BAR_LIMIT` pada `useAbsorptionFeed.ts`.
- Evaluasi Kline Fallback Volume Profile untuk rentang 2–7 hari tanpa tick lokal akibat batas `-4166`.
- Belum ada store/cache klines ber-volume global lintas modul (`ChartCanvas`, `useAbsorptionFeed`, `useCvdFeed`, `useFootprintFeed`, `useVolumeProfileFeed` masih fetch sendiri; `profileData.ts` memakai cache in-memory lokal).

### 7.2 UI & Polish Minor
- Tag `FRVP tick` di tepi atas menabrak OHLC legend.
- Teks status `"FP · zoom in for Bid x Ask"` tertumpuk candle tinggi.
- Header `L2 DOM` wrap pada lebar panel sempit.

### 7.3 Code Quality & Refactoring (Terverifikasi)
- Hapus duplikat `interface CandleBar` di `src/core/types.ts` (baris 46 dan baris 237).
- Audit/hapus `<div data-header-cell ...>` duplikat/kosong di `src/App.tsx` (sekitar baris 923).
- Pecah bertahap file terbesar (`> 1.000` baris):
  - `src/core/snapshot.ts` (1.455 baris)
  - `src/data/orderflowFeedCoordinator.ts` (1.267 baris)
  - `src/panels/footprint/FootprintTablePanel.tsx` (1.251 baris)
  - `src/drawings/geometry.ts` (1.216 baris)
  - `src/App.tsx` (1.187 baris)
  - `src/drawings/drawingsPrimitive.ts` (1.122 baris)
  - `src/chart/ChartCanvas.tsx` (1.105 baris)
  - `src/drawings/DrawingLayer.tsx` (1.055 baris)
  - `src/indicators/footprint/footprintPrimitive.ts` (1.010 baris)

### 7.4 Deployment & Integration
- Sesuaikan deployment proxy `/api/news` (`api/news.ts`) ke target hosting (Vercel / Cloudflare Worker).
- Evaluasi integrasi `useCvdFeedMeta` pada `CvdSettings.tsx`.
- Evaluasi reset Session DST-aware pada CVD.

---

## 8. Aturan Pemeliharaan Dokumen

- Setelah fitur, refactor, atau bug fix selesai dan terverifikasi, hapus dari daftar TODO aktif dan ringkas di Bagian 3 bila perlu.
- Pindahkan detail implementasi, log verifikasi, dan milestone historis ke `CHANGELOG.md`.
- Perbarui jumlah baris kode dan deskripsi file pada Bagian 5 saat menambah, memecah, atau menghapus modul.
- Jangan menandai fitur selesai/verified sebelum build/typecheck (`npm run build`) dan verifikasi relevan benar-benar dilakukan.
