import { useSyncExternalStore } from "react";
import {
  DEFAULT_RISK_USD,
  DRAWINGS_STORAGE_KEY,
  isAvpDrawing,
  isFrvpDrawing,
  isPositionDrawing,
  isPositionDrawingType,
  isTwoPointDrawingType,
  sanitizeAvpStyle,
  sanitizeHexColor,
  sanitizeProfileMode,
  sanitizeProfileSide,
  sanitizeRiskUsd,
  type AvpStyle,
  type ProfileNodeSettings,
  type Drawing,
  type DrawingPoint,
  type DrawingsPersistedState,
  type DrawingTool,
  type DrawingType,
  type ProfileMode,
  type ProfileSide,
} from "./types";

const MAX_UNDO_DEPTH = 50;

export const EMPTY_DRAWINGS: Drawing[] = [];

export interface DrawingsStoreSnapshot {
  toolbarVisible: boolean;
  magnetEnabled: boolean;
  defaultRiskUsd: number;
  activeTool: DrawingTool;
  bySymbol: Record<string, Drawing[]>;
  undoDepthBySymbol: Record<string, number>;
  redoDepthBySymbol: Record<string, number>;
  selectedByPane: Record<string, string | null>;
}

export interface DrawingClipboardEntry {
  symbol: string;
  drawing: Drawing;
  pasteCount: number;
}

const DEFAULT_PERSISTED: DrawingsPersistedState = {
  version: 1,
  toolbarVisible: true,
  magnetEnabled: false,
  defaultRiskUsd: DEFAULT_RISK_USD,
  bySymbol: {},
};

function isFinitePoint(value: unknown): value is DrawingPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.time === "number" &&
    Number.isFinite(point.time) &&
    typeof point.price === "number" &&
    Number.isFinite(point.price)
  );
}

function sanitizeDrawing(value: unknown): Drawing | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;

  if (typeof item.id !== "string" || item.id.length === 0) return null;
  if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt)) {
    return null;
  }
  if (typeof item.type !== "string" || !Array.isArray(item.points)) return null;

  const color = typeof item.color === "string" ? item.color : undefined;
  const base = {
    id: item.id,
    createdAt: item.createdAt,
    ...(color ? { color } : {}),
    ...(item.extend === true ? { extend: true } : {}),
    ...(item.locked === true ? { locked: true } : {}),
  };

  if (item.type === "horizontal_ray") {
    if (item.points.length !== 1 || !isFinitePoint(item.points[0])) return null;
    return {
      ...base,
      type: "horizontal_ray",
      points: [{ time: item.points[0].time, price: item.points[0].price }],
    };
  }

  if (item.type === "avp") {
    if (item.points.length !== 1 || !isFinitePoint(item.points[0])) return null;
    const histogramSide = sanitizeProfileSide(item.histogramSide);
    const style = sanitizeAvpStyle(item.style);
    const nodeSettings = sanitizeNodeSettings(
      item.nodeSettings as ProfileNodeSettings | undefined,
    );
    return {
      ...base,
      type: "avp",
      points: [{ time: item.points[0].time, price: item.points[0].price }],
      ...(histogramSide ? { histogramSide } : {}),
      ...(style ? { style } : {}),
      ...(nodeSettings ? { nodeSettings } : {}),
    };
  }

  if (item.type === "frvp") {
    if (
      item.points.length !== 2 ||
      !isFinitePoint(item.points[0]) ||
      !isFinitePoint(item.points[1])
    ) {
      return null;
    }
    const [rawA, rawB] = item.points;
    const start = rawA.time <= rawB.time ? rawA : rawB;
    const end = rawA.time <= rawB.time ? rawB : rawA;
    const profileMode = sanitizeProfileMode(item.profileMode);
    const histogramSide = sanitizeProfileSide(item.histogramSide);
    return {
      ...base,
      type: "frvp",
      points: [
        { time: start.time, price: start.price },
        { time: end.time, price: end.price },
      ],
      ...(profileMode ? { profileMode } : {}),
      ...(histogramSide ? { histogramSide } : {}),
      ...(sanitizeNodeSettings(item.nodeSettings as ProfileNodeSettings | undefined)
        ? {
            nodeSettings: sanitizeNodeSettings(
              item.nodeSettings as ProfileNodeSettings | undefined,
            ),
          }
        : {}),
    };
  }

  const type = item.type as DrawingType;

  if (isTwoPointDrawingType(type)) {
    if (
      item.points.length !== 2 ||
      !isFinitePoint(item.points[0]) ||
      !isFinitePoint(item.points[1])
    ) {
      return null;
    }
    return {
      ...base,
      type,
      points: [
        { time: item.points[0].time, price: item.points[0].price },
        { time: item.points[1].time, price: item.points[1].price },
      ],
    };
  }

  if (isPositionDrawingType(type)) {
    if (
      item.points.length !== 3 ||
      !isFinitePoint(item.points[0]) ||
      !isFinitePoint(item.points[1]) ||
      !isFinitePoint(item.points[2])
    ) {
      return null;
    }
    const [entry, target, stop] = item.points;
    if (entry.price <= 0 || target.price <= 0 || stop.price <= 0) return null;
    const validOrder =
      type === "long_position"
        ? target.price > entry.price && entry.price > stop.price
        : target.price < entry.price && entry.price < stop.price;
    if (!validOrder) return null;

    const endTime = Math.max(entry.time, target.time, stop.time);
    const riskUsd = sanitizeRiskUsd(item.riskUsd);
    return {
      ...base,
      type,
      points: [
        { time: entry.time, price: entry.price },
        { time: endTime, price: target.price },
        { time: endTime, price: stop.price },
      ],
      ...(riskUsd !== undefined ? { riskUsd } : {}),
    };
  }

  return null;
}

