# TSH-Chart v2 — Development Changelog

Arsip milestone dan keputusan implementasi TSH-Chart v2. Untuk kondisi terbaru, aturan kerja, dan prioritas aktif, baca [`CONTEXT.md`](./CONTEXT.md).

## Fase 1 — Fondasi Terminal, Dockable Panels & Timeline Strip

**Status: Selesai**

- Chart multi-pane Lightweight Charts v5 dengan layout `1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`, snap layout, drag-resize, swap/max pane, free 2D pan, reset axis, dan Jump to Present.
- Topbar hairline `h-9`, symbol search (`/`, `Ctrl+K`), grouped timeframe picker, context menu, fullscreen, Snapshot (`Chart Only` / `Full Workspace`), dan Settings 5 tab.
- L2 DOM melalui REST `/depth` + WS `@depth`; Time & Sales melalui `@aggTrade`, ring buffer/throttle, serta toggle `All` / `Big only`.
- Timeline Strip dengan sesi DST-aware ASIA/LDN/NY, Economic News, dan HMR.
- Persistensi workspace, timeline, news cache, indikator, Big Trades cache, shared orderflow bucket, dan DOM settings.

## Fase 2A — ChartContext, Registry & Indicators Menu

**Status: Selesai**

- `ChartContext` dan `attachChartPrimitive()` untuk mengekspos chart/candle series ke modul indikator.
- Store `tsh_chart_v2_indicators`, katalog indikator, menu Indicators, serta shell modal settings dengan live update dan revert.

## Fase 2B — Big Trades

**Status: Selesai**

- Overlay `@aggTrade` dengan clustering dan filter Qty/USDT.
- Cache hybrid IndexedDB `tsh_chart_v2_big_trades`, retensi 30 hari, cap 50K RAM, dan auto-pruning.
- Windowed backfill 20 menit dan sinkronisasi threshold/unit serta toggle `Big only` dengan `TsPanel`.

## Fase 2C — CVD Sub-Pane

**Status: Selesai**

- Sub-pane hybrid `Candle` / `Line` / `Delta` / `Line+Delta`.
- Anti-flicker series swap, wick historis sub-timeframe dan wick live `@aggTrade`.
- Reset `Daily` / `Session` / `None` dan polaritas warna mengikuti tema.

## Fase 2D — Absorption Detector

**Status: Selesai**

- Tick step mandiri berbasis `getSymbolSpec()`.
- Deteksi Effort-vs-Result mensyaratkan posisi di ujung wick (`atWickEdge && rejected`).
- Hitbox zona dipisahkan dari marker segitiga di luar wick.

### Fase 2D.2 — Shared 1m Bucket Store & Optimasi Absorption

**Status: Selesai**

- **2D.2a:** IndexedDB `tsh_chart_v2_orderflow_buckets`, `Float64Array` stride 4, retensi rolling 7 hari, dan gap tracking coverage.
- **2D.2b:** Singleton ref-counted `acquireOrderflowFeed()` dengan satu WS `@aggTrade`, satu antrean REST backfill, adaptive pacing, backoff `429` / `418`, dan flush berkala.
- **2D.2c:** `AbsorptionSignalEngine` incremental dengan candle closed yang dibekukan; `ensureRange` melalui `visibleTimeRangeChange` dengan debounce.
- **2D.2d:** Advanced thresholds null-safe, `mergeHoldingSignals()` strongest-first greedy clustering, collision suppression saat zoom out, dan badge touch `Nx`.

### Fase 2E — Snapshot Indicator & Sub-Pane Polish

**Status: Selesai**

- Render badge Indicators, garis pemisah pane dan border CSS dari tabel Lightweight Charts v5.
- Penyesuaian jangkar watermark `captureChartOnly()` dan `priceLineVisible: false` pada CVD.

### Absorption Polish — Marker Pin-Extend

**Status: Selesai**

- Pemisahan `zoneBoxes` / `markerBoxes` dan helper `findMarkerAt()`.
- Toggle pin melalui klik marker (`10x6px`, hitbox `18x18px`, hollow vs solid).
- Zona pinned diperpanjang ke tepi kanan viewport; cursor `pointer` saat hover marker.

## Fase 3 — Tick & Orderflow Indicators

**Status: Sedang Berjalan**

### 3A — Footprint Core & Data

**Status: Selesai**

