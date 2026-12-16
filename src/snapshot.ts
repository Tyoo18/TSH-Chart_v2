export interface WorkspaceSnapshotMeta {
  symbol: string;
  timeframe: string;
  statusLabel: string;
}

const FONT_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const FONT_SANS =
  "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif";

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

function serializeSvgToImage(
  svgEl: SVGSVGElement,
): Promise<HTMLImageElement | null> {
  const rect = svgEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return Promise.resolve(null);
  }

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const computedColor = window.getComputedStyle(svgEl).color || "#f4f4f5";

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(rect.width));
  clone.setAttribute("height", String(rect.height));
  clone.style.color = computedColor;

  const nodes = [clone, ...Array.from(clone.querySelectorAll("*"))];
  nodes.forEach((node) => {
    if (node.getAttribute("stroke") === "currentColor") {
      node.setAttribute("stroke", computedColor);
    }
    if (node.getAttribute("fill") === "currentColor") {
      node.setAttribute("fill", computedColor);
    }
  });

  const xml = new XMLSerializer().serializeToString(clone);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawWrappedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
): void {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }

  lines.forEach((line, idx) => {
    const lineW = ctx.measureText(line).width;
    ctx.fillText(line, centerX - lineW / 2, startY + idx * lineHeight);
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

async function drawWorkspaceHeader(
  ctx: CanvasRenderingContext2D,
  headerEl: HTMLElement,
  rootRect: DOMRect,
): Promise<void> {
  const hRect = headerEl.getBoundingClientRect();
  const hx = hRect.left - rootRect.left;
  const hy = hRect.top - rootRect.top;

  ctx.fillStyle = "#0c0c0e";
  ctx.fillRect(hx, hy, hRect.width, hRect.height);

  ctx.strokeStyle = "#242429";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hx, hy + hRect.height - 0.5);
  ctx.lineTo(hx + hRect.width, hy + hRect.height - 0.5);
  ctx.stroke();

  const cells = headerEl.querySelectorAll("[data-header-cell]");
  cells.forEach((cell) => {
    const el = cell as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;

    const x = r.left - rootRect.left;
    const y = r.top - rootRect.top;
    const active = el.getAttribute("data-active") === "true";
    const borderSide = el.getAttribute("data-border");

    if (active) {
      ctx.fillStyle = "#1c1c21";
      ctx.fillRect(x, y, r.width, r.height - 1);
    }

    ctx.strokeStyle = "#242429";
    ctx.lineWidth = 1;
    if (borderSide === "right") {
      ctx.beginPath();
      ctx.moveTo(x + r.width - 0.5, y);
      ctx.lineTo(x + r.width - 0.5, y + r.height);
      ctx.stroke();
    } else if (borderSide === "left") {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, y);
      ctx.lineTo(x + 0.5, y + r.height);
      ctx.stroke();
    }
  });

  const pills = headerEl.querySelectorAll("[data-header-pill]");
  pills.forEach((pill) => {
    const el = pill as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;

    const x = r.left - rootRect.left;
    const y = r.top - rootRect.top;
    const active = el.getAttribute("data-active") === "true";
    const label = el.textContent?.trim() ?? "";

    if (active) {
      ctx.fillStyle = "#1c1c21";
      ctx.fillRect(x, y, r.width, r.height);
    }

    ctx.font = `${active ? "600" : "400"} 11px ${FONT_MONO}`;
    ctx.fillStyle = active ? "#f4f4f5" : "#a1a1aa";
    ctx.textBaseline = "middle";
    const textW = ctx.measureText(label).width;
    ctx.fillText(label, x + (r.width - textW) / 2, y + r.height / 2);
  });

  const dots = headerEl.querySelectorAll("[data-header-dot]");
  dots.forEach((dot) => {
    const el = dot as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;

    const cx = r.left - rootRect.left + r.width / 2;
    const cy = r.top - rootRect.top + r.height / 2;
    const color = el.getAttribute("data-dot-color") ?? "#a1a1aa";

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r.width / 2, 0, Math.PI * 2);
    ctx.fill();
  });

  const texts = headerEl.querySelectorAll("[data-header-text]");
  texts.forEach((node) => {
    const el = node as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;

    const x = r.left - rootRect.left;
    const y = r.top - rootRect.top;
    const label = el.textContent?.trim() ?? "";
    const tone = el.getAttribute("data-tone") ?? "primary";
    const mono = el.getAttribute("data-mono") === "true";
    const size = Number(el.getAttribute("data-size") ?? "11");
    const weight = el.getAttribute("data-weight") ?? "600";

    ctx.font = `${weight} ${size}px ${mono ? FONT_MONO : FONT_SANS}`;
    ctx.fillStyle =
      tone === "primary"
        ? "#f4f4f5"
        : tone === "secondary"
          ? "#a1a1aa"
          : "#71717a";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, y + r.height / 2);
  });

  const svgList = Array.from(headerEl.querySelectorAll("svg")).filter((svg) => {
    const r = svg.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.top >= hRect.top &&
      r.bottom <= hRect.bottom
    );
  });

  const svgImages = await Promise.all(
    svgList.map(async (svg) => ({
      rect: svg.getBoundingClientRect(),
      img: await serializeSvgToImage(svg),
    })),
  );

  svgImages.forEach(({ rect, img }) => {
    if (!img) return;
    ctx.drawImage(
      img,
      rect.left - rootRect.left,
      rect.top - rootRect.top,
      rect.width,
      rect.height,
    );
  });
}

