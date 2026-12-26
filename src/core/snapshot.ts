export interface WorkspaceSnapshotMeta {
  symbol: string;
  timeframe: string;
  statusLabel: string;
}

interface SnapshotThemePalette {
  canvas: string;
  surface: string;
  subtle: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
}

const FONT_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const FONT_SANS =
  "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif";

function getSnapshotPalette(): SnapshotThemePalette {
  const styles = window.getComputedStyle(document.documentElement);
  const readVar = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    canvas: readVar("--tsh-canvas", "#09090b"),
    surface: readVar("--tsh-surface", "#0c0c0e"),
    subtle: readVar("--tsh-subtle", "#1c1c21"),
    border: readVar("--tsh-border", "#242429"),
    textPrimary: readVar("--tsh-text-primary", "#f4f4f5"),
    textSecondary: readVar("--tsh-text-secondary", "#a1a1aa"),
    textMuted: readVar("--tsh-text-muted", "#71717a"),
    accent: readVar("--tsh-accent", "#d97706"),
  };
}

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
  const rawRootColor = window.getComputedStyle(svgEl).color || "#f4f4f5";
  const normRootColor = normalizeCanvasColor(rawRootColor);
  const computedColor = !isTransparentColor(normRootColor)
    ? normRootColor
    : rawRootColor;

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(rect.width));
  clone.setAttribute("height", String(rect.height));
  clone.style.color = computedColor;

  const origNodes = [svgEl, ...Array.from(svgEl.querySelectorAll("*"))];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll("*"))];
  const limit = Math.min(origNodes.length, cloneNodes.length);

  for (let i = 0; i < limit; i += 1) {
    const orig = origNodes[i];
    const node = cloneNodes[i];
    const origStroke = orig.getAttribute("stroke");
    const origFill = orig.getAttribute("fill");

    if (origStroke === "currentColor") {
      node.setAttribute("stroke", computedColor);
    } else if (origStroke === null && orig instanceof SVGGeometryElement) {
      const csStroke = window.getComputedStyle(orig).stroke;
      if (csStroke && csStroke !== "none" && !csStroke.startsWith("url(")) {
        node.setAttribute("stroke", normalizeCanvasColor(csStroke) || csStroke);
      }
    }

    if (origFill === "currentColor") {
      node.setAttribute("fill", computedColor);
    } else if (origFill === null && orig instanceof SVGGeometryElement) {
      const csFill = window.getComputedStyle(orig).fill;
      if (csFill && csFill !== "none" && !csFill.startsWith("url(")) {
        node.setAttribute("fill", normalizeCanvasColor(csFill) || csFill);
      }
    }
  }

  const xml = new XMLSerializer().serializeToString(clone);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function preloadSvgImages(
  containerEl: HTMLElement,
): Promise<Map<SVGSVGElement, HTMLImageElement>> {
  const cRect = containerEl.getBoundingClientRect();
  const svgs = Array.from(containerEl.querySelectorAll("svg")).filter((svg) => {
    const cs = window.getComputedStyle(svg);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = svg.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    return (
      r.right > cRect.left - 1 &&
      r.left < cRect.right + 1 &&
      r.bottom > cRect.top - 1 &&
      r.top < cRect.bottom + 1
    );
  });

  const map = new Map<SVGSVGElement, HTMLImageElement>();
  if (svgs.length === 0) return map;

  const loaded = await Promise.all(
    svgs.map(async (svg) => ({
      svg,
      img: await serializeSvgToImage(svg),
    })),
  );
  for (const entry of loaded) {
    if (entry.img) {
      map.set(entry.svg, entry.img);
    }
  }
  return map;
}

interface ClipRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function intersectClip(a: ClipRect, b: ClipRect): ClipRect | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom };
}

function normalizeCanvasColor(color: string): string {
  if (!color) return "";
  const srgbMatch = color.match(
    /^color\(srgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)(?:\s*\/\s*([\d.eE+-]+))?\)$/,
  );
  if (!srgbMatch) return color;
  const r = Math.round(Math.min(1, Math.max(0, Number(srgbMatch[1]))) * 255);
  const g = Math.round(Math.min(1, Math.max(0, Number(srgbMatch[2]))) * 255);
  const b = Math.round(Math.min(1, Math.max(0, Number(srgbMatch[3]))) * 255);
  const a = srgbMatch[4] !== undefined ? Number(srgbMatch[4]) : 1;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function isTransparentColor(color: string): boolean {
  if (!color || color === "transparent") return true;
  const slashAlpha = color.match(/\/\s*([\d.eE+-]+)\s*\)$/);
  if (slashAlpha && Number(slashAlpha[1]) <= 0) return true;
  const commaRgba = color.match(
    /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.eE+-]+)\s*\)$/,
  );
  if (commaRgba && Number(commaRgba[1]) <= 0) return true;
  return false;
}

