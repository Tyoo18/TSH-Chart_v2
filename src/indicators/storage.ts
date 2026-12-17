import type { PairSymbol } from "../core/types";
import { getIndicatorDefinition } from "./registry";
import type {
  IndicatorId,
  IndicatorInstance,
  IndicatorParams,
  IndicatorPreset,
  IndicatorsState,
} from "./types";

const STORAGE_KEY = "tsh_chart_v2_indicators";

export const DEFAULT_INDICATORS_STATE: IndicatorsState = {
  byPane: {},
  lastParamsBySymbol: {},
  presets: [],
};

function createUid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function cloneIndicatorInstance(
  instance: IndicatorInstance,
): IndicatorInstance {
  return JSON.parse(JSON.stringify(instance)) as IndicatorInstance;
}

function cloneInstancesWithNewIds(
  instances: IndicatorInstance[],
): IndicatorInstance[] {
  return instances.map((item) => ({
    ...cloneIndicatorInstance(item),
    instanceId: createUid(item.indicatorId),
  }));
}

export function getSymbolScopeKey(
  indicatorId: IndicatorId,
  symbol: PairSymbol,
): string {
  return `${indicatorId}:${symbol.toUpperCase()}`;
}

export function resolveInstanceParams(
  instance: IndicatorInstance,
  symbol: PairSymbol,
  lastParamsBySymbol: Record<string, IndicatorParams>,
): IndicatorParams {
  const def = getIndicatorDefinition(instance.indicatorId);
  const sym = symbol.toUpperCase();
  const baseDefaults = def ? def.getDefaultParams(sym) : {};
  const scopedKeys = def?.symbolScopedKeys ?? [];

  const resolved: IndicatorParams = {
    ...baseDefaults,
    ...instance.params,
  };

  if (scopedKeys.length === 0) {
    return resolved;
  }

  const override = instance.symbolOverrides?.[sym];
  const lastSaved =
    lastParamsBySymbol[getSymbolScopeKey(instance.indicatorId, sym)];

  for (const key of scopedKeys) {
    if (override && key in override) {
      resolved[key] = override[key];
    } else if (lastSaved && key in lastSaved) {
      resolved[key] = lastSaved[key];
    } else if (key in baseDefaults) {
      resolved[key] = baseDefaults[key];
    }
  }

  return resolved;
}

function createDefaultInstance(
  indicatorId: IndicatorId,
  symbol: PairSymbol,
  lastParamsBySymbol: Record<string, IndicatorParams>,
): IndicatorInstance | null {
  const def = getIndicatorDefinition(indicatorId);
  if (!def) return null;

  const sym = symbol.toUpperCase();
  const defaults = def.getDefaultParams(sym);
  const scopedSet = new Set(def.symbolScopedKeys ?? []);
  const lastSaved = lastParamsBySymbol[getSymbolScopeKey(indicatorId, sym)];

  const params: IndicatorParams = {};
  const scoped: IndicatorParams = {};

  for (const [key, val] of Object.entries(defaults)) {
    if (scopedSet.has(key)) {
      scoped[key] = lastSaved && key in lastSaved ? lastSaved[key] : val;
    } else {
      params[key] = val;
    }
  }

  return {
    instanceId: createUid(indicatorId),
    indicatorId,
    name: def.name,
    visible: true,
    params,
    symbolOverrides:
      Object.keys(scoped).length > 0 ? { [sym]: scoped } : undefined,
  };
}

function splitParamsByScope(
  indicatorId: IndicatorId,
  nextParams: IndicatorParams,
): { shared: IndicatorParams; scoped: IndicatorParams } {
  const def = getIndicatorDefinition(indicatorId);
  const scopedSet = new Set(def?.symbolScopedKeys ?? []);
  const shared: IndicatorParams = {};
  const scoped: IndicatorParams = {};

  for (const [key, val] of Object.entries(nextParams)) {
    if (scopedSet.has(key)) {
      scoped[key] = val;
    } else {
      shared[key] = val;
    }
  }

  return { shared, scoped };
}

