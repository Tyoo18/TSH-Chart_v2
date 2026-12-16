# TSH-Chart v2

Terminal charting candlestick real-time untuk **Binance USDT-M Perpetual Futures** yang dibangun dengan pendekatan modular, tema dark industrial (`OBSIDIAN_DARK_THEME`), dan dukungan workspace multi-pane.

## Fitur Utama

- **Real-Time Chart & Sinkronisasi Data:** Streaming WebSocket candlestick Binance Futures dengan auto-reconnect, watchdog, sinkronisasi clock server, auto gap-fill saat tab kembali aktif, `tickSize` & `precision` dinamis dari `exchangeInfo`, serta lazy-load histori.
- **Navigasi & HUD Chart:** Free 2D pan, double-click sumbu harga/waktu untuk reset skala, tombol `Jump to Present`, readout OHLCV mengikuti crosshair, dan countdown penutupan candle di skala harga kanan.
- **Multi-Chart Split View:** Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) dengan drag-resize divider, `SWAP` antar-pane, dan `MAX` pane.
- **Dockable Panel Slots:** Slot panel dockable (`left`, `right`, `bottom`) yang dapat di-resize dan ditukar urutannya untuk persiapan modul `DOM` dan `T&S`.
- **Pencarian Pair & Favorit:** Modal pencarian seluruh kontrak USDT-M Perpetual (`Ctrl+K`) dengan filter kategori, navigasi keyboard, serta pin favorit untuk pair dan timeframe.
- **Snapshot & Fullscreen:** Popover Snapshot dengan opsi `Chart Only` (khusus mode `1x1`) dan `Full Workspace` (`Save .png` dan `Copy` ke clipboard), serta tombol Fullscreen.
- **Persistensi Workspace:** Penyimpanan otomatis konfigurasi pane, rasio split, posisi dock panel, dan daftar favorit ke `localStorage`.

## Tech Stack

- **Framework:** React 19 + TypeScript 6
- **Build Tool:** Vite 8
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Charting Engine:** TradingView Lightweight Charts v5
- **Data Source:** Binance Futures REST API & WebSocket Stream

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Perintah lainnya:

```bash
npm run build    # Type-check TypeScript dan build produksi ke dist/
npm run lint     # Menjalankan ESLint
npm run preview  # Preview hasil build produksi secara lokal
```

## Arsitektur & Konteks Pengembangan

Detail lengkap mengenai kontrak tipe/fungsi, struktur file, aturan desain/kode, prinsip isolasi indikator (`src/indicators/<nama-indikator>/`), serta roadmap pengembangan terdokumentasi di [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md).