function drawDockPanel(
  ctx: CanvasRenderingContext2D,
  panelEl: HTMLElement,
  rootRect: DOMRect,
): void {
  const dRect = panelEl.getBoundingClientRect();
  if (dRect.width <= 0 || dRect.height <= 0) return;

  const dx = dRect.left - rootRect.left;
  const dy = dRect.top - rootRect.top;

  ctx.fillStyle = "#0c0c0e";
  ctx.fillRect(dx, dy, dRect.width, dRect.height);

  ctx.strokeStyle = "#242429";
  ctx.lineWidth = 1;
  ctx.strokeRect(dx + 0.5, dy + 0.5, dRect.width - 1, dRect.height - 1);

  const headerH = 28;
  ctx.fillStyle = "#09090b";
  ctx.fillRect(dx + 1, dy + 1, dRect.width - 2, headerH - 1);

  ctx.strokeStyle = "#242429";
  ctx.beginPath();
  ctx.moveTo(dx, dy + headerH - 0.5);
  ctx.lineTo(dx + dRect.width, dy + headerH - 0.5);
  ctx.stroke();

  const title = panelEl.getAttribute("data-dock-title") ?? "PANEL";
  const symbol = panelEl.getAttribute("data-dock-symbol") ?? "";
  const subtitle = panelEl.getAttribute("data-dock-subtitle") ?? "";
  const pos = panelEl.getAttribute("data-dock-pos") ?? "";

  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = "#f4f4f5";
  ctx.textBaseline = "middle";
  ctx.fillText(title, dx + 8, dy + headerH / 2);

  const titleW = ctx.measureText(title).width;
  if (symbol) {
    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = "#71717a";
    ctx.fillText(symbol, dx + 8 + titleW + 6, dy + headerH / 2);
  }

  const controls = ["L", "R", "B", "X"];
  let cursorX = dx + dRect.width - 8;
  ctx.font = `400 10px ${FONT_MONO}`;
  for (let i = controls.length - 1; i >= 0; i -= 1) {
    const label = controls[i];
    const boxW = 16;
    const boxH = 16;
    cursorX -= boxW;
    const boxY = dy + (headerH - boxH) / 2;

    const isActivePos =
      (label === "L" && pos === "left") ||
      (label === "R" && pos === "right") ||
      (label === "B" && pos === "bottom");

    if (isActivePos) {
      ctx.fillStyle = "#1c1c21";
      ctx.fillRect(cursorX, boxY, boxW, boxH);
    }

    ctx.fillStyle = isActivePos ? "#f4f4f5" : "#71717a";
    const lw = ctx.measureText(label).width;
    ctx.fillText(label, cursorX + (boxW - lw) / 2, dy + headerH / 2);
    cursorX -= 2;
  }

  const bodyCenterY = dy + headerH + (dRect.height - headerH) / 2;
  const centerLabel = symbol ? `${title} · ${symbol}` : title;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = "#a1a1aa";
  ctx.textBaseline = "middle";
  ctx.fillText(
    centerLabel,
    dx + dRect.width / 2 - ctx.measureText(centerLabel).width / 2,
    subtitle ? bodyCenterY - 14 : bodyCenterY,
  );

  if (subtitle) {
    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = "#71717a";
    const maxW = Math.min(208, Math.max(100, dRect.width - 32));
    drawWrappedCenteredText(
      ctx,
      subtitle,
      dx + dRect.width / 2,
      bodyCenterY + 4,
      maxW,
      14,
    );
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
    `TSH-Chart · ${symbol}.P ${timeframe.toUpperCase()}`,
    12,
    rect.height - 32,
  );

  return canvasToPngBlob(output);
}

export async function captureFullWorkspace(
  meta: WorkspaceSnapshotMeta,
): Promise<Blob> {
  void meta;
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
    await drawWorkspaceHeader(ctx, headerEl, rootRect);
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

    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = "#71717a";
    const actionsText = "SWAP  MAX";
    const aw = ctx.measureText(actionsText).width;
    ctx.fillText(actionsText, px + pRect.width - aw - 8, py + pRect.height / 2);
  });

  const dockPanels = rootEl.querySelectorAll("[data-dock-panel]");
  dockPanels.forEach((el) => {
    drawDockPanel(ctx, el as HTMLElement, rootRect);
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
