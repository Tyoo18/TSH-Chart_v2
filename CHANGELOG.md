# TSH-Chart v2 — Development Changelog

Arsip milestone dan keputusan implementasi TSH-Chart v2. Untuk kondisi terbaru, aturan kerja, dan prioritas aktif, baca [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md).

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

- Registrasi indikator `volume_profile` dengan category `volumes`.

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

## Rekap Fase 4A — Drawing Tools (Awal s/d Terkini)

### 1. Selesai Diimplementasikan

#### Batch 1 — Drawing Core + 4 Basic Tools (Committed)

- Modul baru `src/drawings/`: `types.ts`, `storage.ts`, `geometry.ts`, `drawingsPrimitive.ts`, `DrawingLayer.tsx`, `DrawingToolbar.tsx`.

- Integrasi `src/App.tsx`: left vertical rail `DrawingToolbar` (`w-9`) di tepi paling kiri di luar `DockableWorkspace` sisi `left`, toggle toolbar di `<header>`, dan mount `DrawingLayer` via `renderPaneIndicators` (`ChartCanvas.tsx` & `MultiChartGrid.tsx` tetap agnostik).

- 4 tool aktif (`Trendline`, `Horizontal Ray`, `Ray`, `Rectangle`) + `Select/Cursor` (auto-reset ke `select` & auto-select shape setelah selesai gambar).

- Persistensi `tsh_chart_v2_drawings` (`version: 1`, `toolbarVisible`, `magnetEnabled`, `bySymbol`) dengan sanitasi saat load.

- Sinkronisasi real-time multi-pane (`useSyncExternalStore`) dan lintas tab (`storage` event); `activeTool` global lintas pane, sementara `selectedId`, `hover`, `draft`, dan `snapMarker` terisolasi per `paneId`.

- Interaksi core: create, select, drag/move body, resize node, delete, magnet OHLC opsional (threshold `40px` + indikator snap square), axis label harga kanan untuk `horizontal_ray`, dan lock sementara scroll/zoom saat drag.

- Koordinat & clipping: ekstrapolasi X melewati candle live via `createTimeToX` / `detectBarIntervalSec` dari `src/timeline/timeCoord.ts` (fallback `TIMEFRAME_SECONDS[timeframe]`), plus clipping segment/ray via Liang-Barsky (`clipLineToBounds`).

- Undo stack per `symbol` (maks 50 aksi) dan shortcut dasar di pane aktif: `Esc`, `Delete`, `Backspace`, `Ctrl+Z` / `Cmd+Z` (diabaikan saat fokus di input/textarea/select/contentEditable).

#### Batch 2 — 4A Polish: Rectangle 8-Handle, QoL Shortcuts & Header Toggle (Siap Commit)

- File berubah: `src/drawings/storage.ts`, `src/drawings/geometry.ts`, `src/drawings/drawingsPrimitive.ts`, `src/drawings/DrawingLayer.tsx`, `src/drawings/DrawingToolbar.tsx`, `src/App.tsx`.