- Kontrak tipe Footprint dan `resolveAutoTickStep()` menggunakan median 120 bar closed.
- `FootprintEngine` incremental dengan POC, diagonal imbalance, min/max delta 1m, dan absorption mandiri.
- `footprintSync.ts` memakai `useSyncExternalStore`.
- `useFootprintFeed.ts` memakai `acquireOrderflowFeed()`, `ensureRange`, dan `countCoveredBars()`.

### 3B — Footprint Renderer & Primitives

**Status: Selesai**

- `footprintPrimitive.ts`: `resolveFootprintColors()`, mode `bid_ask` / `profile` / `delta`, Auto-LOD, dan `findCellAt()`.
- `footprintSummaryPrimitive.ts`: footer `VOL` / `D` / `D%`, sticky gutter 32px, dan collapse heat-bar 18px.
- `FootprintRenderer.tsx`: integrasi engine/feed, tooltip cell/bar, status loading, dan `ensureRange` debounce.

### 3C — Footprint Settings & Registry

**Status: Selesai**

- Settings 2 tab (`Data` / `Plot`), status bar adaptif, Auto/Manual tick, Diagonal Imbalance, Absorption Thresholds, preset warna, dan draft-safe `NumberField`.
- Registrasi `footprintCatalogItem` di `src/indicators/types.ts` dan `src/indicators/registry.ts`.

### 3B/3C Polish — Mode Fidelity & Stacked Imbalance

**Status: Selesai**

- LOD per mode tanpa auto-morph ke `profile`, thin-candle 3–4px, dan fallback bar tanpa data.
- `buildStackedImbalanceZones()` / `drawStackedZones()` dengan holding dashed, label `B·Nx` / `S·Nx`, dan broken dimmed.
- Hide/restore `candleSeries` via `applyOptions()`, status `FP paused` / `FP · zoom in`, serta settings toggle Stacked Imbalance Zones.

### 3D — FP TABLE, Dock & Responsive Layout

**Status: Implementasi selesai; verifikasi visual tertunda**

- `FootprintTablePanel.tsx`: mode `Matrix` / `Bar`, responsive tiers, `ResizeObserver`, `Lvl D`, pinned header, `Sync` / `BxA` / `Delta`, heatmap, imbalance, POC, absorption, dan observer token `--tsh-*`.
- Integrasi dock `fp`, tombol topbar FP, `activePaneId`, serta toggle `showCandleOverlay` dan `showTooltip`.

### 3D Polish — Candle Spine di Tengah Bid x Ask

**File berubah:** `src/panels/footprint/FootprintTablePanel.tsx`.

**Ditambah/diubah:**

- Komponen `CandleSpine` menginterpolasi wick/body secara kontinu antar-row menggunakan `bottom: -1px`.
- Menangani doji dan flat bar.
- Marker close (`h-0.5 bg-(--tsh-text-primary)`) melampaui lebar body.
- Mode `Bar`: spine di tengah kolom `Bid x Ask`, dock L/R/B, lebar 10px/12px, tooltip OHLC.
- Mode `Matrix`: spine pada dock B, `min-w-27`, overlay absolute di dalam `td relative isolate`, termasuk sel `!lvl` berbasis `bucketBounds`.
- Mode `Delta` tidak diubah.

**Keputusan teknis:**

- Warna candle mengikuti `colors.candleUp` / `colors.candleDown` dari tema aktif.
- Marker close memakai `--tsh-text-primary` agar kontras pada candle bullish maupun bearish dan tidak berbenturan dengan highlight POC.
- Pada mode `Bar`, `py-0.5` dipindahkan ke cell teks agar spine dan heatmap tersambung mulus antar-row.

**Belum selesai:** verifikasi visual mode `Bar` (dock sempit/lebar) dan `Matrix` pada `Obsidian Dark` serta `Paper Light`; refactor `FootprintTablePanel.tsx`.

### Footprint Hardening — WS, Cache Flush & Rollover

**File berubah:**

- `src/data/binance.ts`
- `src/data/orderflowFeedCoordinator.ts`
- `src/indicators/footprint/useFootprintFeed.ts`

**Ditambah/diubah:**

- Guard `ws !== socket`, `scheduleReconnect()`, `try/catch` JSON parse, dan watchdog untuk socket non-OPEN (`CONNECTING` / `CLOSING`) pada `subscribeAggTradeStream` dan `subscribeKlineStream`.
- `flushNow()` memakai `try/catch`, rollback `coverageDirty` / `hot.dirty`, dan menunda evict `hotMinutes`.
- `mergeCandleIntoList()` mencegah race `runInit` vs `onCandle`.
- Rollover tail-resync otomatis (`limit=10`, grace 10s, cooldown 20s) di `useFootprintFeed.ts`.

