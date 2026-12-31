import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import { formatCompactOi, type OiUnit } from "./types";

export interface OiLabelSnapshot {
  title: string;
  value: number | null;
  delta: number | null;
  unit: OiUnit;
  isEstimated: boolean;
  statusText: string | null;
  textPrimary: string;
  textMuted: string;
  highlight: string;
}

class OiLabelRenderer implements IPrimitivePaneRenderer {
  private readonly getSnapshot: () => OiLabelSnapshot;

  constructor(getSnapshot: () => OiLabelSnapshot) {
    this.getSnapshot = getSnapshot;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const snap = this.getSnapshot();
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const maxWidth = mediaSize.width - 12;
      if (maxWidth <= 40) return;

      context.save();
      context.textBaseline = "top";
      context.textAlign = "left";

      context.beginPath();
      context.rect(0, 0, Math.max(0, maxWidth), 22);
      context.clip();

      let x = 8;
      const y = 6;

      context.font =
        "600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      context.fillStyle = snap.textPrimary;
      context.fillText(snap.title, x, y);
      x += context.measureText(snap.title).width + 10;

      context.font =
        "10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

      if (snap.statusText) {
        context.fillStyle = snap.textMuted;
        context.fillText(snap.statusText, x, y);
        context.restore();
        return;
      }

      const drawPair = (label: string, val: string) => {
        if (x >= maxWidth) return;
        context.fillStyle = snap.textMuted;
        context.fillText(label, x, y);
        x += context.measureText(label).width + 3;
        context.fillStyle = snap.highlight;
        context.fillText(val, x, y);
        x += context.measureText(val).width + 8;
      };

      if (snap.value !== null) {
        const formatted = `${formatCompactOi(snap.value, snap.unit)}${snap.isEstimated ? " (est.)" : ""}`;
        drawPair("OI", formatted);
      }

      if (snap.delta !== null) {
        const sign = snap.delta >= 0 ? "+" : "";
        drawPair("d", `${sign}${formatCompactOi(snap.delta, snap.unit)}`);
      }

      context.restore();
    });
  }
}

class OiLabelPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: OiLabelRenderer;

  constructor(getSnapshot: () => OiLabelSnapshot) {
    this.rendererImpl = new OiLabelRenderer(getSnapshot);
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class OiLabelPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: OiLabelSnapshot;

  constructor(initial: OiLabelSnapshot) {
    this.snapshot = initial;
    this.views = [new OiLabelPaneView(() => this.snapshot)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdateFn = param.requestUpdate;
  }

  detached(): void {
    this.requestUpdateFn = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  update(next: OiLabelSnapshot): void {
    this.snapshot = next;
    this.requestUpdateFn?.();
  }
}