function applyTextTransform(text: string, transform: string): string {
  if (transform === "uppercase") return text.toUpperCase();
  if (transform === "lowercase") return text.toLowerCase();
  if (transform === "capitalize") {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function buildCanvasFont(style: CSSStyleDeclaration): string {
  const fStyle = style.fontStyle || "normal";
  const fWeight = style.fontWeight || "400";
  const fSize = style.fontSize || "10px";
  const fFamily = style.fontFamily || FONT_MONO;
  return `${fStyle} ${fWeight} ${fSize} ${fFamily}`;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawElementBorders(
  ctx: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const bwT = parseFloat(style.borderTopWidth) || 0;
  const bwR = parseFloat(style.borderRightWidth) || 0;
  const bwB = parseFloat(style.borderBottomWidth) || 0;
  const bwL = parseFloat(style.borderLeftWidth) || 0;

  const colT = normalizeCanvasColor(style.borderTopColor);
  const colR = normalizeCanvasColor(style.borderRightColor);
  const colB = normalizeCanvasColor(style.borderBottomColor);
  const colL = normalizeCanvasColor(style.borderLeftColor);

  const visT =
    bwT > 0 && style.borderTopStyle !== "none" && !isTransparentColor(colT);
  const visR =
    bwR > 0 && style.borderRightStyle !== "none" && !isTransparentColor(colR);
  const visB =
    bwB > 0 && style.borderBottomStyle !== "none" && !isTransparentColor(colB);
  const visL =
    bwL > 0 && style.borderLeftStyle !== "none" && !isTransparentColor(colL);

  if (!visT && !visR && !visB && !visL) return;

  if (
    visT &&
    visR &&
    visB &&
    visL &&
    radius > 0 &&
    bwT === bwR &&
    bwT === bwB &&
    bwT === bwL &&
    colT === colR &&
    colT === colB &&
    colT === colL
  ) {
    ctx.strokeStyle = colT;
    ctx.lineWidth = bwT;
    traceRoundedRect(
      ctx,
      x + bwT / 2,
      y + bwT / 2,
      w - bwT,
      h - bwT,
      Math.max(0, radius - bwT / 2),
    );
    ctx.stroke();
    return;
  }

  if (visT) {
    ctx.fillStyle = colT;
    ctx.fillRect(x, y, w, bwT);
  }
  if (visB) {
    ctx.fillStyle = colB;
    ctx.fillRect(x, y + h - bwB, w, bwB);
  }
  if (visL) {
    ctx.fillStyle = colL;
    ctx.fillRect(x, y, bwL, h);
  }
  if (visR) {
    ctx.fillStyle = colR;
    ctx.fillRect(x + w - bwR, y, bwR, h);
  }
}

function getChildPaintRank(node: ChildNode): number {
  if (node.nodeType !== Node.ELEMENT_NODE) return 1;
  const style = window.getComputedStyle(node as HTMLElement);
  if (style.zIndex !== "auto") {
    const z = Number(style.zIndex);
    if (Number.isFinite(z)) {
      return z > 0 ? 10 + z : z === 0 ? 1 : z;
    }
  }
  if (style.position === "sticky") return 5;
  if (style.position === "absolute") return 0;
  return 1;
}

function drawTextNode(
  ctx: CanvasRenderingContext2D,
  node: ChildNode,
  parentEl: HTMLElement,
  parentStyle: CSSStyleDeclaration,
  rootRect: DOMRect,
  clip: ClipRect,
): void {
  const trimmed = (node.textContent ?? "").trim();
  if (!trimmed) return;

  const color = normalizeCanvasColor(parentStyle.color);
  if (isTransparentColor(color)) return;

  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 0 && r.height > 0,
  );
  if (rects.length === 0) return;

  const text = applyTextTransform(trimmed, parentStyle.textTransform);
  ctx.font = buildCanvasFont(parentStyle);
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";

  const align = parentStyle.textAlign;

  if (rects.length === 1) {
    const r = rects[0];
    const left = r.left - rootRect.left;
    const right = r.right - rootRect.left;
    const top = r.top - rootRect.top;
    const bottom = r.bottom - rootRect.top;
    if (
      right <= clip.left ||
      left >= clip.right ||
      bottom <= clip.top ||
      top >= clip.bottom
    ) {
      return;
    }

    const midY = (top + bottom) / 2;
    if (align === "right" || align === "end") {
      ctx.textAlign = "right";
      ctx.fillText(text, right, midY);
    } else if (align === "center") {
      ctx.textAlign = "center";
      ctx.fillText(text, (left + right) / 2, midY);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(text, left, midY);
    }
    return;
  }

  const pRect = parentEl.getBoundingClientRect();
  const padL = parseFloat(parentStyle.paddingLeft) || 0;
  const padR = parseFloat(parentStyle.paddingRight) || 0;
  const maxWidth = Math.max(12, pRect.width - padL - padR);
  const fSize = parseFloat(parentStyle.fontSize) || 10;
  const lineHeight = parseFloat(parentStyle.lineHeight) || fSize * 1.25;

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
  if (current) lines.push(current);

  const first = rects[0];
  const startY = first.top - rootRect.top + first.height / 2;
  const pLeft = pRect.left - rootRect.left + padL;
  const pRight = pRect.right - rootRect.left - padR;

  lines.forEach((line, idx) => {
    const y = startY + idx * lineHeight;
    if (align === "right" || align === "end") {
      ctx.textAlign = "right";
      ctx.fillText(line, pRight, y);
    } else if (align === "center") {
      ctx.textAlign = "center";
      ctx.fillText(line, (pLeft + pRight) / 2, y);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(line, pLeft, y);
    }
  });
}

function drawSelectElement(
  ctx: CanvasRenderingContext2D,
  el: HTMLSelectElement,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  w: number,
  h: number,
  clip: ClipRect,
): void {
  const color = normalizeCanvasColor(style.color);
  if (isTransparentColor(color)) return;

  const bl = parseFloat(style.borderLeftWidth) || 0;
  const br = parseFloat(style.borderRightWidth) || 0;
  const bt = parseFloat(style.borderTopWidth) || 0;
  const bb = parseFloat(style.borderBottomWidth) || 0;
  const padL = Math.max(4, parseFloat(style.paddingLeft) || 0);

  const selected = el.options[el.selectedIndex];
  const raw = (selected?.text ?? el.value ?? "").trim();
  if (raw) {
    const textClip = intersectClip(clip, {
      left: x + bl + padL,
      top: y + bt,
      right: x + w - br - 12,
      bottom: y + h - bb,
    });
    if (textClip) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        textClip.left,
        textClip.top,
        textClip.right - textClip.left,
        textClip.bottom - textClip.top,
      );
      ctx.clip();
      ctx.font = buildCanvasFont(style);
      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(
        applyTextTransform(raw, style.textTransform),
        x + bl + padL,
        y + h / 2,
      );
      ctx.restore();
    }
  }

  const cx = x + w - br - 7;
  const cy = y + h / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, cy - 1.2);
  ctx.lineTo(cx, cy + 1.4);
  ctx.lineTo(cx + 2.5, cy - 1.2);
  ctx.stroke();
}

