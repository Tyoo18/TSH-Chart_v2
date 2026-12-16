import { useState } from "react";
import { ChartCanvas } from "./ChartCanvas";
import type { ConnectionStatus, PairSymbol, Timeframe } from "./types";

const PAIRS: PairSymbol[] = ["XAUUSDT", "BTCUSDT", "ETHUSDT", "SOLUSDT"];
const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotColor: string }
> = {
  live: { label: "LIVE", dotColor: "#26a69a" },
  connecting: { label: "CONNECTING", dotColor: "#d97706" },
  reconnecting: { label: "RECONNECTING", dotColor: "#d97706" },
  disconnected: { label: "OFFLINE", dotColor: "#ef5350" },
};

export function App() {
  const [symbol, setSymbol] = useState<PairSymbol>("XAUUSDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  const currentStatus = STATUS_META[status];

  return (
    <div className="flex flex-col w-full h-dvh bg-(--bg-base) text-(--text-primary) select-none">
      <header className="flex items-center justify-between h-11 px-3 border-b border-(--border-subtle) bg-(--bg-surface) shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold tracking-wider text-(--text-primary)">
            TSH-CHART
          </span>

          <div className="h-4 w-px bg-(--border-subtle)" />

          <div className="flex items-center gap-1">
            {PAIRS.map((item) => {
              const active = item === symbol;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSymbol(item)}
                  className={`px-2 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--bg-elevated) text-(--accent) border-(--accent)"
                      : "bg-transparent text-(--text-muted) border-transparent hover:text-(--text-primary)"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-(--border-subtle)" />

          <div className="flex items-center gap-1">
            {TIMEFRAMES.map((tf) => {
              const active = tf === timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--bg-elevated) text-(--text-primary) border-(--border-subtle)"
                      : "bg-transparent text-(--text-muted) border-transparent hover:text-(--text-primary)"
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1 border border-(--border-subtle) bg-(--bg-base)">
          <span
            className="w-1.5 h-1.5 inline-block"
            style={{ backgroundColor: currentStatus.dotColor }}
          />
          <span className="text-[11px] font-mono tracking-wide text-(--text-muted)">
            {currentStatus.label}
          </span>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full relative">
        <ChartCanvas
          symbol={symbol}
          timeframe={timeframe}
          onStatusChange={setStatus}
        />
      </main>
    </div>
  );
}

export default App;
