import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { ResolvedCvdColors } from "./cvdMath";
import {
  formatCompactCvd,
  formatCvdModeLabel,
  formatCvdResetLabel,
  getCvdBaseAsset,
  type CvdCandlePoint,
  type CvdParams,
} from "./types";

interface LabelSnapshot {
  title: string;
  point: CvdCandlePoint | null;
  displayMode: CvdParams["displayMode"];
  colors: ResolvedCvdColors;
}

class CvdLabelRenderer implements IPrimitivePaneRenderer {
  private readonly getSnapshot: () => LabelSnapshot;

  constructor(getSnapshot: () => LabelSnapshot) {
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
      context.fillStyle = snap.colors.textPrimary;
      context.fillText(snap.title, x, y);
      x += context.measureText(snap.title).width + 10;

      const pt = snap.point;
      if (!pt) {
        context.restore();
        return;
      }

      context.font =
        "10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

      const valueColor = snap.colors.highlight;

      const drawPair = (label: string, value: string) => {
        if (x >= maxWidth) return;
        context.fillStyle = snap.colors.textMuted;
        context.fillText(label, x, y);
        x += context.measureText(label).width + 3;
        context.fillStyle = valueColor;
        context.fillText(value, x, y);
        x += context.measureText(value).width + 8;
      };

      if (snap.displayMode === "candle") {
        drawPair("O", formatCompactCvd(pt.open));
        drawPair("H", formatCompactCvd(pt.high));
        drawPair("L", formatCompactCvd(pt.low));
        drawPair("C", formatCompactCvd(pt.close));
        drawPair("d", formatCompactCvd(pt.delta, true));
      } else if (snap.displayMode === "delta") {
        drawPair("Delta", formatCompactCvd(pt.delta, true));
      } else {
        drawPair("CVD", formatCompactCvd(pt.close));
        drawPair("d", formatCompactCvd(pt.delta, true));
      }

      context.restore();
    });
  }
}

class CvdLabelPaneView implements IPrimitivePaneView {
  private readonly rendererImpl: CvdLabelRenderer;

  constructor(getSnapshot: () => LabelSnapshot) {
    this.rendererImpl = new CvdLabelRenderer(getSnapshot);
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }
}

export class CvdLabelPrimitive implements ISeriesPrimitive<Time> {
  private readonly views: readonly IPrimitivePaneView[];
  private requestUpdateFn?: () => void;
  private snapshot: LabelSnapshot;

  constructor(initial: LabelSnapshot) {
    this.snapshot = initial;
    this.views = [new CvdLabelPaneView(() => this.snapshot)];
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

  update(
    params: CvdParams,
    symbol: string,
    point: CvdCandlePoint | null,
    colors: ResolvedCvdColors,
  ): void {
    const unit = params.unitMode === "quote" ? "USDT" : getCvdBaseAsset(symbol);
    const title = `CVD ${formatCvdModeLabel(params.displayMode)} · ${formatCvdResetLabel(params.resetMode)} · ${unit}`;
    this.snapshot = {
      title,
      point,
      displayMode: params.displayMode,
      colors,
    };
    this.requestUpdateFn?.();
  }
}