- Rectangle upgraded dari 2 titik sudut menjadi 8 handle (4 sudut `7x7` + 4 sisi tengah `5x5`: `nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) lewat `getVisibleRectHandles()`, auto-hide midpoint saat rentang sisi `< 22px`, dan cursor resize adaptif (`nwse-resize`, `nesw-resize`, `ns-resize`, `ew-resize`).

- Redo stack per `symbol` (maks 50 aksi), auto-clear saat ada mutasi baru, plus tombol Redo di `DrawingToolbar`.

- Guard `drawingsPointsEqual()` agar klik-lepas tanpa perpindahan tidak mengotori stack undo/redo.

- Shortcut QoL pada pane aktif: `Ctrl+Shift+Z` / `Ctrl+Y` (Redo), `Ctrl+D` / `Cmd+D` (Duplicate offset +2 bar / +14px), `Ctrl+C` (Copy ke internal clipboard, skip jika ada seleksi teks), `Ctrl+V` (Paste dengan cascading offset khusus symbol yang sama).

- Modifier `Shift`: kunci sudut kelipatan 45 derajat (`Trendline` / `Ray`), rasio 1:1 persegi (`Rectangle`), dan kunci sumbu horizontal/vertikal dominan saat drag body; preview langsung update saat `Shift` ditekan/dilepas.

- `DrawingToolbarToggle` dipindah dari samping `IndicatorsMenu` ke tepi paling kiri `<header>` (kiri logo `TSH-Chart`), menjadi icon-only `w-9` dengan `border-r` langsung di `<button>` agar sejajar lurus dengan rail kiri `w-9` tanpa nesting `data-header-cell`.

### 2. Belum Selesai / Belum Terverifikasi

#### Sisa Langsung dari Laporan Tes Awal 4A

- \[ \] Perombakan detail icon `DrawingToolbar` (termasuk icon toggle header).

- \[ \] Integrasi rail kiri `DrawingToolbar` ke `src/core/snapshot.ts` agar hasil snapshot tidak menyisakan ruang kosong di sisi kiri.

#### Verifikasi 4A yang Belum Tercatat Lolos

- \[x\] Konfirmasi lolos `tsc --noEmit && npm run build` setelah Batch 1 & Batch 2.

- \[x\] Cek visual `Obsidian Dark` (sudah lihat layout awal) dan `Paper Light` (belum dicek).

- \[x\] Cek kasus tepi interaksi: 2 pane pair sama sync real-time, ganti pair tidak mencampur drawing, drag node/body melewati candle live, axis label `horizontal_ray`, dan rail `w-9` berdampingan dengan dock `left` terbuka.

- \[x\] Pastikan catatan `CONTEXT.md` dan `CHANGELOG.md` di repo sudah diperbarui dengan Batch 1 & Batch 2.

### 4A Polish — Port Icon v1 & Refinement Left Rail

**Status: Implementasi selesai; menunggu build/typecheck dan verifikasi visual**

**File baru:**

- `src/drawings/icons.tsx`

**File berubah:**

- `src/drawings/DrawingToolbar.tsx`

**Ditambah/diubah:**

- Port icon tool 4A dari TSH-Chart v1 (`viewBox="0 0 18 18"`, `strokeWidth="1.4"`, `strokeLinecap="round"` / `strokeLinejoin="round"`): `CursorToolIcon`, `TrendlineToolIcon`, `HorizontalRayToolIcon` (diambil dari `RayToolIcon` v1), dan `RectToolIcon`.

- Tambah `RayToolIcon` miring 45 derajat dengan grammar stroke/node selaras dengan `TrendlineToolIcon` v1 (tidak ada di v1).

- Inline icon utility (`MagnetIcon`, `UndoIcon`, `RedoIcon`, `TrashIcon`) mengikuti proporsi v1 tanpa menambah dependency `lucide-react`.

- `DrawingToolbarToggle` memakai `TrendlineToolIcon` (`h-4 w-4`).

- Layout `DrawingToolbar` disesuaikan ke pola v1 (`w-9` tetap agar sejajar dengan toggle header): tombol full-width `h-8`, indikator aktif bar vertikal `w-0.5` di sisi kiri (`bg-(--tsh-accent)`), hairline divider penuh `h-px w-full`, serta blok utility (`Undo`, `Redo`, divider, `Magnet`, `Trash`) dipaku di bawah dengan `justify-between`.

**Belum selesai:**

- Verifikasi build/typecheck (`tsc --noEmit && npm run build`) dan cek visual `Obsidian Dark` / `Paper Light`.

- Integrasi rail kiri `DrawingToolbar` ke `src/core/snapshot.ts`.

### 4B — Measure & Position Tools

**Status: Implementasi selesai; menunggu build/typecheck dan verifikasi visual/interaksi**

**File baru:**

- `src/drawings/measure.ts`

**File berubah:**

- `src/drawings/types.ts`
- `src/drawings/icons.tsx`
- `src/drawings/storage.ts`
- `src/drawings/geometry.ts`
- `src/drawings/drawingsPrimitive.ts`
- `src/drawings/DrawingToolbar.tsx`
- `src/drawings/DrawingLayer.tsx`

**Ditambah/diubah:**

- 4 tool baru aktif di `DrawingToolbar`: `Fib Retracement`, `Price Range`, `Long Position (R:R)`, dan `Short Position (R:R)` dengan grup divider setelah `Select` dan `Price Range`.
- `measure.ts`: kalkulasi Fib (`0`, `0.236`, `0.382`, `0.5`, `0.618`, `0.786`, `1`), `Price Range` (selisih harga, `%`, bar, durasi ringkas), `Position` (jarak/persen SL & TP, R:R, qty, notional USDT, estimasi profit USDT), dan formatter compact lokal `src/drawings/`.
- Persistensi `defaultRiskUsd` (default `$100`) di `tsh_chart_v2_drawings`, sanitasi validasi urutan TP/Entry/SL positif, serta `setDefaultRiskUsd()` / `updateDrawingRiskUsd()` yang masuk stack undo/redo.
- Render canvas `DrawingsPrimitive`: Fib golden zone `0.5–0.618` + anti-overlap label; Price Range box directional + panah vertikal + badge harga/`%`/bar/durasi; Long/Short Position zona TP/SL + label adaptif + 3 price axis view (Entry/TP/SL) saat dipilih/hover.
- Placement Long/Short Position 1-klik (default 1:2 R:R, lebar 24 bar) dengan 4 handle (`entry`, `tp`, `sl`, `right`) anti-crossing dan guard anti-negatif.
- Inline `PositionRiskBar` via portal di atas pane aktif saat posisi dipilih: edit Risk USDT per posisi, tombol `Def` (simpan default global), `Rst` (kembali ke default), plus ringkasan R:R, size USDT/qty, dan profit TP.
- Icon `FibToolIcon`, `LongPosToolIcon`, `ShortPosToolIcon` dari TSH-Chart v1; `PriceRangeToolIcon` custom `18x18` selaras.

**Belum selesai:**

- Verifikasi build/typecheck (`tsc --noEmit && npm run build`).
- Cek visual `Obsidian Dark` & `Paper Light` serta interaksi semua 4 tool baru (termasuk resize TP/SL/right edge, edit inline Risk USDT, `Def`/`Rst`, Undo/Redo, multi-pane sync).
- Evaluasi pemecahan file >500 baris di `src/drawings/` (`storage.ts`, `geometry.ts`, `drawingsPrimitive.ts`, `DrawingLayer.tsx`).
- Sisa 4A: integrasi rail kiri `DrawingToolbar` ke `src/core/snapshot.ts`.

### 4C — Orderflow Drawing (FRVP & AVP)

**Status: Implementasi selesai; menunggu build/typecheck setelah fix dan verifikasi visual/interaksi**

**File baru:**

- `src/drawings/profile/profileColors.ts`
- `src/drawings/profile/profileData.ts`
- `src/drawings/profile/profilePrimitive.ts`
- `src/drawings/profile/ProfileControlBar.tsx`

**File berubah:**

- `src/drawings/types.ts` (kontrak tipe & factory `FRVP`/`AVP`, `AvpStyle`, `ProfileMode`, `ProfileSide`, type guard)
- `src/drawings/storage.ts` (`updateFrvpSettings`, `updateAvpSettings`)
- `src/drawings/geometry.ts` (`getProfileHandlePoints`, dukungan `plot.height` pada `hitTestDrawings`)
- `src/drawings/icons.tsx` (`FrvpToolIcon`, `AvpToolIcon`)
- `src/drawings/DrawingToolbar.tsx`
- `src/drawings/DrawingLayer.tsx`

**Ditambah/diubah:**

- 2 tool orderflow baru aktif di `DrawingToolbar` dengan divider grup setelah `Short Position`: `FRVP` (Fixed Range Volume Profile) dan `AVP` (Anchored Volume Profile).
- `profileData.ts`: hook `useRangeProfiles()` memakai ulang `buildPeriodProfile` dari `vpMath` dan shared feed `acquireOrderflowFeed()` tanpa menambah WS/REST `@aggTrade`; fallback `kline_est` lewat `fetchKlines()` (`5m` untuk rentang <= 36 jam, `15m` untuk rentang lebih panjang) dengan cache in-memory per `${symbol}:${tf}`, range merging, cap `4000` bar, debounce network `220ms`, throttle recompute `220ms`, dan live tick `AVP` tiap `15s`.
- `profileColors.ts`: palet default `Obsidian Dark`/`Paper Light` untuk `FRVP` dan `AVP`, `AVP_COLOR_FIELDS` (7 field: `upColor`, `downColor`, `vaUpColor`, `vaDownColor`, `pocColor`, `vaLineColor`, `anchorLineColor`), serta helper `resolveAvpColors()`, `resolveFrvpPalette()`, dan `hexToRgba()`.
- `profilePrimitive.ts`: `ProfilePrimitive` terpisah dari `DrawingsPrimitive` dengan pane view `bottom` (fill area/VA/histogram) dan `top` (garis anchor/border, POC/VAH/VAL, tag sumber `tick`/`mix`/`est`, handle resize/drag), plus 3 price axis view (`POC`, `VAH`, `VAL`) saat dipilih/hover.
  - `FRVP`: mode `vol_delta` / `volume` / `delta`, sisi `left` / `right`, tanpa fabrikasi Delta saat `kline_est` (mode `delta` menyembunyikan VA/POC dan menampilkan pesan `Delta unavailable (est)`).
  - `AVP`: histogram volume-only edge-aligned di sisi `left`/`right` viewport, buy/sell split hanya saat data tick tersedia (fallback netral saat `kline_est`), serta kustomisasi 7 warna.
- `ProfileControlBar.tsx`: portal toolbar di atas pane aktif saat `FRVP`/`AVP` dipilih — badge sumber (`TICK`/`MIX`/`EST`/`NONE`), toggle mode `V+D`/`Vol`/`D` khusus `FRVP`, toggle sisi `L`/`R`, total volume compact, serta popover `Style` (7 color picker + `Reset`) khusus `AVP` dengan debounce simpan `150ms`.
- `DrawingLayer.tsx`: attach/sync `ProfilePrimitive` dan `useRangeProfiles`, placement 1-klik `avp` dan 2-klik `frvp` (guard anti range nol-detik), penerusan `plot.height` ke `hitTestDrawings()`, mirror `setHover()` ke `profilePrimitiveRef`, dan render `ProfileControlBar`.

**Fix TypeScript saat integrasi:**

- `src/drawings/profile/profilePrimitive.ts`: hapus kondisi redundant `!(isEstOnly && mode === "delta")` (`ts(2367)`) pada `showVaPoc` dan tambah guard `if (!mapper) return;` (`ts(2345)`) di `renderLayer()`.

**Belum selesai:**

- Konfirmasi lolos `npx tsc --noEmit && npm run build`.
- Verifikasi visual `Obsidian Dark` & `Paper Light` serta interaksi `FRVP` (`V+D`/`Vol`/`D`, sisi `L`/`R`, `tick`/`mix`/`est`, drag handle) dan `AVP` (1-klik, sisi `L`/`R`, 7 warna + `Reset`, Undo/Redo, multi-pane sync).
- Evaluasi pemecahan `src/drawings/profile/profilePrimitive.ts` (>700 baris) dan pembaruan status file di `src/drawings/`.
- Sisa 4A: integrasi rail kiri `DrawingToolbar` ke `src/core/snapshot.ts`.

### Fix Snapshot — DrawingToolbar Rail, Dock SVG & Chart Overlays

**Status: Implementasi selesai; visual `Full Workspace` `Obsidian Dark` 2x1 terverifikasi**

**File berubah:**

- `src/drawings/DrawingToolbar.tsx` (tambah atribut `data-drawing-toolbar` di `<aside>`)
- `src/core/snapshot.ts`

**Ditambah/diubah:**

- `serializeSvgToImage()` resolve computed `stroke`/`fill` pada `SVGGeometryElement` + helper `preloadSvgImages()`.
- `drawDomSubtree()` mendukung elemen `<svg>` dengan tetap menghormati `opacity` dan `clip`.
- `drawExtraChartOverlays()` merender overlay HTML lain di dalam `[data-chart-root]` (termasuk status redup `FP ...` / `ABS ...`) tanpa double-draw `table`, `canvas`, `[data-timeline-strip]`, atau `[data-chart-*]`.
- `drawChartContainer()` ditambah `ctx.clip()` dan `textBaseline = "middle"` pada HUD OHLC agar tidak mepet tepi atas.
- `drawDockPanel()` dibuat async dengan opsi `drawOuterBorder` untuk reuse di rail kiri `[data-drawing-toolbar]`; `captureFullWorkspace()` menggambar `headerEl` paling akhir agar hairline `border-b` tidak terpotong.

**Belum selesai:** cek `Chart Only`, `Paper Light`, konfirmasi `tsc --noEmit && npm run build`, dan evaluasi pemecahan `src/core/snapshot.ts` (>1.250 baris).

### Parkir 4C — Prioritas Kembali ke Edge Utama

- Visual `FRVP`/`AVP` dan `Short Position` pada `Obsidian Dark` sudah jalan & usable; polish minor (tag `FRVP tick` nabrak OHLC legend, cek `Paper Light` & `Price Range`) diparkir.
- Next focus dicatat sebagai **Fase 5 — Absorption Zone Rail & Proximity** di `CONTEXT.md`.

#### Catatan Di Luar Scope 4A (Masih Terbuka)

- Cleanup kecil yang ketahuan saat cek file: duplikat `<div data-header-cell>` kosong di `src/App.tsx` (baris 926–931), duplikat `interface CandleBar` di `src/core/types.ts` (baris 46–53 vs 232–242), duplikat `setProperty("--tsh-accent")` / `setProperty("--tsh-accent-fg")` di `src/core/theme.ts` (baris 167–170), dan header `DOM` / `FP TABLE` yang wrap di panel sempit.

- Verifikasi Fase 3 (Candle Spine mode `Bar`/`Matrix` di semua dock & tema, Volume Profile Daily/Session/developing anchor/previous levels/kline fallback).

- Roadmap berikutnya: 4B (`Fib Retracement`, `Price Range`, `Long Position`, `Short Position`), 4C (`FRVP`, `AVP`), 4D (`Paper Trade & Auto-Journal`), dan 3E.4 (`Weekly/Monthly VP` + rollup cache).

## Fase 6 — Multi-Exchange Adapter

**Status: Opsional / Parkir**

Ditunda sampai kebutuhan lintas bursa muncul (misalnya Spot CVD atau Aggregated Liquidations dari Bybit/OKX). Prioritas saat ini tetap indikator dan stabilitas internal di atas Primary Feed Binance.

## PWA (`TSH-Chart`), Mobile Layout & Snapshot Popover Fix

**Status: Selesai**

- Mengaktifkan PWA resmi dengan nama `TSH-Chart` di `index.html` (`title`, `manifest`, `theme-color`, `apple-touch-icon`, `viewport-fit=cover`, dan meta web app capable), menambahkan `favicon.svg` ke `public/manifest.webmanifest`, memperbarui `public/sw.js` ke `tsh-chart-shell-v2` (cache `favicon.svg`, skip `/api/`, fallback navigasi offline ke `/`), serta mendaftarkan `/sw.js` pada build produksi di `src/main.tsx`.

- Menyinkronkan `<meta name="theme-color">` ke `--tsh-surface` di `applyThemeCssVars()` (`src/core/theme.ts`) dan menghapus duplikat `setProperty("--tsh-accent")` / `setProperty("--tsh-accent-fg")`.

- Menyesuaikan layout mobile (`< 640px`): safe-area inset pada root `src/App.tsx`, header `h-10 sm:h-9` scrollable tanpa scrollbar, `overflow-y-auto no-scrollbar` pada `DrawingToolbar.tsx`, popover `fixed` dengan offset safe-area untuk `Timeframe`, `LayoutPicker`, `SnapShotPopover`, dan `IndicatorsMenu`, `overscroll-behavior: none` + `touch-action: manipulation` di `src/index.css`, serta bottom-sheet bertab di `DockableWorkspace.tsx` agar chart tetap full width di mobile.

- Memperbaiki clipping popover header (termasuk `SnapShotPopover`) di desktop akibat `overflow-x-auto` dengan mengganti menjadi `overflow-x-auto no-scrollbar sm:overflow-visible` di `src/App.tsx`.

- Menambahkan `ctx.clip()` pada `drawWorkspaceHeader` di `src/core/snapshot.ts` agar header mobile yang ter-scroll tidak menggambar di luar area header, menaikkan timeout `URL.revokeObjectURL` ke `5000ms` untuk keandalan download di mobile PWA, dan memperbesar tinggi tombol snapshot di mobile (`h-8 sm:h-7`).

## Price Alerts, L2 DOM Upgrade & Wall Heatmap (Official)

**Status: Selesai**

- **Price Alerts (`src/alerts/`):** Garis alert horizontal draggable via `ISeriesPrimitive` (`AlertLinesPrimitive`), mode `cross_above` / `cross_below` / `both`, monitor `@bookTicker` lintas symbol, inline floating top control bar (`AlertLayer.tsx`), toast bottom-left di dalam area chart (`AlertToastStack.tsx`), bunyi chime Web Audio opsional, serta notifikasi PWA via `ServiceWorkerRegistration.showNotification()` + handler `notificationclick` di `public/sw.js` (`tsh-chart-shell-v3`).

- **L2 DOM Upgrade (`src/panels/dom/`):** Menambah opsi kedalaman `50L` dan `100L`, mengaktifkan scroll vertikal independen untuk `Asks` (`flex-col-reverse` terkunci dekat `SPREAD`) dan `Bids`, serta menambahkan bridge read-only `domSync.ts`.

- **Wall Heatmap Official (`src/indicators/wall-heatmap/`):** Dipromosikan dari Beta menjadi fitur resmi `Wall Heatmap` — menampilkan rolling trail dan ekstensi live tembok besar dari `domSync.ts`, filter threshold dinamis mengikuti `L2 DOM`, dan filter anti-noise `Min persist` (`Off`, `30s`, `60s`, `2m`, `5m`) dengan toleransi 1 snapshot flicker.

- **Indicators Menu Grouping (`src/indicators/IndicatorsMenu.tsx`):** Mengelompokkan daftar indikator dengan header kategori (`Orderflow`, `Volumes`) saat tab `All` aktif.

## Wall Heatmap Bitmap Dither & Performance Overhaul (Official)

**Status: Selesai**

- **Indicators Category & Wrap Fix:** Memindahkan `CVD` dan `Volume Profile` ke `category: "volumes"` (`src/indicators/cvd/index.ts`, `src/indicators/volume-profile/index.ts`), menambahkan `overflow-x-hidden pr-1.5` serta `whitespace-normal break-words` di `src/indicators/IndicatorsMenu.tsx` agar deskripsi tidak terpotong mewarisi `whitespace-nowrap` dari header.

- **Ordered Bayer 4×4 Bitmap Dither (`src/indicators/wall-heatmap/`):** Menambah `renderStyle: "dither" | "solid"` (default `"dither"`) dan `dotSize` (`1px–4px`, default `2px`) di `types.ts` serta toggle/slider di `WallHeatmapSettings.tsx`.

- **CanvasPattern Cache & Dual-Encoding (`wallHeatmapPrimitive.ts`):** Mengganti loop `fillRect` per dot menjadi `DitherPatternCache` berisi 16 level tile `CanvasPattern` Bayer `4×4` (1x `fillRect` per band tembok) + horizontal culling agar pan/zoom tetap ringan. Menambahkan dual-encoding (dither density + opacity + subtle lightness boost di dark theme) sehingga tembok besar langsung menonjol tegas dibanding tembok tipis.

## Speed of Tape (SoT) — Panel L2 DOM

**Status: Implementasi selesai; menunggu verifikasi visual/interaksi lokal**

**File baru:** `src/panels/dom/useSpeedOfTape.ts`, `src/panels/dom/SpeedOfTapeStrip.tsx`.

**File berubah:** `src/core/types.ts`, `src/data/binance.ts`, `src/panels/dom/DomPanel.tsx`, `README.md`, `CONTEXT.md`, `CHANGELOG.md`.

- Menambah `tradeCount?: number` (`l - f + 1`) pada `AggTrade` dan mem-parse `f`/`l` di `fetchRecentAggTrades`, `fetchAggTradesPage`, serta `subscribeAggTradeStream` tanpa membuka WebSocket baru.
- `useSpeedOfTape.ts`: memakai `subscribeAggTradeStream` (`aggTradePool` shared), dedup `trade.id`, ring buffer per detik `300s` (baseline 5m), metrik `Trades/s` (default) / `USDT/s`, window `1s`/`5s`/`10s` (default `5s`), spike default `2×`, reset ke `warming up` saat ganti pair/reconnect, dan throttle update UI maksimal 4×/detik (`250ms`).
- `SpeedOfTapeStrip.tsx`: strip tipis terpisah di atas header `PRICE`/`SIZE`/`USDT` (side-dock & bottom-dock). Bar beli/jual dan angka per sisi langsung tampil; kelipatan rata-rata dan highlight spike (`--tsh-highlight`) aktif setelah 60 detik data dengan baseline terus bertambah hingga 5 menit. Popover setting tersimpan di `localStorage` (`tsh-chart:sot-settings:v1`).
- Merapikan perbedaan dokumentasi (`api/news.ts` di `README.md`, cache `tsh-chart-shell-v5` dan jumlah baris file di `CONTEXT.md`, kategori `volumes` untuk `volume_profile` di `CHANGELOG.md`).

## TPO (Market Profile) — Indikator Orderflow

**Status: Implementasi selesai; menunggu verifikasi visual/hitungan manual**

**File baru:** `src/indicators/tpo/index.ts`, `types.ts`, `tpoMath.ts`, `useTpoFeed.ts`, `tpoPrimitive.ts`, `TpoRenderer.tsx`, `TpoSettings.tsx`.

**File berubah:** `src/indicators/types.ts`, `src/indicators/registry.ts`, `README.md`, `CONTEXT.md`, `CHANGELOG.md`.

- Sumber data murni dari candle `30m` (`fetchKlines` + pooled `subscribeKlineStream("30m")`, bukan bucket 1m).
- 48 periode per hari (`A`–`Z`, lalu `a`–`v`), jam mulai sesi UTC dapat dipilih (`00:00`–`23:00 UTC`, default `00:00 UTC` / `07:00 WIB`).
- Ukuran baris kelipatan `tickSize` (auto per pair / manual via `symbolScopedKeys`).
- Kalkulasi `POC` (tie-break terdekat tengah range sesi), `Value Area` 70% (ekspansi 2 baris dari POC), `Initial Balance` (periode `A` dan `B`), dan `Single Prints` (baris 1 huruf).
- Mode `collapsed` (default) dan `split` per periode 30m dengan fallback otomatis ke blok saat di-zoom out.

## Open Interest (OI) — Sub-Pane Indikator

**Status: Implementasi selesai; menunggu verifikasi CORS/API dan visual lokal**

**File baru:** `src/indicators/open-interest/index.ts`, `types.ts`, `oiApi.ts`, `oiCache.ts`, `oiPoller.ts`, `oiMath.ts`, `useOiFeed.ts`, `OiRenderer.tsx`, `OiSettings.tsx`.

**File berubah:** `src/indicators/types.ts`, `src/indicators/registry.ts`, `README.md`, `CONTEXT.md`, `CHANGELOG.md`.

- Sub-pane di bawah chart harga mengikuti pola CVD (`LineSeries` / `HistogramSeries`, `setStretchFactor`, dan sumbu waktu bersama).
- Histori via `GET /futures/data/openInterestHist` (period mengikuti TF chart; `1m` pakai `5m`), timestamp akhir periode digeser mundur ke waktu buka candle, gap tidak diisi nol, dan lazy load saat scroll ke kiri.
- Live via `GET /fapi/v1/openInterest` dengan singleton ref-counted poller per pair (`oiPoller.ts`, default `5s`).
- Cache IndexedDB `tsh_chart_v2_open_interest` menyimpan histori per `(symbol, period, time)` sehingga dapat menumpuk lebih dari 1 bulan.
- Mode `Line` (default) dan `Delta`; satuan `Contracts` (default) dan `USDT` (live diestimasi dari `contracts * close price` dengan label `(est.)`).

## Audit UI/UX P0 — Focus Ring, Alert Bar & Light-Theme Contrast (2026-12-31)

**Status: Selesai (sudah di-apply lokal)**

**File berubah:** `src/index.css`, `src/core/theme.ts`, `src/App.tsx`, `src/chart/ChartCanvas.tsx`, `src/alerts/AlertLayer.tsx`, `src/alerts/AlertsMenu.tsx`, `src/alerts/AlertToastStack.tsx`, `src/drawings/DrawingToolbar.tsx`, `src/drawings/MobileDrawSheet.tsx`, `src/drawings/MobileDrawingBar.tsx`, `src/drawings/DrawingLayer.tsx`, `src/components/ColorPicker.tsx`, `src/components/SettingsModal.tsx`, `src/components/SymbolSearchModal.tsx`, `src/components/TimelineSettingsTab.tsx`, `src/components/ui/NumberField.tsx`, `src/components/ui/SelectField.tsx`, `src/indicators/IndicatorsMenu.tsx`, `src/indicators/absorption/AbsorptionSettings.tsx`, `src/indicators/big-trades/BigTradesSettings.tsx`, `src/indicators/footprint/FootprintSettings.tsx`, `src/panels/dom/DomPanel.tsx`, `src/timeline/HmrSettingsSection.tsx`, `CHANGELOG.md`, `CONTEXT.md`.

- **F-01 — Focus Ring & Kontras:** Menambah token `--tsh-focus-ring` di `src/index.css` (default `#a1a1aa`) dan menyinkronkannya ke `theme.uiTextSecondary` di `applyThemeCssVars()` (`src/core/theme.ts`) agar outline `:focus-visible` memiliki kontras `>6:1` di tema dark maupun light. Menghapus 31 `outline-none` / `focus:outline-none` pada input dan select agar fokus keyboard kembali terlihat jelas.
- **F-02 — Posisi Alert Control Bar:** Memindahkan `[data-alert-control-bar]` di `src/alerts/AlertLayer.tsx` dari `top-2.5` ke `bottom-10` (di atas sumbu waktu) sehingga tidak menutupi baris OHLC HUD ketika alert dipilih.
- **F-03 — Kontras Semantic Light Theme:** Mengganti kelas warna mentah (`amber-500`, `rose-400`, `emerald-500`, `rose-500`) pada status dot, aksi alert, dan tombol hapus drawing serta 6 `text-(--tsh-highlight)` di HUD `ChartCanvas.tsx` ke token semantic kontras-aman (`--tsh-buy-text`, `--tsh-highlight-text`, `--tsh-sell-text`).

## Alert Control Bar Outside-Click & Snapshot Auto-Close (2026-12-31)

**Status: Implementasi selesai; menunggu verifikasi lokal**

**File berubah:** `src/alerts/AlertLayer.tsx`, `src/components/SnapShotPopover.tsx`, `CHANGELOG.md`, `CONTEXT.md`.

- **Alert Control Bar (`src/alerts/AlertLayer.tsx`):** Menutup control bar (`setSelectedAlertId(null)`) saat klik di luar `[data-alert-control-bar]` dan bukan di garis alert.
- **Snapshot Popover (`src/components/SnapShotPopover.tsx`):** Menutup menu snapshot otomatis `850ms` setelah feedback `Saved` / `Copied` tampil (dengan cleanup timer via `useRef`); status `Failed` tetap terbuka agar user bisa langsung mencoba ulang.
