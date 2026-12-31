import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEventParams, Time } from "lightweight-charts";
import { attachChartPrimitive } from "../../chart/ChartContext";
import { TIMEFRAME_SECONDS } from "../../core/types";
import type { IndicatorRendererProps } from "../types";
import { buildTpoSessions } from "./tpoMath";
import { resolveTpoColors, TpoPrimitive } from "./tpoPrimitive";
import { normalizeTpoParams, type TpoRow, type TpoSession } from "./types";
import { useTpoFeed } from "./useTpoFeed";

interface HoverState {
  session: TpoSession;
  row: TpoRow;
  x: number;
  y: number;
}

function formatUtcDate(sec: number): string {
  const d = new Date(sec * 1000);
  const mon = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  return `${mon}-${day} ${hh}:00Z`;
}

export function TpoRenderer({
  chart,
  candleSeries,
  symbol,
  timeframe,
  theme,
  params: rawParams,
}: IndicatorRendererProps) {
  const params = useMemo(() => normalizeTpoParams(rawParams), [rawParams]);
  const { bars, spec, nowSec } = useTpoFeed(symbol, params.historySessions);
  const primitiveRef = useRef<TpoPrimitive | null>(null);
  const [hovered, setHovered] = useState<HoverState | null>(null);

  const sessions = useMemo(
    () => buildTpoSessions(bars, spec.tickSize, params, nowSec),
    [bars, spec.tickSize, params, nowSec],
  );

  const colors = useMemo(() => {
    void theme;
    return resolveTpoColors(params);
  }, [theme, params]);

  useEffect(() => {
    const primitive = new TpoPrimitive();
    primitiveRef.current = primitive;
    const detach = attachChartPrimitive(candleSeries, primitive);

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.point) {
        setHovered(null);
        return;
      }
      const hit = primitive.hitTestRow(param.point.x, param.point.y);
      if (!hit) {
        setHovered(null);
        return;
      }
      setHovered({
        session: hit.session,
        row: hit.row,
        x: param.point.x,
        y: param.point.y,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      detach();
      primitiveRef.current = null;
    };
  }, [chart, candleSeries]);

  useEffect(() => {
    primitiveRef.current?.setData({
      sessions,
      params,
      colors,
      precision: spec.precision,
      barIntervalSec: TIMEFRAME_SECONDS[timeframe],
    });
  }, [sessions, params, colors, spec.precision, timeframe]);

  if (!hovered) return null;

  const { session, row } = hovered;
  const flags: string[] = [];
  if (row.isPoc) flags.push("POC");
  if (row.isVa) flags.push("VA");
  if (row.isSinglePrint) flags.push("SP");

  return (
    <div
      style={{
        left: `${Math.max(8, hovered.x + 12)}px`,
        top: `${Math.max(8, hovered.y - 12)}px`,
      }}
      className="pointer-events-none absolute z-30 max-w-56 px-2 py-1.5 border border-(--tsh-border) rounded-(--tsh-radius-panel) bg-(--tsh-elevated) text-(--tsh-text-primary) font-mono text-[10px] leading-snug tabular-nums"
    >
      <div className="flex items-center justify-between gap-2 text-(--tsh-text-muted)">
        <span>{formatUtcDate(session.startSec)}</span>
        <span>{row.price.toFixed(spec.precision)}</span>
      </div>
      <div className="flex items-center gap-1.5 mt-0.5">
        <span className="font-semibold text-(--tsh-text-primary)">
          {row.count} TPO
        </span>
        {flags.length > 0 && (
          <span className="text-(--tsh-highlight-text)">
            {flags.join(" · ")}
          </span>
        )}
      </div>
      <div className="mt-0.5 break-all text-(--tsh-text-secondary)">
        {row.letters.join("")}
      </div>
      <div className="mt-1 pt-1 border-t border-(--tsh-border) flex flex-wrap gap-x-2 text-(--tsh-text-muted)">
        <span>POC {session.pocPrice.toFixed(spec.precision)}</span>
        <span>VAH {session.vahPrice.toFixed(spec.precision)}</span>
        <span>VAL {session.valPrice.toFixed(spec.precision)}</span>
        {session.ibHigh !== null && session.ibLow !== null && (
          <span>
            IB {session.ibLow.toFixed(spec.precision)}-{session.ibHigh.toFixed(spec.precision)}
          </span>
        )}
      </div>
    </div>
  );
}