function drawInputElement(
  ctx: CanvasRenderingContext2D,
  el: HTMLInputElement,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  w: number,
  h: number,
  clip: ClipRect,
  mutedFallback: string,
): void {
  const showPlaceholder = !el.value && Boolean(el.placeholder);
  const text = showPlaceholder ? el.placeholder : el.value;
  if (!text) return;

  const bl = parseFloat(style.borderLeftWidth) || 0;
  const br = parseFloat(style.borderRightWidth) || 0;
  const bt = parseFloat(style.borderTopWidth) || 0;
  const bb = parseFloat(style.borderBottomWidth) || 0;
  const padL = parseFloat(style.paddingLeft) || 0;
  const padR = parseFloat(style.paddingRight) || 0;

  const textClip = intersectClip(clip, {
    left: x + bl + padL,
    top: y + bt,
    right: x + w - br - padR,
    bottom: y + h - bb,
  });
  if (!textClip) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    textClip.left,
    textClip.top,
    textClip.right - textClip.left,
    textClip.bottom - textClip.top,
  );
  ctx.clip();
  ctx.font = buildCanvasFont(style);
  ctx.fillStyle = showPlaceholder
    ? mutedFallback
    : normalizeCanvasColor(style.color);
  ctx.textBaseline = "middle";

  if (style.textAlign === "right" || style.textAlign === "end") {
    ctx.textAlign = "right";
    ctx.fillText(text, x + w - br - padR, y + h / 2);
  } else if (style.textAlign === "center") {
    ctx.textAlign = "center";
    ctx.fillText(text, x + w / 2, y + h / 2);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(text, x + bl + padL, y + h / 2);
  }
  ctx.restore();
}

