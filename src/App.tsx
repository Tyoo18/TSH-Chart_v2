import { useState } from "react";
import { ChartCanvas } from "./ChartCanvas";
import type { ConnectionStatus, PairSymbol, Timeframe } from "./types";

const PAIRS: PairSymbol[] = ["XAUUSDT", "BTCUSDT", "ETHUSDT", "SOLUSDT"];
const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotColor: string }
> = {
  live: { label: "LIVE", dotColor: "#e4e4e7" },
  connecting: { label: "CONNECTING", dotColor: "#a1a1aa" },
  reconnecting: { label: "RECONNECTING", dotColor: "#a1a1aa" },
  disconnected: { label: "OFFLINE", dotColor: "#52525b" },
};

export function App() {
  const [symbol, setSymbol] = useState<PairSymbol>("XAUUSDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  const currentStatus = STATUS_META[status];

  return (
    <div className="flex flex-col w-full h-dvh bg-(--tsh-canvas) text-(--tsh-text-primary) select-none">
      <header className="flex items-center justify-between h-11 px-3 border-b border-(--tsh-border) bg-(--tsh-surface) shrink-0">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
          <span className="text-xs font-semibold tracking-wider text-(--tsh-text-primary) shrink-0">
            TSH-CHART
          </span>

          <div className="h-4 w-px bg-(--tsh-border) shrink-0" />

          <div className="flex items-center gap-1 shrink-0">
            {PAIRS.map((item) => {
              const active = item === symbol;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSymbol(item)}
                  className={`px-2 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-accent) text-(--tsh-accent-fg) border-(--tsh-accent) font-medium"
                      : "bg-transparent text-(--tsh-text-muted) border-transparent hover:text-(--tsh-text-primary) hover:bg-(--tsh-elevated)"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-(--tsh-border) shrink-0" />

          <div className="flex items-center gap-1 shrink-0">
            {TIMEFRAMES.map((tf) => {
              const active = tf === timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    active
                      ? "bg-(--tsh-elevated) text-(--tsh-text-primary) border-(--tsh-border-strong)"
                      : "bg-transparent text-(--tsh-text-muted) border-transparent hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1 border border-(--tsh-border) bg-(--tsh-canvas) shrink-0">
          <span
            className="w-1.5 h-1.5 inline-block"
            style={{ backgroundColor: currentStatus.dotColor }}
          />
          <span className="text-[11px] font-mono tracking-wide text-(--tsh-text-secondary)">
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
