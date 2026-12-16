export interface WorkspaceSnapshotMeta {
  symbol: string;
  timeframe: string;
  statusLabel: string;
}

const FONT_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to encode PNG blob"));
      }
    }, "image/png");
  });
}

function drawChartContainer(
  ctx: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  originX: number,
  originY: number,
): void {
  const cRect = containerEl.getBoundingClientRect();
  if (cRect.width <= 0 || cRect.height <= 0) return;

  ctx.fillStyle = "#09090b";
  ctx.fillRect(originX, originY, cRect.width, cRect.height);

  const canvases = containerEl.querySelectorAll("canvas");
  canvases.forEach((layer) => {
    const lRect = layer.getBoundingClientRect();
    if (
      lRect.width <= 0 ||
      lRect.height <= 0 ||
      layer.width <= 0 ||
      layer.height <= 0
    ) {
      return;
    }
    const dx = originX + (lRect.left - cRect.left);
    const dy = originY + (lRect.top - cRect.top);
    ctx.drawImage(layer, dx, dy, lRect.width, lRect.height);
  });

  const hudEl = containerEl.querySelector(
    "[data-chart-hud]",
  ) as HTMLElement | null;
  if (hudEl) {
    ctx.font = `11px ${FONT_MONO}`;
    ctx.textBaseline = "top";
    const items = hudEl.querySelectorAll(":scope > span");
    items.forEach((span, idx) => {
      const sRect = span.getBoundingClientRect();
      const sx = originX + (sRect.left - cRect.left);
      const sy = originY + (sRect.top - cRect.top);
      ctx.fillStyle = idx === 0 ? "#f4f4f5" : "#a1a1aa";
      ctx.fillText(span.textContent ?? "", sx, sy);
    });
  }

  const badgeEl = containerEl.querySelector(
    "[data-chart-badge]",
  ) as HTMLElement | null;
  if (badgeEl && badgeEl.style.display !== "none") {
    const bRect = badgeEl.getBoundingClientRect();
    if (bRect.width > 0 && bRect.height > 0) {
      const bx = originX + (bRect.left - cRect.left);
      const by = originY + (bRect.top - cRect.top);

      ctx.fillStyle = "#d4d4d8";
      ctx.fillRect(bx, by, bRect.width, bRect.height);

      const spans = badgeEl.querySelectorAll("span");
      const priceText = spans[0]?.textContent ?? "";
      const timerText = spans[1]?.textContent ?? "";

      ctx.fillStyle = "#09090b";
      ctx.textBaseline = "top";
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillText(priceText, bx + 8, by + 4);

      ctx.font = `10px ${FONT_MONO}`;
      ctx.fillText(timerText, bx + 8, by + 17);
    }
  }
}

export async function captureChartOnly(
  symbol: string,
  timeframe: string,
): Promise<Blob> {
  const chartEl = document.querySelector(
    "[data-chart-root]",
  ) as HTMLElement | null;
  if (!chartEl) {
    throw new Error("Chart container not found");
  }

  const rect = chartEl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const output = document.createElement("canvas");
  output.width = Math.round(rect.width * dpr);
  output.height = Math.round(rect.height * dpr);

  const ctx = output.getContext("2d");
  if (!ctx) {
    throw new Error("2D context unavailable");
  }

  ctx.scale(dpr, dpr);
  drawChartContainer(ctx, chartEl, 0, 0);

  ctx.font = `10px ${FONT_MONO}`;
  ctx.fillStyle = "rgba(161, 161, 170, 0.5)";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    `TSH-CHART · ${symbol} ${timeframe.toUpperCase()}`,
    12,
    rect.height - 32,
  );

  return canvasToPngBlob(output);
}

export async function captureFullWorkspace(
  meta: WorkspaceSnapshotMeta,
): Promise<Blob> {
  const rootEl = document.querySelector(
    "[data-workspace-root]",
  ) as HTMLElement | null;
  if (!rootEl) {
    throw new Error("Workspace root not found");
  }

  const rootRect = rootEl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const output = document.createElement("canvas");
  output.width = Math.round(rootRect.width * dpr);
  output.height = Math.round(rootRect.height * dpr);

  const ctx = output.getContext("2d");
  if (!ctx) {
    throw new Error("2D context unavailable");
  }

  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, rootRect.width, rootRect.height);

  const headerEl = rootEl.querySelector(
    "[data-workspace-header]",
  ) as HTMLElement | null;
  if (headerEl) {
    const hRect = headerEl.getBoundingClientRect();
    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, hRect.width, hRect.height);

    ctx.strokeStyle = "#242429";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hRect.height - 0.5);
    ctx.lineTo(hRect.width, hRect.height - 0.5);
    ctx.stroke();

    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = "#f4f4f5";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `TSH-CHART   |   ${meta.symbol}   |   ${meta.timeframe.toUpperCase()}`,
      12,
      hRect.height / 2,
    );

    ctx.font = `10px ${FONT_MONO}`;
    ctx.fillStyle = "#a1a1aa";
    const statusWidth = ctx.measureText(meta.statusLabel).width;
    ctx.fillText(
      meta.statusLabel,
      hRect.width - statusWidth - 12,
      hRect.height / 2,
    );
  }

  const chartEls = rootEl.querySelectorAll("[data-chart-root]");
  chartEls.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const eRect = htmlEl.getBoundingClientRect();
    drawChartContainer(
      ctx,
      htmlEl,
      eRect.left - rootRect.left,
      eRect.top - rootRect.top,
    );
  });

  const paneHeaders = rootEl.querySelectorAll("[data-pane-header]");
  paneHeaders.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const pRect = htmlEl.getBoundingClientRect();
    const px = pRect.left - rootRect.left;
    const py = pRect.top - rootRect.top;

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(px, py, pRect.width, pRect.height);

    ctx.strokeStyle = "#242429";
    ctx.strokeRect(px + 0.5, py + 0.5, pRect.width - 1, pRect.height - 1);

    const label = htmlEl.getAttribute("data-pane-label") ?? "";
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = "#e4e4e7";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + 8, py + pRect.height / 2);
  });

  const dockPanels = rootEl.querySelectorAll("[data-dock-panel]");
  dockPanels.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const dRect = htmlEl.getBoundingClientRect();
    const dx = dRect.left - rootRect.left;
    const dy = dRect.top - rootRect.top;

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(dx, dy, dRect.width, dRect.height);

    ctx.strokeStyle = "#242429";
    ctx.lineWidth = 1;
    ctx.strokeRect(dx + 0.5, dy + 0.5, dRect.width - 1, dRect.height - 1);

    const title = htmlEl.getAttribute("data-dock-title") ?? "PANEL";
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = "#a1a1aa";
    ctx.textBaseline = "middle";
    ctx.fillText(
      title,
      dx + dRect.width / 2 - ctx.measureText(title).width / 2,
      dy + dRect.height / 2,
    );
  });

  return canvasToPngBlob(output);
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard image API unsupported");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
