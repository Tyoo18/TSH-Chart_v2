# TSH-Chart v2

Terminal charting candlestick dan orderflow real-time untuk **Binance USDT-M Perpetual Futures** dengan arsitektur modular, tema dark industrial (`Obsidian Dark` & `Paper Light`), workspace multi-pane, panel dockable `L2 DOM` & `T&S`, serta timeline strip `Sessions`, `Economic News`, dan `HMR`.

## Fitur Utama

- **Real-Time Chart & Sinkronisasi Data:** Streaming WebSocket candlestick Binance Futures dengan auto-reconnect, watchdog, sinkronisasi clock server, auto gap-fill saat tab kembali aktif, `tickSize` & `precision` dinamis dari `exchangeInfo`, serta lazy-load histori.
- **Navigasi, Garis Harga & HUD:** Free 2D pan, double-click sumbu harga/waktu untuk reset skala, tombol `Jump to Present`, readout OHLCV crosshair, countdown penutupan candle, serta garis & label `Bid`/`Ask` (`Full width` atau `Current candle to right`).
- **Multi-Chart Split View:** Snap Layout wireframe picker (`1x1`, `2x1`, `1x2`, `1+2`, `2+1`, `2x2`) dengan drag-resize divider, `SWAP` antar-pane, dan `MAX` pane.
- **Live L2 DOM & Wall Highlight:** Full L2 orderbook (`REST /depth` snapshot + WS `@depth` diff sync dengan validasi sequence & auto re-sync), tick grouping, layout mirrored horizontal dengan vertical spread bar saat dock bawah, dan `Wall Highlight` berbasis notional `USDT`.
- **Live Time & Sales (T&S):** Stream `@aggTrade` dengan buffer/throttle ringan, dedupe trade ID, ringkasan buy/sell ratio & net delta, adaptif untuk dock samping maupun bawah (termasuk milidetik), plus placeholder toggle `Big only` untuk sinkronisasi indikator Big Trades nanti.
- **Timeline Strip (Sessions, News & HMR):** Strip canvas `18px` di bawah sumbu waktu untuk sesi DST-aware (`ASIA`, `LDN`, `NY`, dan overlap), marker **Economic News** (`High Impact` + `USD` default via `/api/news` proxy & cache `localStorage`), serta window **HMR** default `On` lengkap dengan badge countdown di topbar.
- **UI Chrome, Settings & Snapshot:** Topbar hairline `h-9` ala v1, pencarian pair (`/` & `Ctrl+K`), grouped timeframe dropdown dengan pin favorit, right-click context menu, fullscreen, modal Settings 5 tab (`Symbol`, `Scales and lines`, `Canvas`, `UI Theme`, `Timeline`), serta popover Snapshot DOM-accurate (`Chart Only` khusus `1x1` dan `Full Workspace`, `Save .png` / `Copy`).
- **Persistensi Otomatis:** Menyimpan layout, pane, split ratio, posisi dock panel, daftar favorit, tema, dan konfigurasi timeline ke `localStorage`.

## Tech Stack

- **Framework:** React 19 + TypeScript 6
- **Build Tool:** Vite 8
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Charting Engine:** TradingView Lightweight Charts v5
- **Data Source:** Binance Futures REST API & WebSocket Stream

## Struktur Proyek

```text
public/               # Aset ikon & file PWA (manifest, service worker)
src/
├── api/              # Handler proxy kalender ekonomi (/api/news)
├── chart/            # ChartCanvas, MultiChartGrid & ChartContextMenu
├── components/       # Topbar picker, modals, ColorPicker, Snapshot & TimelineSettingsTab
├── core/             # Tipe global, tema, persistensi storage & canvas snapshot
├── data/             # Adapter REST & WebSocket Binance Futures
├── panels/           # DockableWorkspace serta panel live dom/ dan ts/
├── timeline/         # Kalkulasi sessions, news, HMR, strip canvas & HmrBadge
├── App.tsx           # Layout utama, topbar hairline & koordinasi state workspace
└── index.css         # Token warna --tsh-* & reset layout 100dvh
```

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Saat development lokal, request `/api/news` otomatis diproxy melalui konfigurasi di `vite.config.ts`. Untuk produksi, arahkan proxy `/api/news` sesuai platform hosting atau isi kolom `Proxy URL` di tab `Timeline` pada modal Settings.

Perintah lainnya:

```bash
npm run build    # Type-check TypeScript dan build produksi ke dist/
npm run lint     # Menjalankan ESLint
npm run preview  # Preview hasil build produksi secara lokal
```

## Arsitektur & Konteks Pengembangan

Detail lengkap kontrak tipe/fungsi, struktur file, aturan desain/kode, prinsip isolasi indikator, catatan refactor, dan roadmap pengembangan terdokumentasi di [CONTEXT.md](https://www.google.com/search?q=.%2FCONTEXT.md).