function isValidInstance(raw: unknown): raw is IndicatorInstance {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.instanceId === "string" &&
    typeof r.indicatorId === "string" &&
    typeof r.name === "string" &&
    typeof r.visible === "boolean" &&
    Boolean(r.params && typeof r.params === "object")
  );
}

export function loadIndicatorsState(): IndicatorsState {
  if (typeof window === "undefined") {
    return DEFAULT_INDICATORS_STATE;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_INDICATORS_STATE;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const byPane: Record<string, IndicatorInstance[]> = {};
    if (parsed.byPane && typeof parsed.byPane === "object") {
      for (const [paneId, list] of Object.entries(
        parsed.byPane as Record<string, unknown>,
      )) {
        if (Array.isArray(list)) {
          byPane[paneId] = list.filter(isValidInstance);
        }
      }
    }

    const lastParamsBySymbol: Record<string, IndicatorParams> = {};
    if (
      parsed.lastParamsBySymbol &&
      typeof parsed.lastParamsBySymbol === "object"
    ) {
      for (const [k, v] of Object.entries(
        parsed.lastParamsBySymbol as Record<string, unknown>,
      )) {
        if (v && typeof v === "object") {
          lastParamsBySymbol[k] = v as IndicatorParams;
        }
      }
    }

    const presets: IndicatorPreset[] = [];
    if (Array.isArray(parsed.presets)) {
      for (const item of parsed.presets) {
        if (!item || typeof item !== "object") continue;
        const p = item as Record<string, unknown>;
        if (
          typeof p.id === "string" &&
          typeof p.name === "string" &&
          Array.isArray(p.instances)
        ) {
          presets.push({
            id: p.id,
            name: p.name,
            builtIn: p.builtIn === true ? true : undefined,
            instances: p.instances.filter(isValidInstance),
          });
        }
      }
    }

    return { byPane, lastParamsBySymbol, presets };
  } catch {
    return DEFAULT_INDICATORS_STATE;
  }
}

export function saveIndicatorsState(state: IndicatorsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function addIndicatorInstance(
  state: IndicatorsState,
  paneId: string,
  indicatorId: IndicatorId,
  symbol: PairSymbol,
): IndicatorsState {
  const created = createDefaultInstance(
    indicatorId,
    symbol,
    state.lastParamsBySymbol,
  );
  if (!created) return state;

  const existing = state.byPane[paneId] ?? [];
  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: [...existing, created],
    },
  };
}

export function removeIndicatorInstance(
  state: IndicatorsState,
  paneId: string,
  instanceId: string,
): IndicatorsState {
  const existing = state.byPane[paneId];
  if (!existing) return state;

  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: existing.filter((item) => item.instanceId !== instanceId),
    },
  };
}

export function toggleIndicatorVisibility(
  state: IndicatorsState,
  paneId: string,
  instanceId: string,
): IndicatorsState {
  const existing = state.byPane[paneId];
  if (!existing) return state;

  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: existing.map((item) =>
        item.instanceId === instanceId
          ? { ...item, visible: !item.visible }
          : item,
      ),
    },
  };
}

export function updateIndicatorInstanceParams(
  state: IndicatorsState,
  paneId: string,
  instanceId: string,
  nextParams: IndicatorParams,
  symbol: PairSymbol,
): IndicatorsState {
  const existing = state.byPane[paneId];
  if (!existing) return state;
  const sym = symbol.toUpperCase();

  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: existing.map((item) => {
        if (item.instanceId !== instanceId) return item;
        const { shared, scoped } = splitParamsByScope(
          item.indicatorId,
          nextParams,
        );
        const nextOverrides =
          Object.keys(scoped).length > 0
            ? { ...(item.symbolOverrides ?? {}), [sym]: scoped }
            : item.symbolOverrides;
        return {
          ...item,
          params: shared,
          symbolOverrides: nextOverrides,
        };
      }),
    },
  };
}