function sanitizePersisted(raw: unknown): DrawingsPersistedState {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PERSISTED, bySymbol: {} };
  }

  const data = raw as Record<string, unknown>;
  const toolbarVisible =
    typeof data.toolbarVisible === "boolean"
      ? data.toolbarVisible
      : DEFAULT_PERSISTED.toolbarVisible;
  const magnetEnabled =
    typeof data.magnetEnabled === "boolean"
      ? data.magnetEnabled
      : DEFAULT_PERSISTED.magnetEnabled;
  const defaultRiskUsd =
    sanitizeRiskUsd(data.defaultRiskUsd) ?? DEFAULT_PERSISTED.defaultRiskUsd;

  const bySymbol: Record<string, Drawing[]> = {};
  if (data.bySymbol && typeof data.bySymbol === "object") {
    for (const [symbol, list] of Object.entries(
      data.bySymbol as Record<string, unknown>,
    )) {
      if (!Array.isArray(list)) continue;
      const valid = list
        .map(sanitizeDrawing)
        .filter((item): item is Drawing => item !== null);
      if (valid.length > 0) {
        bySymbol[symbol] = valid;
      }
    }
  }

  return {
    version: 1,
    toolbarVisible,
    magnetEnabled,
    defaultRiskUsd,
    bySymbol,
  };
}

function loadFromStorage(): DrawingsPersistedState {
  if (typeof window === "undefined") {
    return { ...DEFAULT_PERSISTED, bySymbol: {} };
  }
  try {
    const raw = window.localStorage.getItem(DRAWINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED, bySymbol: {} };
    return sanitizePersisted(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PERSISTED, bySymbol: {} };
  }
}