**Keputusan teknis:** `createHotMinute()` `idRanges` tidak dikosongkan karena skema IndexedDB hanya menyimpan `minTradeId` / `maxTradeId`; mengosongkannya berisiko double-count saat overlap backfill.

### 3E — Auto Volume Profile

**Status: 3E.1–3E.3 diimplementasikan; 3E.4 tersisa**

- Profile mirror pada satu garis poros di awal periode, menggunakan shared 1m bucket store tanpa request WS/REST `@aggTrade` tambahan.
- Periode v1: `Daily` / `Session`; `Weekly` / `Monthly` direncanakan di 3E.4.
- Day Anchor: `UTC 00:00` (default sementara) / `NY 17:00` / `Asia Open`.
- Session Filter: `All` / `Asia` / `LDN` / `NY`.
- Profile Mode: `Vol + Delta` / `Volume` / `Delta`; opsi developing, developing anchor, previous/developing levels, Value Area, Row Step, History Periods, dan Profile Width.
- Tier 1: tick data dari `tsh_chart_v2_orderflow_buckets` (rolling 7 hari). Tier 2: optional kline fallback untuk histori lebih tua, ditandai `tick` / `est`; jangan membuat Delta palsu dari kline.

#### 3E.1 — Core & Data

**File baru:** `types.ts`, `vpMath.ts`, `useVolumeProfileFeed.ts` di `src/indicators/volume-profile/`.

- Kontrak tipe/default/sanitizer `VolumeProfileParams` untuk Daily/Session.
- `buildVpPeriods()` DST-aware melalui `src/timeline/sessions.ts`.
- `resolveVpRowStep()` auto target rows dengan cap 400.
- Value Area 2-bar klasik, `kline_est` tanpa Delta palsu untuk periode di luar tick coverage, dan `buildVpExtendedLevels()` untuk `current_period` / `until_touched`.
- `VolumeProfileEngine` incremental dan feed berbasis shared coordinator + klines rollover resync + paginated Tier 2 `fetchKlines`.

**Keputusan teknis:** lifecycle `orderflowFeedCoordinator` dipisah per symbol dari klines `[symbol, timeframe]` agar pergantian timeframe tidak memutus feed. Default sementara: Day Anchor UTC 00:00, Previous Levels Current Period, Profile Mode Vol + Delta. `historyPeriods` menghitung periode selesai ditambah satu developing period jika aktif.

#### 3E.2 — Renderer & Primitive

**File baru:** `vpPrimitive.ts`, `VolumeProfileRenderer.tsx`.

- `VolumeProfilePrimitive`: `zOrder: bottom`, mirror `vol_delta`, mode `volume` dan `delta`, developing anchor `right_edge`, VA band, extended levels, touch dot, label sumber `tick` / `est` / `mix`, fallback data/coordinate, dan `findRowAt()`.
- `VolumeProfileRenderer`: sinkronisasi engine/feed meta, tooltip memakai token `--tsh-*`, status indikator di kiri bawah pane.

**Keputusan teknis:** `resolveVpColors()` membaca CSS variable `--tsh-*` dan mendeteksi tema via luminance `--tsh-canvas`. Mode `delta` menyembunyikan VA/POC/VAH/VAL; periode `kline_est` memberi notice `no delta (est)`.

#### 3E.3 — Settings & Registry

**File baru:** `VolumeProfileSettings.tsx`, `index.ts`.

**File berubah:** `src/indicators/types.ts`, `src/indicators/registry.ts`.

- Modal settings 2 tab (`Data` / `Plot`) dengan status bar adaptif (`Pause` / `Resume` / `Retry` / `Scan older` + backoff countdown).
- Kontrol kondisional Daily/Session, Profile Mode, Developing Anchor, Row Step Auto/Manual per symbol, Kline Fallback, Previous Levels, opacity, dan color override.
- Registrasi indikator `volume_profile` dengan category `orderflow`.

**Keputusan teknis:** color field memakai native `<input type="color">` + hex + `Auto` agar tidak bergantung pada asumsi API `ColorPicker.tsx`.

**Sisa 3E.4:** Weekly/Monthly, IndexedDB Daily Rollup Cache 30–90 hari, dan opsi estimasi Delta fallback kline.

### Fix — Binance /aggTrades Error 400 (-4166)

**Status: Selesai**