function drawDomSubtree(
  ctx: CanvasRenderingContext2D,
  el: Element,
  rootRect: DOMRect,
  clip: ClipRect,
  mutedFallback: string,
  svgImages?: ReadonlyMap<SVGSVGElement, HTMLImageElement>,
): void {
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const x = rect.left - rootRect.left;
  const y = rect.top - rootRect.top;
  const w = rect.width;
  const h = rect.height;

  if (
    x + w <= clip.left ||
    x >= clip.right ||
    y + h <= clip.top ||
    y >= clip.bottom
  ) {
    return;
  }

  ctx.save();

  const opacity = parseFloat(style.opacity);
  if (Number.isFinite(opacity) && opacity < 1) {
    if (opacity <= 0) {
      ctx.restore();
      return;
    }
    ctx.globalAlpha *= opacity;
  }

  const radius = Math.min(
    parseFloat(style.borderTopLeftRadius) || 0,
    w / 2,
    h / 2,
  );

  const bg = normalizeCanvasColor(style.backgroundColor);
  if (!isTransparentColor(bg)) {
    ctx.fillStyle = bg;
    if (radius > 0) {
      traceRoundedRect(ctx, x, y, w, h, radius);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
    }
  }

  drawElementBorders(ctx, style, x, y, w, h, radius);

  if (el instanceof SVGSVGElement) {
    const img = svgImages?.get(el);
    if (img) {
      ctx.drawImage(img, x, y, w, h);
    }
    ctx.restore();
    return;
  }

  if (!(el instanceof HTMLElement)) {
    ctx.restore();
    return;
  }

  if (el instanceof HTMLSelectElement) {
    drawSelectElement(ctx, el, style, x, y, w, h, clip);
    ctx.restore();
    return;
  }

  if (el instanceof HTMLInputElement) {
    drawInputElement(ctx, el, style, x, y, w, h, clip, mutedFallback);
    ctx.restore();
    return;
  }

  let childClip = clip;
  const isScroll =
    style.overflowX === "auto" ||
    style.overflowX === "scroll" ||
    style.overflowY === "auto" ||
    style.overflowY === "scroll";
  const clipsX = style.overflowX !== "visible";
  const clipsY =
    isScroll || (style.overflowY !== "visible" && el.tagName !== "SPAN");

  if (clipsX || clipsY) {
    const bl = parseFloat(style.borderLeftWidth) || 0;
    const br = parseFloat(style.borderRightWidth) || 0;
    const bt = parseFloat(style.borderTopWidth) || 0;
    const bb = parseFloat(style.borderBottomWidth) || 0;

    const next = intersectClip(clip, {
      left: clipsX ? x + bl : clip.left,
      top: clipsY ? y + bt : clip.top,
      right: clipsX
        ? el.clientWidth > 0
          ? x + bl + el.clientWidth
          : x + w - br
        : clip.right,
      bottom: clipsY
        ? el.clientHeight > 0
          ? y + bt + el.clientHeight
          : y + h - bb
        : clip.bottom,
    });

    if (!next) {
      ctx.restore();
      return;
    }

    childClip = next;
    ctx.beginPath();
    ctx.rect(
      childClip.left,
      childClip.top,
      childClip.right - childClip.left,
      childClip.bottom - childClip.top,
    );
    ctx.clip();
  }

  const children = Array.from(el.childNodes)
    .map((node, index) => ({
      node,
      index,
      rank: getChildPaintRank(node),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);

  for (const entry of children) {
    if (entry.node.nodeType === Node.TEXT_NODE) {
      drawTextNode(
        ctx,
        entry.node,
        el as HTMLElement,
        style,
        rootRect,
        childClip,
      );
    } else if (entry.node.nodeType === Node.ELEMENT_NODE) {
      drawDomSubtree(
        ctx,
        entry.node as Element,
        rootRect,
        childClip,
        mutedFallback,
        svgImages,
      );
    }
  }

  ctx.restore();
}

function drawOverlayLine(
  ctx: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  selector: string,
  originX: number,
  originY: number,
  cRect: DOMRect,
): void {
  const el = containerEl.querySelector(selector) as HTMLElement | null;
  if (!el || el.style.display === "none") return;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return;

  const computed = window.getComputedStyle(el);
  const strokeColor =
    el.style.borderTopColor || computed.borderTopColor || "#d4d4d8";
  const lineStyle =
    el.style.borderTopStyle || computed.borderTopStyle || "dotted";

  const x1 = originX + (rect.left - cRect.left);
  const x2 = x1 + rect.width;
  const y = Math.round(originY + (rect.top - cRect.top)) + 0.5;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1;
  if (lineStyle === "dotted") {
    ctx.setLineDash([2, 2]);
  } else if (lineStyle === "dashed") {
    ctx.setLineDash([5, 4]);
  } else {
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawSideTagBadge(
  ctx: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  selector: string,
  originX: number,
  originY: number,
  cRect: DOMRect,
): void {
  const badgeEl = containerEl.querySelector(selector) as HTMLElement | null;
  if (!badgeEl || badgeEl.style.display === "none") return;

  const bRect = badgeEl.getBoundingClientRect();
  if (bRect.width <= 0 || bRect.height <= 0) return;

  const bx = originX + (bRect.left - cRect.left);
  const by = originY + (bRect.top - cRect.top);
  const bgColor = badgeEl.style.backgroundColor || "#71717a";
  const textColor = badgeEl.style.color || "#f4f4f5";

  ctx.fillStyle = bgColor;
  ctx.fillRect(bx, by, bRect.width, bRect.height);

  const tagEl = badgeEl.querySelector("[data-badge-tag]") as HTMLElement | null;
  const priceEl = badgeEl.querySelector(
    "[data-badge-price]",
  ) as HTMLElement | null;

  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  const midY = by + bRect.height / 2;

  if (tagEl) {
    const tRect = tagEl.getBoundingClientRect();
    const tx = originX + (tRect.left - cRect.left);
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillText(tagEl.textContent?.trim() ?? "", tx + 6, midY);

    ctx.strokeStyle =
      textColor === "#09090b"
        ? "rgba(9, 9, 11, 0.22)"
        : "rgba(244, 244, 245, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx + tRect.width - 0.5, by);
    ctx.lineTo(tx + tRect.width - 0.5, by + bRect.height);
    ctx.stroke();
  }

  if (priceEl) {
    const pRect = priceEl.getBoundingClientRect();
    const px = originX + (pRect.left - cRect.left);
    ctx.font = `500 10px ${FONT_MONO}`;
    ctx.fillText(priceEl.textContent?.trim() ?? "", px + 8, midY);
  }
}

const HANDLED_CHART_OVERLAY_SELECTOR = [
  "[data-chart-hud]",
  "[data-chart-custom-last-line]",
  "[data-chart-ask-line]",
  "[data-chart-bid-line]",
  "[data-chart-ask-badge]",
  "[data-chart-bid-badge]",
  "[data-chart-badge]",
  "[data-timeline-strip]",
].join(", ");

async function drawExtraChartOverlays(
  ctx: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  cRect: DOMRect,
  originX: number,
  originY: number,
  palette: SnapshotThemePalette,
): Promise<void> {
  const originRect = DOMRect.fromRect({
    x: cRect.left - originX,
    y: cRect.top - originY,
    width: cRect.width,
    height: cRect.height,
  });
  const chartClip: ClipRect = {
    left: originX,
    top: originY,
    right: originX + cRect.width,
    bottom: originY + cRect.height,
  };

  const overlayRoots: HTMLElement[] = [];
  const collectOverlayRoots = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (child.tagName === "TABLE" || child.tagName === "CANVAS") continue;
      if (child.matches(HANDLED_CHART_OVERLAY_SELECTOR)) continue;

      const containsHandled =
        child.querySelector("table, canvas") !== null ||
        child.querySelector(HANDLED_CHART_OVERLAY_SELECTOR) !== null;
      if (containsHandled) {
        collectOverlayRoots(child);
        continue;
      }

      if (child instanceof HTMLElement) {
        const cs = window.getComputedStyle(child);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const r = child.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        overlayRoots.push(child);
      }
    }
  };

  collectOverlayRoots(containerEl);
  if (overlayRoots.length === 0) return;

  const svgImages = new Map<SVGSVGElement, HTMLImageElement>();
  const loadedMaps = await Promise.all(
    overlayRoots.map((el) => preloadSvgImages(el)),
  );
  for (const map of loadedMaps) {
    map.forEach((img, svg) => svgImages.set(svg, img));
  }

  for (const el of overlayRoots) {
    drawDomSubtree(
      ctx,
      el,
      originRect,
      chartClip,
      palette.textMuted,
      svgImages,
    );
  }
}

async function drawChartContainer(
  ctx: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  originX: number,
  originY: number,
  palette: SnapshotThemePalette,
): Promise<void> {
  const cRect = containerEl.getBoundingClientRect();
  if (cRect.width <= 0 || cRect.height <= 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(originX, originY, cRect.width, cRect.height);
  ctx.clip();

  ctx.fillStyle = palette.canvas;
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

  const chartTable = containerEl.querySelector("table");
  if (chartTable) {
    const isVisibleColor = (c: string) =>
      Boolean(c) && c !== "transparent" && c !== "rgba(0, 0, 0, 0)";

    ctx.save();
    chartTable.querySelectorAll("tr, td, div").forEach((node) => {
      const el = node as HTMLElement;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;

      const x = originX + (r.left - cRect.left);
      const y = originY + (r.top - cRect.top);
      const cs = getComputedStyle(el);

      if (
        ((r.height <= 4 && r.width > 16) || (r.width <= 4 && r.height > 16)) &&
        isVisibleColor(cs.backgroundColor)
      ) {
        ctx.fillStyle = cs.backgroundColor;
        ctx.fillRect(x, y, r.width, r.height);
      }

      if (el.tagName === "TD" || el.tagName === "TR") {
        const bt = parseFloat(cs.borderTopWidth);
        if (bt >= 0.5 && isVisibleColor(cs.borderTopColor)) {
          ctx.fillStyle = cs.borderTopColor;
          ctx.fillRect(x, y, r.width, bt);
        }
        const bb = parseFloat(cs.borderBottomWidth);
        if (bb >= 0.5 && isVisibleColor(cs.borderBottomColor)) {
          ctx.fillStyle = cs.borderBottomColor;
          ctx.fillRect(x, y + r.height - bb, r.width, bb);
        }
        const bl = parseFloat(cs.borderLeftWidth);
        if (bl >= 0.5 && isVisibleColor(cs.borderLeftColor)) {
          ctx.fillStyle = cs.borderLeftColor;
          ctx.fillRect(x, y, bl, r.height);
        }
        const br = parseFloat(cs.borderRightWidth);
        if (br >= 0.5 && isVisibleColor(cs.borderRightColor)) {
          ctx.fillStyle = cs.borderRightColor;
          ctx.fillRect(x + r.width - br, y, br, r.height);
        }
      }
    });
    ctx.restore();
  }

  drawOverlayLine(
    ctx,
    containerEl,
    "[data-chart-custom-last-line]",
    originX,
    originY,
    cRect,
  );
  drawOverlayLine(
    ctx,
    containerEl,
    "[data-chart-ask-line]",
    originX,
    originY,
    cRect,
  );
  drawOverlayLine(
    ctx,
    containerEl,
    "[data-chart-bid-line]",
    originX,
    originY,
    cRect,
  );

  const hudEl = containerEl.querySelector(
    "[data-chart-hud]",
  ) as HTMLElement | null;
  if (hudEl) {
    ctx.save();
    ctx.textBaseline = "middle";
    const items = hudEl.querySelectorAll(":scope > span");
    items.forEach((span, idx) => {
      const sRect = span.getBoundingClientRect();
      const sx = originX + (sRect.left - cRect.left);
      const sy = originY + (sRect.top - cRect.top) + sRect.height / 2;
      const el = span as HTMLElement;
      const innerSpan = el.querySelector("span") as HTMLElement | null;

      ctx.font = idx === 0 ? `600 11px ${FONT_MONO}` : `11px ${FONT_MONO}`;

      if (innerSpan) {
        const labelText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("");
        const valueText = innerSpan.textContent ?? "";

        ctx.fillStyle = window.getComputedStyle(el).color || palette.textMuted;
        ctx.fillText(labelText, sx, sy);

        const vRect = innerSpan.getBoundingClientRect();
        const vx = originX + (vRect.left - cRect.left);
        const vy = originY + (vRect.top - cRect.top) + vRect.height / 2;
        ctx.fillStyle =
          window.getComputedStyle(innerSpan).color || palette.accent;
        ctx.fillText(valueText, vx, vy);
      } else {
        ctx.fillStyle =
          window.getComputedStyle(el).color ||
          (idx === 0 ? palette.textPrimary : palette.accent);
        ctx.fillText(el.textContent ?? "", sx, sy);
      }
    });
    ctx.restore();
  }

  await drawExtraChartOverlays(
    ctx,
    containerEl,
    cRect,
    originX,
    originY,
    palette,
  );

  drawSideTagBadge(
    ctx,
    containerEl,
    "[data-chart-ask-badge]",
    originX,
    originY,
    cRect,
  );
  drawSideTagBadge(
    ctx,
    containerEl,
    "[data-chart-bid-badge]",
    originX,
    originY,
    cRect,
  );

  const badgeEl = containerEl.querySelector(
    "[data-chart-badge]",
  ) as HTMLElement | null;
  if (badgeEl && badgeEl.style.display !== "none") {
    const bRect = badgeEl.getBoundingClientRect();
    if (bRect.width > 0 && bRect.height > 0) {
      const bx = originX + (bRect.left - cRect.left);
      const by = originY + (bRect.top - cRect.top);

      ctx.fillStyle = badgeEl.style.backgroundColor || "#d4d4d8";
      ctx.fillRect(bx, by, bRect.width, bRect.height);

      const spans = badgeEl.querySelectorAll("span");
      const priceText = spans[0]?.textContent ?? "";
      const timerEl = spans[1] as HTMLElement | undefined;
      const showTimer = timerEl && timerEl.style.display !== "none";
      const timerText = showTimer ? (timerEl.textContent ?? "") : "";

      ctx.fillStyle = badgeEl.style.color || "#09090b";
      ctx.textBaseline = "top";
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillText(priceText, bx + 8, by + (showTimer ? 4 : 5));

      if (showTimer && timerText) {
        ctx.font = `10px ${FONT_MONO}`;
        ctx.fillText(timerText, bx + 8, by + 17);
      }
    }
  }

  ctx.restore();
}

async function drawWorkspaceHeader(
  ctx: CanvasRenderingContext2D,
  headerEl: HTMLElement,
  rootRect: DOMRect,
  palette: SnapshotThemePalette,
): Promise<void> {
  const hRect = headerEl.getBoundingClientRect();
  const hx = hRect.left - rootRect.left;
  const hy = hRect.top - rootRect.top;

  ctx.save();
  ctx.beginPath();
  ctx.rect(hx, hy, hRect.width, hRect.height);
  ctx.clip();

  ctx.fillStyle = palette.surface;
  ctx.fillRect(hx, hy, hRect.width, hRect.height);

  ctx.strokeStyle = palette.border;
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
      ctx.fillStyle = palette.subtle;
      ctx.fillRect(x, y, r.width, r.height - 1);
    }

    ctx.strokeStyle = palette.border;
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
      ctx.fillStyle = palette.subtle;
      ctx.fillRect(x, y, r.width, r.height);
    }

    ctx.font = `${active ? "600" : "400"} 11px ${FONT_MONO}`;
    ctx.fillStyle = active ? palette.textPrimary : palette.textSecondary;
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
    const color = el.getAttribute("data-dot-color") ?? palette.textSecondary;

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
        ? palette.textPrimary
        : tone === "secondary"
          ? palette.textSecondary
          : tone === "accent"
            ? palette.accent
            : palette.textMuted;
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, y + r.height / 2);
  });

  const badges = headerEl.querySelectorAll("[data-header-badge]");
  badges.forEach((badge) => {
    const el = badge as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;

    const x = r.left - rootRect.left;
    const y = r.top - rootRect.top;
    const label = el.textContent?.trim() ?? "";
    if (!label) return;

    const bg = getComputedStyle(el).backgroundColor;
    ctx.fillStyle =
      bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent"
        ? bg
        : palette.subtle;
    ctx.fillRect(x, y, r.width, r.height);

    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textBaseline = "middle";
    const textW = ctx.measureText(label).width;
    ctx.fillText(label, x + (r.width - textW) / 2, y + r.height / 2 + 0.5);
  });

  const svgList = Array.from(headerEl.querySelectorAll("svg")).filter((svg) => {
    const r = svg.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.top >= hRect.top - 1 &&
      r.bottom <= hRect.bottom + 1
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
  ctx.restore();
}

async function drawDockPanel(
  ctx: CanvasRenderingContext2D,
  panelEl: HTMLElement,
  rootRect: DOMRect,
  palette: SnapshotThemePalette,
  drawOuterBorder = true,
): Promise<void> {
  const dRect = panelEl.getBoundingClientRect();
  if (dRect.width <= 0 || dRect.height <= 0) return;

  const dx = dRect.left - rootRect.left;
  const dy = dRect.top - rootRect.top;
  const panelClip: ClipRect = {
    left: dx,
    top: dy,
    right: dx + dRect.width,
    bottom: dy + dRect.height,
  };

  const svgImages = await preloadSvgImages(panelEl);

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dRect.width, dRect.height);
  ctx.clip();
  drawDomSubtree(
    ctx,
    panelEl,
    rootRect,
    panelClip,
    palette.textMuted,
    svgImages,
  );
  ctx.restore();

  if (drawOuterBorder) {
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(dx + 0.5, dy + 0.5, dRect.width - 1, dRect.height - 1);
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

  const palette = getSnapshotPalette();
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
  await drawChartContainer(ctx, chartEl, 0, 0, palette);

  const stripEl = chartEl.querySelector(
    "[data-timeline-strip]",
  ) as HTMLElement | null;
  const stripHeight = stripEl ? stripEl.getBoundingClientRect().height : 0;

  const mainPaneRow = Array.from(chartEl.querySelectorAll("table tr")).find(
    (tr) => tr.getBoundingClientRect().height > 40,
  );
  const watermarkY = mainPaneRow
    ? mainPaneRow.getBoundingClientRect().bottom - rect.top - 8
    : rect.height - 32 - stripHeight;

  ctx.font = `10px ${FONT_MONO}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textBaseline = "bottom";
  ctx.fillText(
    `TSH-Chart · ${symbol}.P ${timeframe.toUpperCase()}`,
    12,
    watermarkY,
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

  const palette = getSnapshotPalette();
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
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0, 0, rootRect.width, rootRect.height);

  const chartEls = Array.from(rootEl.querySelectorAll("[data-chart-root]"));
  for (const el of chartEls) {
    const htmlEl = el as HTMLElement;
    const eRect = htmlEl.getBoundingClientRect();
    await drawChartContainer(
      ctx,
      htmlEl,
      eRect.left - rootRect.left,
      eRect.top - rootRect.top,
      palette,
    );
  }

  const paneHeaders = rootEl.querySelectorAll("[data-pane-header]");
  paneHeaders.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const pRect = htmlEl.getBoundingClientRect();
    const px = pRect.left - rootRect.left;
    const py = pRect.top - rootRect.top;

    ctx.fillStyle = palette.surface;
    ctx.fillRect(px, py, pRect.width, pRect.height);

    ctx.strokeStyle = palette.border;
    ctx.strokeRect(px + 0.5, py + 0.5, pRect.width - 1, pRect.height - 1);

    const label = htmlEl.getAttribute("data-pane-label") ?? "";
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + 8, py + pRect.height / 2);

    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = palette.textMuted;
    const actionsText = "SWAP  MAX";
    const aw = ctx.measureText(actionsText).width;
    ctx.fillText(actionsText, px + pRect.width - aw - 8, py + pRect.height / 2);
  });

  const dockPanels = Array.from(rootEl.querySelectorAll("[data-dock-panel]"));
  for (const el of dockPanels) {
    await drawDockPanel(ctx, el as HTMLElement, rootRect, palette);
  }

  const toolbarEl = rootEl.querySelector(
    "[data-drawing-toolbar]",
  ) as HTMLElement | null;
  if (toolbarEl) {
    await drawDockPanel(ctx, toolbarEl, rootRect, palette, false);
  }

  const headerEl = rootEl.querySelector(
    "[data-workspace-header]",
  ) as HTMLElement | null;
  if (headerEl) {
    await drawWorkspaceHeader(ctx, headerEl, rootRect, palette);
  }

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
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard image API unsupported");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