function saveToStorage(state: DrawingsStoreSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    const payload: DrawingsPersistedState = {
      version: 1,
      toolbarVisible: state.toolbarVisible,
      magnetEnabled: state.magnetEnabled,
      defaultRiskUsd: state.defaultRiskUsd,
      bySymbol: state.bySymbol,
    };
    window.localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function cloneDrawing(drawing: Drawing): Drawing {
  if (drawing.type === "horizontal_ray") {
    return {
      ...drawing,
      points: [
        { time: drawing.points[0].time, price: drawing.points[0].price },
      ],
    };
  }
  if (isAvpDrawing(drawing)) {
    return {
      ...drawing,
      points: [
        { time: drawing.points[0].time, price: drawing.points[0].price },
      ],
      ...(drawing.style ? { style: { ...drawing.style } } : {}),
    };
  }
  if (isPositionDrawing(drawing)) {
    return {
      ...drawing,
      points: [
        { time: drawing.points[0].time, price: drawing.points[0].price },
        { time: drawing.points[1].time, price: drawing.points[1].price },
        { time: drawing.points[2].time, price: drawing.points[2].price },
      ],
    };
  }
  return {
    ...drawing,
    points: [
      { time: drawing.points[0].time, price: drawing.points[0].price },
      { time: drawing.points[1].time, price: drawing.points[1].price },
    ],
  };
}

function cloneDrawings(list: readonly Drawing[]): Drawing[] {
  return list.map(cloneDrawing);
}

function withSymbolList(
  bySymbol: Record<string, Drawing[]>,
  symbol: string,
  list: Drawing[],
): Record<string, Drawing[]> {
  const next = { ...bySymbol };
  if (list.length === 0) {
    delete next[symbol];
  } else {
    next[symbol] = list;
  }
  return next;
}

const initialPersisted = loadFromStorage();

let snapshot: DrawingsStoreSnapshot = {
  toolbarVisible: initialPersisted.toolbarVisible,
  magnetEnabled: initialPersisted.magnetEnabled,
  defaultRiskUsd: initialPersisted.defaultRiskUsd,
  activeTool: "select",
  bySymbol: initialPersisted.bySymbol,
  undoDepthBySymbol: {},
  redoDepthBySymbol: {},
  selectedByPane: {},
};

const undoBySymbol: Record<string, Drawing[][]> = {};
const redoBySymbol: Record<string, Drawing[][]> = {};
let clipboard: DrawingClipboardEntry | null = null;
const listeners = new Set<() => void>();
let storageListenerAttached = false;

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== DRAWINGS_STORAGE_KEY) return;
  const loaded = loadFromStorage();
  snapshot = {
    ...snapshot,
    toolbarVisible: loaded.toolbarVisible,
    magnetEnabled: loaded.magnetEnabled,
    defaultRiskUsd: loaded.defaultRiskUsd,
    bySymbol: loaded.bySymbol,
  };
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !storageListenerAttached) {
    window.addEventListener("storage", handleStorageEvent);
    storageListenerAttached = true;
  }
  return () => {
    listeners.delete(listener);
    if (
      listeners.size === 0 &&
      typeof window !== "undefined" &&
      storageListenerAttached
    ) {
      window.removeEventListener("storage", handleStorageEvent);
      storageListenerAttached = false;
    }
  };
}

function updateDepthMap(
  current: Record<string, number>,
  stacks: Record<string, Drawing[][]>,
  symbol: string,
): Record<string, number> {
  const depth = stacks[symbol]?.length ?? 0;
  const next = { ...current };
  if (depth === 0) {
    delete next[symbol];
  } else {
    next[symbol] = depth;
  }
  return next;
}

function pushHistorySnapshot(
  stacks: Record<string, Drawing[][]>,
  symbol: string,
  list: readonly Drawing[],
): void {
  const stack = stacks[symbol] ? [...stacks[symbol]] : [];
  stack.push(cloneDrawings(list));
  if (stack.length > MAX_UNDO_DEPTH) {
    stack.splice(0, stack.length - MAX_UNDO_DEPTH);
  }
  stacks[symbol] = stack;
}

function clearRedoStack(symbol: string): void {
  if (redoBySymbol[symbol]) {
    delete redoBySymbol[symbol];
  }
}

function pruneSelectionForSymbol(
  selectedByPane: Record<string, string | null>,
  validIds: Set<string>,
  removedIds: Set<string>,
): Record<string, string | null> {
  let changed = false;
  const next = { ...selectedByPane };
  for (const [paneId, selectedId] of Object.entries(next)) {
    if (selectedId && removedIds.has(selectedId) && !validIds.has(selectedId)) {
      delete next[paneId];
      changed = true;
    }
  }
  return changed ? next : selectedByPane;
}

export function getDrawingsSnapshot(): DrawingsStoreSnapshot {
  return snapshot;
}

export function useDrawingsStore(): DrawingsStoreSnapshot {
  return useSyncExternalStore(
    subscribe,
    getDrawingsSnapshot,
    getDrawingsSnapshot,
  );
}

export function getDrawingsForSymbol(symbol: string): Drawing[] {
  return snapshot.bySymbol[symbol] ?? EMPTY_DRAWINGS;
}

export function setDrawingToolbarVisible(visible: boolean): void {
  if (snapshot.toolbarVisible === visible) return;
  snapshot = { ...snapshot, toolbarVisible: visible };
  saveToStorage(snapshot);
  emit();
}

export function toggleDrawingToolbar(): void {
  setDrawingToolbarVisible(!snapshot.toolbarVisible);
}

export function setDrawingMagnetEnabled(enabled: boolean): void {
  if (snapshot.magnetEnabled === enabled) return;
  snapshot = { ...snapshot, magnetEnabled: enabled };
  saveToStorage(snapshot);
  emit();
}

export function toggleDrawingMagnet(): void {
  setDrawingMagnetEnabled(!snapshot.magnetEnabled);
}

