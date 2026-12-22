### **File Rujukan Utama**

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

**Code Quality / Refactoring**

- Refactor bertahap file besar:
  - `src/panels/footprint/FootprintTablePanel.tsx`
  - `src/indicators/footprint/FootprintRenderer.tsx`
  - `src/indicators/footprint/footprintMath.ts`
  - `src/indicators/footprint/footprintPrimitive.ts`
  - `src/data/orderflowFeedCoordinator.ts`
  - `src/chart/ChartCanvas.tsx`
  - `src/core/snapshot.ts`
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
