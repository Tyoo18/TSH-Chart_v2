import type { NewsMarkerCluster } from "./news";
import { formatNewsLocalDateTime } from "./news";
import type { SessionTimeBlock } from "./sessions";

export type TimelineTooltipData =
  | { kind: "session"; x: number; block: SessionTimeBlock }
  | { kind: "news"; x: number; cluster: NewsMarkerCluster };

interface TimelineTooltipProps {
  tooltip: TimelineTooltipData;
}

export function TimelineTooltip({ tooltip }: TimelineTooltipProps) {
  if (tooltip.kind === "session") {
    return (
      <div
        style={{ left: `${tooltip.x}px` }}
        className="pointer-events-none absolute bottom-full z-30 mb-1 -translate-x-1/2 whitespace-nowrap rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 py-1 font-mono text-[10px] leading-tight"
      >
        <div
          className={
            tooltip.block.isHighlighted
              ? "font-semibold text-(--tsh-accent)"
              : "font-semibold text-(--tsh-text-primary)"
          }
        >
          {tooltip.block.title}
        </div>
        <div className="text-(--tsh-text-muted)">{tooltip.block.subtitle}</div>
      </div>
    );
  }

  const { cluster } = tooltip;
  const maxShown = 5;
  const visibleEvents = cluster.events.slice(0, maxShown);
  const hiddenCount = cluster.events.length - visibleEvents.length;

  return (
    <div
      style={{ left: `${tooltip.x}px` }}
      className="pointer-events-none absolute bottom-full z-30 mb-1 w-max max-w-68 -translate-x-1/2 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1.5 font-mono text-[10px] leading-snug"
    >
      <div className="mb-1 flex items-center justify-between gap-3 border-b border-(--tsh-border) pb-1 text-(--tsh-text-muted)">
        <span>{formatNewsLocalDateTime(cluster.timeSec)}</span>
        <span
          className={
            cluster.highestImpact === "high"
              ? "font-semibold text-(--tsh-accent)"
              : "text-(--tsh-text-secondary)"
          }
        >
          {cluster.highestImpact === "high" ? "HIGH" : "MED"}
          {cluster.events.length > 1 ? ` · ${cluster.events.length}` : ""}
        </span>
      </div>

      <div className="space-y-1.5">
        {visibleEvents.map((ev) => {
          const metrics: string[] = [];
          if (ev.actual) metrics.push(`A: ${ev.actual}`);
          if (ev.forecast) metrics.push(`F: ${ev.forecast}`);
          if (ev.previous) metrics.push(`P: ${ev.previous}`);

          return (
            <div key={ev.id} className="leading-tight">
              <div className="flex items-start gap-1.5">
                <span
                  className={
                    ev.impact === "high"
                      ? "shrink-0 font-semibold text-(--tsh-accent)"
                      : "shrink-0 text-(--tsh-text-secondary)"
                  }
                >
                  {ev.currency}
                </span>
                <span className="text-(--tsh-text-primary)">{ev.title}</span>
              </div>
              {metrics.length > 0 && (
                <div className="pl-6 text-[9.5px] text-(--tsh-text-muted)">
                  {metrics.join("  ")}
                </div>
              )}
            </div>
          );
        })}

        {hiddenCount > 0 && (
          <div className="text-[9.5px] text-(--tsh-text-muted)">
            +{hiddenCount} more event{hiddenCount > 1 ? "s" : ""}
          </div>
        )}
      </div>
    </div>
  );
}
