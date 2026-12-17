import { useChartContext } from "../chart/ChartContext";
import { getIndicatorDefinition } from "./registry";
import { resolveInstanceParams } from "./storage";
import type { IndicatorInstance, IndicatorParams } from "./types";

interface IndicatorMountProps {
  instances: IndicatorInstance[];
  lastParamsBySymbol: Record<string, IndicatorParams>;
}

export function IndicatorMount({
  instances,
  lastParamsBySymbol,
}: IndicatorMountProps) {
  const { chart, candleSeries, paneId, symbol, timeframe, theme } =
    useChartContext();

  if (!chart || !candleSeries || instances.length === 0) {
    return null;
  }

  return (
    <>
      {instances.map((instance) => {
        if (!instance.visible) return null;
        const def = getIndicatorDefinition(instance.indicatorId);
        if (!def?.Renderer) return null;

        const Renderer = def.Renderer;
        const resolvedParams = resolveInstanceParams(
          instance,
          symbol,
          lastParamsBySymbol,
        );

        return (
          <Renderer
            key={instance.instanceId}
            instanceId={instance.instanceId}
            paneId={paneId}
            chart={chart}
            candleSeries={candleSeries}
            symbol={symbol}
            timeframe={timeframe}
            theme={theme}
            params={resolvedParams}
          />
        );
      })}
    </>
  );
}