export function setActiveDrawingTool(tool: DrawingTool): void {
  if (snapshot.activeTool === tool) return;
  snapshot = { ...snapshot, activeTool: tool };
  emit();
}

export function setSelectedDrawingForPane(
  paneId: string,
  drawingId: string | null,
): void {
  const prev = snapshot.selectedByPane[paneId] ?? null;
  if (prev === drawingId) return;
  const nextSelected = { ...snapshot.selectedByPane };
  if (drawingId === null) {
    delete nextSelected[paneId];
  } else {
    nextSelected[paneId] = drawingId;
  }
  snapshot = { ...snapshot, selectedByPane: nextSelected };
  emit();
}

export function addDrawing(symbol: string, drawing: Drawing): void {
  const current = snapshot.bySymbol[symbol] ?? EMPTY_DRAWINGS;
  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);
  const nextList = [...current, drawing];
  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
}

export function updateDrawingLive(symbol: string, updated: Drawing): void {
  const current = snapshot.bySymbol[symbol];
  if (!current) return;
  const idx = current.findIndex((item) => item.id === updated.id);
  if (idx === -1) return;
  const nextList = current.slice();
  nextList[idx] = updated;
  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
  };
  emit();
}

export function commitDrawingDrag(
  symbol: string,
  preDragSnapshot: readonly Drawing[],
): void {
  pushHistorySnapshot(undoBySymbol, symbol, preDragSnapshot);
  clearRedoStack(symbol);
  snapshot = {
    ...snapshot,
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
}

export function restoreDrawingsSnapshot(
  symbol: string,
  restoreList: readonly Drawing[],
): void {
  const cloned = cloneDrawings(restoreList);
  const current = snapshot.bySymbol[symbol] ?? EMPTY_DRAWINGS;
  const validIds = new Set(cloned.map((d) => d.id));
  const removedIds = new Set(current.map((d) => d.id));
  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, cloned),
    selectedByPane: pruneSelectionForSymbol(
      snapshot.selectedByPane,
      validIds,
      removedIds,
    ),
  };
  emit();
}