**File berubah:** `src/data/binance.ts`, `src/data/orderflowFeedCoordinator.ts`.

- Mengekspor field `code` numerik pada error `fetchAggTradesPage`.
- Handler `status === 400 && code === -4166` menghentikan backfill histori secara bersih (`reachedHistoryStart = true`, clear backoff/error).
- `stepForwardGap()` meng-clamp `effectiveStartSec` dengan margin 2 menit di bawah batas 48 jam (`AGG_TRADES_MAX_WINDOW_SEC`).

**Keputusan teknis:** `-4166` adalah batas histori REST Binance, bukan kegagalan koneksi; status FP TABLE dan Volume Profile harus tetap normal.

## Fase 4 — Drawing Tools

**Status: Sedang Berjalan**

### 4A — Drawing Core + 4 Basic Tools

**Status: Implementasi selesai; verifikasi build dan interaksi tertunda**

**File baru:**

- `src/drawings/types.ts`
- `src/drawings/storage.ts`
- `src/drawings/geometry.ts`
- `src/drawings/drawingsPrimitive.ts`
- `src/drawings/DrawingLayer.tsx`
- `src/drawings/DrawingToolbar.tsx`

**File berubah:**

- `src/App.tsx` (import modul drawing, tombol toggle `DRAW` di `<header>`, rail `DrawingToolbar` `w-9` di luar `DockableWorkspace`, mount `DrawingLayer` di `renderPaneIndicators`).

**Ditambah/diubah:**

- 4 tool dasar (`Trendline`, `Horizontal Ray`, `Ray`, `Rectangle`) plus mode `Select/Cursor`.
- Left vertical rail `w-9` di tepi paling kiri di luar dock kiri agar tidak bertabrakan dengan panel DOM/T&S/FP; tombol toggle `DRAW` di topbar (`toolbarVisible` tersimpan di `localStorage`).
- Persistensi `tsh_chart_v2_drawings` (`version: 1`, `toolbarVisible`, `magnetEnabled`, `bySymbol`) dengan sanitasi data saat load.
- Sinkronisasi real-time multi-pane via `useSyncExternalStore` dan lintas tab via event `storage`.
- Create, select, drag/move body, resize node, dan delete.
- Ekstrapolasi koordinat X melewati candle live menggunakan `createTimeToX` dan `detectBarIntervalSec` dari `src/timeline/timeCoord.ts` (fallback `TIMEFRAME_SECONDS[timeframe]`), serta clipping segment/ray via Liang-Barsky (`clipLineToBounds`).
- Magnet OHLC opsional (threshold `40px`) dengan indikator snap square.
- Price axis label di sisi kanan saat `horizontal_ray` dipilih atau di-hover.
- Lock sementara scroll/zoom chart (`handleScroll` dan `handleScale` via `applyOptions`) selama drag aktif.
- Keyboard shortcut `Esc`, `Delete`, `Backspace`, dan `Ctrl+Z` / `Cmd+Z` khusus pada pane aktif (diabaikan saat fokus di `INPUT`, `TEXTAREA`, `SELECT`, atau elemen `contentEditable`).

**Keputusan teknis:**

- Setelah selesai menggambar 1 shape, tool otomatis kembali ke mode `select` dan shape baru langsung terpilih.
- `activeTool` bersifat global untuk semua pane; state interaksi (`selectedId`, `hover`, `draft`, `snapMarker`) terisolasi per `paneId`.
- Undo stack di-scope per `symbol` dengan batas maksimum 50 aksi.
- `ChartCanvas.tsx` dan `MultiChartGrid.tsx` tetap agnostik terhadap logika drawing (integrasi lewat `ChartContext`, `attachChartPrimitive()`, dan `renderPaneIndicators`).

**Belum selesai:**

- Build dan TypeScript typecheck (`tsc --noEmit && npm run build`).
- Verifikasi visual di tema `Obsidian Dark` dan `Paper Light` (termasuk label harga axis kanan untuk `horizontal_ray`).
- Verifikasi interaksi multi-pane (2 pane pair sama sync real-time, ganti pair tidak campur data, drag melewati candle live, dock `left` terbuka tidak bertabrakan dengan rail `w-9`).

## Fase 5 — Multi-Exchange Adapter

**Status: Opsional / Parkir**

Ditunda sampai kebutuhan lintas bursa muncul (misalnya Spot CVD atau Aggregated Liquidations dari Bybit/OKX). Prioritas saat ini tetap indikator dan stabilitas internal di atas Primary Feed Binance.