export function replaceIndicatorInstance(
  state: IndicatorsState,
  paneId: string,
  nextInstance: IndicatorInstance,
): IndicatorsState {
  const existing = state.byPane[paneId];
  if (!existing) return state;

  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: existing.map((item) =>
        item.instanceId === nextInstance.instanceId
          ? cloneIndicatorInstance(nextInstance)
          : item,
      ),
    },
  };
}

export function resetIndicatorInstance(
  state: IndicatorsState,
  paneId: string,
  instanceId: string,
  symbol: PairSymbol,
): { state: IndicatorsState; nextInstance: IndicatorInstance | null } {
  const existing = state.byPane[paneId];
  if (!existing) return { state, nextInstance: null };

  const target = existing.find((item) => item.instanceId === instanceId);
  if (!target) return { state, nextInstance: null };

  const def = getIndicatorDefinition(target.indicatorId);
  if (!def) return { state, nextInstance: null };

  const sym = symbol.toUpperCase();
  const { shared, scoped } = splitParamsByScope(
    target.indicatorId,
    def.getDefaultParams(sym),
  );
  const nextInstance: IndicatorInstance = {
    ...target,
    params: shared,
    symbolOverrides:
      Object.keys(scoped).length > 0
        ? { ...(target.symbolOverrides ?? {}), [sym]: scoped }
        : target.symbolOverrides,
  };

  const nextLast =
    Object.keys(scoped).length > 0
      ? {
          ...state.lastParamsBySymbol,
          [getSymbolScopeKey(target.indicatorId, sym)]: scoped,
        }
      : state.lastParamsBySymbol;

  return {
    state: {
      ...state,
      byPane: {
        ...state.byPane,
        [paneId]: existing.map((item) =>
          item.instanceId === instanceId ? nextInstance : item,
        ),
      },
      lastParamsBySymbol: nextLast,
    },
    nextInstance: cloneIndicatorInstance(nextInstance),
  };
}

export function commitLastParams(
  state: IndicatorsState,
  paneId: string,
  instanceId: string,
  symbol: PairSymbol,
): IndicatorsState {
  const target = state.byPane[paneId]?.find(
    (item) => item.instanceId === instanceId,
  );
  if (!target) return state;

  const sym = symbol.toUpperCase();
  const scoped = target.symbolOverrides?.[sym];
  if (!scoped || Object.keys(scoped).length === 0) return state;

  return {
    ...state,
    lastParamsBySymbol: {
      ...state.lastParamsBySymbol,
      [getSymbolScopeKey(target.indicatorId, sym)]: { ...scoped },
    },
  };
}

export function applyPresetToPane(
  state: IndicatorsState,
  paneId: string,
  presetId: string,
): IndicatorsState {
  const preset = state.presets.find((item) => item.id === presetId);
  if (!preset) return state;

  return {
    ...state,
    byPane: {
      ...state.byPane,
      [paneId]: cloneInstancesWithNewIds(preset.instances),
    },
  };
}

export function savePresetFromPane(
  state: IndicatorsState,
  name: string,
  paneId: string,
): IndicatorsState {
  const trimmed = name.trim();
  if (!trimmed) return state;

  const cloned = (state.byPane[paneId] ?? []).map(cloneIndicatorInstance);
  const matchIdx = state.presets.findIndex(
    (item) =>
      !item.builtIn && item.name.toLowerCase() === trimmed.toLowerCase(),
  );

  if (matchIdx !== -1) {
    const nextPresets = [...state.presets];
    nextPresets[matchIdx] = {
      ...nextPresets[matchIdx],
      name: trimmed,
      instances: cloned,
    };
    return { ...state, presets: nextPresets };
  }

  return {
    ...state,
    presets: [
      ...state.presets,
      { id: createUid("preset"), name: trimmed, instances: cloned },
    ],
  };
}

export function deletePreset(
  state: IndicatorsState,
  presetId: string,
): IndicatorsState {
  const target = state.presets.find((item) => item.id === presetId);
  if (!target || target.builtIn) return state;

  return {
    ...state,
    presets: state.presets.filter((item) => item.id !== presetId),
  };
}
