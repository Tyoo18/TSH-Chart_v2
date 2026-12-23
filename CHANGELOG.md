edit context buat batch 1 fase 4B: ### Ringkasan Batch 1

- **File baru:** `src/drawings/measure.ts` (`FIB_LEVELS`, `computeFibLevels`, `formatDurationCompact`, `computePriceRangeStats`, `computePositionStats`, `formatCompactUsdt`, `formatPositionQty`, `formatPercent`).
- **File berubah:** `src/drawings/types.ts`, `src/drawings/icons.tsx`, `src/drawings/storage.ts`, `src/drawings/geometry.ts`.
- **Ditambah/diubah:**
- Tipe union diperluas dengan `fib_retracement`, `price_range`, `long_position`, `short_position` (`points: [entryLeft, targetRight, stopRight]`, optional `riskUsd`).
- Persistensi `defaultRiskUsd` (default `$100`), sanitasi validasi urutan TP/Entry/SL positif, serta `setDefaultRiskUsd()` dan `updateDrawingRiskUsd()` (ikut undo/redo).
- Geometri 4 handle untuk Position (`entry`, `tp`, `sl`, `right`) dengan guard anti-crossing/anti-negatif, `createPositionPoints()` untuk placement 1-klik R:R 1:2 selebar 24 bar, hit-test level Fib & area Position/Price Range, serta `Shift` bypass magnet tanpa angle snap paksa pada Fib/Price Range.
- Icon 4B (`FibToolIcon`, `LongPosToolIcon`, `ShortPosToolIcon` dari v1 + `PriceRangeToolIcon` custom selaras `18x18`).

- **Belum selesai:** Batch 2 (`drawingsPrimitive.ts`, `DrawingLayer.tsx`, `DrawingToolbar.tsx` + inline edit Risk USDT) dan verifikasi build/visual; evaluasi pemecahan `storage.ts` / `geometry.ts` / `DrawingLayer.tsx` (>500 baris) setelah 4B selesai.