export function toggleDrawingLocked(symbol: string, drawingId: string): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  const nextLocked = !target.locked;
  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing: Drawing = { ...target };
  if (nextLocked) {
    nextDrawing.locked = true;
  } else {
    delete nextDrawing.locked;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function deleteDrawing(symbol: string, drawingId: string): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const nextList = current.filter((item) => item.id !== drawingId);
  if (nextList.length === current.length) return false;

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);
  const validIds = new Set(nextList.map((d) => d.id));
  const removedIds = new Set([drawingId]);

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
    selectedByPane: pruneSelectionForSymbol(
      snapshot.selectedByPane,
      validIds,
      removedIds,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function undoDrawings(symbol: string): boolean {
  const stack = undoBySymbol[symbol];
  if (!stack || stack.length === 0) return false;

  const previous = stack.pop();
  if (!previous) return false;

  const current = snapshot.bySymbol[symbol] ?? EMPTY_DRAWINGS;
  pushHistorySnapshot(redoBySymbol, symbol, current);
  const validIds = new Set(previous.map((d) => d.id));
  const removedIds = new Set(current.map((d) => d.id));

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, previous),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
    selectedByPane: pruneSelectionForSymbol(
      snapshot.selectedByPane,
      validIds,
      removedIds,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function redoDrawings(symbol: string): boolean {
  const stack = redoBySymbol[symbol];
  if (!stack || stack.length === 0) return false;

  const next = stack.pop();
  if (!next) return false;

  const current = snapshot.bySymbol[symbol] ?? EMPTY_DRAWINGS;
  pushHistorySnapshot(undoBySymbol, symbol, current);
  const validIds = new Set(next.map((d) => d.id));
  const removedIds = new Set(current.map((d) => d.id));

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, next),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
    selectedByPane: pruneSelectionForSymbol(
      snapshot.selectedByPane,
      validIds,
      removedIds,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function copyDrawingToClipboard(symbol: string, drawing: Drawing): void {
  clipboard = {
    symbol,
    drawing: cloneDrawing(drawing),
    pasteCount: 0,
  };
}

export function peekDrawingClipboard(): {
  symbol: string;
  drawing: Drawing;
  pasteCount: number;
} | null {
  if (!clipboard) return null;
  return {
    symbol: clipboard.symbol,
    drawing: cloneDrawing(clipboard.drawing),
    pasteCount: clipboard.pasteCount,
  };
}

export function consumeDrawingClipboardPasteStep(): {
  symbol: string;
  drawing: Drawing;
  step: number;
} | null {
  if (!clipboard) return null;
  clipboard.pasteCount += 1;
  return {
    symbol: clipboard.symbol,
    drawing: cloneDrawing(clipboard.drawing),
    step: clipboard.pasteCount,
  };
}

export function cloneDrawingsList(list: readonly Drawing[]): Drawing[] {
  return cloneDrawings(list);
}

export function setDefaultRiskUsd(riskUsd: number): void {
  const valid = sanitizeRiskUsd(riskUsd);
  if (valid === undefined || snapshot.defaultRiskUsd === valid) return;
  snapshot = { ...snapshot, defaultRiskUsd: valid };
  saveToStorage(snapshot);
  emit();
}

export function updateDrawingRiskUsd(
  symbol: string,
  drawingId: string,
  riskUsd: number | undefined,
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  if (!isPositionDrawing(target)) return false;

  const normalized =
    riskUsd === undefined ? undefined : sanitizeRiskUsd(riskUsd);
  if (riskUsd !== undefined && normalized === undefined) return false;
  if (target.riskUsd === normalized) return false;

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (normalized === undefined) {
    delete nextDrawing.riskUsd;
  } else {
    nextDrawing.riskUsd = normalized;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

function avpStylesEqual(
  a: AvpStyle | undefined,
  b: AvpStyle | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys: (keyof AvpStyle)[] = [
    "upColor",
    "downColor",
    "vaUpColor",
    "vaDownColor",
    "pocColor",
    "vaLineColor",
    "anchorLineColor",
  ];
  return keys.every((key) => a[key] === b[key]);
}

function sanitizeNodeSettings(
  raw: ProfileNodeSettings | undefined,
): ProfileNodeSettings | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: ProfileNodeSettings = {};
  if (typeof raw.showVwap === "boolean") out.showVwap = raw.showVwap;
  if (typeof raw.showPeak === "boolean") out.showPeak = raw.showPeak;
  if (typeof raw.showValley === "boolean") out.showValley = raw.showValley;
  if (raw.vwapColor !== undefined) {
    const c = sanitizeHexColor(raw.vwapColor);
    if (c !== undefined) out.vwapColor = c;
  }
  if (raw.peakColor !== undefined) {
    const c = sanitizeHexColor(raw.peakColor);
    if (c !== undefined) out.peakColor = c;
  }
  if (raw.valleyColor !== undefined) {
    const c = sanitizeHexColor(raw.valleyColor);
    if (c !== undefined) out.valleyColor = c;
  }
  if (typeof raw.vwapLineWidth === "number" && Number.isFinite(raw.vwapLineWidth)) {
    out.vwapLineWidth = Math.min(5, Math.max(1, Math.round(raw.vwapLineWidth * 2) / 2));
  }
  if (typeof raw.peakLineWidth === "number" && Number.isFinite(raw.peakLineWidth)) {
    out.peakLineWidth = Math.min(5, Math.max(1, Math.round(raw.peakLineWidth * 2) / 2));
  }
  if (typeof raw.valleyLineWidth === "number" && Number.isFinite(raw.valleyLineWidth)) {
    out.valleyLineWidth = Math.min(5, Math.max(1, Math.round(raw.valleyLineWidth * 2) / 2));
  }
  if (typeof raw.nodeSmoothWindow === "number" && Number.isFinite(raw.nodeSmoothWindow)) {
    out.nodeSmoothWindow = Math.min(21, Math.max(1, Math.round(raw.nodeSmoothWindow)));
  }
  if (typeof raw.nodeMinProminencePct === "number" && Number.isFinite(raw.nodeMinProminencePct)) {
    out.nodeMinProminencePct = Math.min(50, Math.max(1, raw.nodeMinProminencePct));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function nodeSettingsEqual(
  a: ProfileNodeSettings | undefined,
  b: ProfileNodeSettings | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys: (keyof ProfileNodeSettings)[] = [
    "showVwap",
    "showPeak",
    "showValley",
    "vwapColor",
    "peakColor",
    "valleyColor",
    "vwapLineWidth",
    "peakLineWidth",
    "valleyLineWidth",
    "nodeSmoothWindow",
    "nodeMinProminencePct",
  ];
  return keys.every((k) => a[k] === b[k]);
}

export function updateProfileNodeSettings(
  symbol: string,
  drawingId: string,
  patch: ProfileNodeSettings | null,
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  if (target.type !== "frvp" && target.type !== "avp") return false;

  let nextNodes: ProfileNodeSettings | undefined;
  if (patch === null) {
    nextNodes = undefined;
  } else {
    const merged: ProfileNodeSettings = { ...(target.nodeSettings ?? {}), ...patch };
    nextNodes = sanitizeNodeSettings(merged);
  }

  if (nodeSettingsEqual(nextNodes, target.nodeSettings)) return false;

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (nextNodes !== undefined) {
    nextDrawing.nodeSettings = nextNodes;
  } else {
    delete nextDrawing.nodeSettings;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function updateFrvpSettings(
  symbol: string,
  drawingId: string,
  patch: { profileMode?: ProfileMode; histogramSide?: ProfileSide },
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  if (!isFrvpDrawing(target)) return false;

  const nextMode =
    patch.profileMode !== undefined
      ? sanitizeProfileMode(patch.profileMode)
      : target.profileMode;
  const nextSide =
    patch.histogramSide !== undefined
      ? sanitizeProfileSide(patch.histogramSide)
      : target.histogramSide;

  if (nextMode === target.profileMode && nextSide === target.histogramSide) {
    return false;
  }

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (nextMode !== undefined) nextDrawing.profileMode = nextMode;
  if (nextSide !== undefined) nextDrawing.histogramSide = nextSide;

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function updateAvpSettings(
  symbol: string,
  drawingId: string,
  patch: { histogramSide?: ProfileSide; style?: AvpStyle | null },
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  if (!isAvpDrawing(target)) return false;

  const nextSide =
    patch.histogramSide !== undefined
      ? sanitizeProfileSide(patch.histogramSide)
      : target.histogramSide;

  let nextStyle: AvpStyle | undefined = target.style;
  if (patch.style === null) {
    nextStyle = undefined;
  } else if (patch.style !== undefined) {
    const merged: AvpStyle = { ...(target.style ?? {}) };
    const entries = Object.entries(patch.style) as [
      keyof AvpStyle,
      string | undefined,
    ][];
    for (const [key, rawColor] of entries) {
      if (rawColor === undefined || rawColor.trim() === "") {
        delete merged[key];
      } else {
        const clean = sanitizeHexColor(rawColor);
        if (clean !== undefined) {
          merged[key] = clean;
        }
      }
    }
    nextStyle = Object.keys(merged).length > 0 ? merged : undefined;
  }

  if (
    nextSide === target.histogramSide &&
    avpStylesEqual(nextStyle, target.style)
  ) {
    return false;
  }

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (nextSide !== undefined) nextDrawing.histogramSide = nextSide;
  if (nextStyle !== undefined) {
    nextDrawing.style = nextStyle;
  } else {
    delete nextDrawing.style;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}


export function updateDrawingColor(
  symbol: string,
  drawingId: string,
  color: string | null,
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  const nextColor = color === null || color.trim() === "" ? undefined : sanitizeHexColor(color);
  if (color !== null && color.trim() !== "" && nextColor === undefined) {
    return false;
  }
  if (target.color === nextColor) return false;

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (nextColor === undefined) {
    delete nextDrawing.color;
  } else {
    nextDrawing.color = nextColor;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}

export function updateDrawingExtend(
  symbol: string,
  drawingId: string,
  extend: boolean,
): boolean {
  const current = snapshot.bySymbol[symbol];
  if (!current) return false;
  const idx = current.findIndex((item) => item.id === drawingId);
  if (idx === -1) return false;

  const target = current[idx];
  const normalized = extend ? true : undefined;
  if (target.extend === normalized) return false;

  pushHistorySnapshot(undoBySymbol, symbol, current);
  clearRedoStack(symbol);

  const nextDrawing = { ...target };
  if (normalized) {
    nextDrawing.extend = true;
  } else {
    delete nextDrawing.extend;
  }

  const nextList = current.slice();
  nextList[idx] = nextDrawing;

  snapshot = {
    ...snapshot,
    bySymbol: withSymbolList(snapshot.bySymbol, symbol, nextList),
    undoDepthBySymbol: updateDepthMap(
      snapshot.undoDepthBySymbol,
      undoBySymbol,
      symbol,
    ),
    redoDepthBySymbol: updateDepthMap(
      snapshot.redoDepthBySymbol,
      redoBySymbol,
      symbol,
    ),
  };
  saveToStorage(snapshot);
  emit();
  return true;
}
