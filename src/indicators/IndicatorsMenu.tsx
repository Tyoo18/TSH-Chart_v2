import { triggerRatchet } from "../core/tactile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChartPaneConfig } from "../core/types";
import { ALL_INDICATOR_CATALOG, getIndicatorDefinition } from "./registry";
import { resolveInstanceParams } from "./storage";
import type {
  IndicatorCategory,
  IndicatorId,
  IndicatorInstance,
  IndicatorParams,
  IndicatorPreset,
} from "./types";

interface IndicatorsMenuProps {
  visiblePanes: ChartPaneConfig[];
  activePaneId: string;
  byPane: Record<string, IndicatorInstance[]>;
  lastParamsBySymbol: Record<string, IndicatorParams>;
  presets: IndicatorPreset[];
  onAddIndicator: (paneId: string, indicatorId: IndicatorId) => void;
  onRemoveIndicator: (paneId: string, instanceId: string) => void;
  onToggleVisibility: (paneId: string, instanceId: string) => void;
  onOpenSettings: (paneId: string, instanceId: string) => void;
  onApplyPreset: (paneId: string, presetId: string) => void;
  onSavePreset: (name: string, paneId: string) => void;
  onDeletePreset: (presetId: string) => void;
  controlledOpen?: boolean;
  onControlledOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

const CATEGORY_TABS: { id: "all" | IndicatorCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "orderflow", label: "Orderflow" },
  { id: "volumes", label: "Volumes" },
];

export function IndicatorsMenu({
  visiblePanes,
  activePaneId,
  byPane,
  lastParamsBySymbol,
  presets,
  onAddIndicator,
  onRemoveIndicator,
  onToggleVisibility,
  onOpenSettings,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  controlledOpen,
  onControlledOpenChange,
  hideTrigger = false,
}: IndicatorsMenuProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(open) : next;
      if (onControlledOpenChange) onControlledOpenChange(resolved);
      if (controlledOpen === undefined) setInternalOpen(resolved);
    },
    [open, onControlledOpenChange, controlledOpen],
  );
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [category, setCategory] = useState<"all" | IndicatorCategory>("all");
  const [search, setSearch] = useState("");
  const [expandedPanes, setExpandedPanes] = useState<Record<string, boolean>>(
    {},
  );
  const [showSavePreset, setShowSavePreset] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [appliedPresetId, setAppliedPresetId] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);
  const appliedTimerRef = useRef<number | null>(null);

  const activePaneIndex = Math.max(
    0,
    visiblePanes.findIndex((p) => p.id === activePaneId),
  );
  const activePane = visiblePanes[activePaneIndex] ?? visiblePanes[0];
  const activeInstances = byPane[activePane.id] ?? [];

  const resetMenuState = () => {
    setShowAddPicker(false);
    setSearch("");
    setCategory("all");
    setShowSavePreset(false);
    setPresetName("");
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-mobile-indicators-trigger]")) return;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        resetMenuState();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showSavePreset) {
          setShowSavePreset(false);
          setPresetName("");
          return;
        }
        setOpen(false);
        resetMenuState();
      }
    };
    document.addEventListener("pointerdown", handleOutside, true);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside, true);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, showSavePreset, setOpen]);

  useEffect(() => {
    if (!open || !showAddPicker) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open, showAddPicker]);

  useEffect(() => {
    if (!showSavePreset) return;
    const timer = window.setTimeout(() => {
      presetInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [showSavePreset]);

  useEffect(() => {
    return () => {
      if (appliedTimerRef.current !== null) {
        window.clearTimeout(appliedTimerRef.current);
      }
    };
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_INDICATOR_CATALOG.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const handleToggleOpen = () => {
    setOpen((prev) => {
      if (prev) resetMenuState();
      return !prev;
    });
  };

  const handleCommitPreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed, activePane.id);
    setPresetName("");
    setShowSavePreset(false);
  };

  const handleClickPreset = (presetId: string) => {
    onApplyPreset(activePane.id, presetId);
    setAppliedPresetId(presetId);
    if (appliedTimerRef.current !== null) {
      window.clearTimeout(appliedTimerRef.current);
    }
    appliedTimerRef.current = window.setTimeout(() => {
      setAppliedPresetId(null);
    }, 1200);
  };

  const isPaneExpanded = (paneId: string): boolean => {
    if (paneId in expandedPanes) return expandedPanes[paneId];
    return paneId === activePane.id;
  };

  const togglePaneGroup = (paneId: string) => {
    setExpandedPanes((prev) => ({
      ...prev,
      [paneId]: !isPaneExpanded(paneId),
    }));
  };

  return (
    <div ref={dropdownRef} className="relative h-full">
      {!hideTrigger && (
      <button
        type="button"
        onClick={handleToggleOpen}
        title="Indicators"
        className={`flex h-full items-center gap-1.5 px-2 text-[11px] font-medium transition-colors cursor-pointer sm:px-2.5 ${
          open
            ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
            : "text-(--tsh-text-secondary) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
        }`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0"
        >
          <path d="M2 12L5.5 7.5L8.5 10L12.5 4.5" />
          <path d="M12.5 9V13M10.5 11H14.5" />
        </svg>
        <span
          className="hidden sm:inline"
          data-header-text
          data-tone={open ? "primary" : "secondary"}
          data-size="11"
          data-weight="500"
        >
          Indicators
        </span>
        {activeInstances.length > 0 && (
          <span
            data-header-badge
            className=" bg-(--tsh-elevated) px-1 py-0.5 font-mono text-[10px] leading-none text-(--tsh-text-primary)"
          >
            {activeInstances.length}
          </span>
        )}
      </button>
      )}

      {open && (
        <div
          onScroll={() => triggerRatchet()} onPointerOver={(e) => { if ((e.target as HTMLElement).closest("button")) triggerRatchet(); }} className={`fixed inset-x-2 top-[calc(2.5rem+env(safe-area-inset-top))] z-50 max-h-[80dvh] overflow-y-auto border border-(--tsh-border) bg-(--tsh-surface) p-3 text-(--tsh-text-primary) md:absolute md:inset-x-auto md:top-full md:left-0 md:mt-1 ${
            showAddPicker ? "md:w-96" : "md:w-76"
          }`}
        >
          {!showAddPicker ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold">Indicators</span>
                {visiblePanes.length > 1 && (
                  <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                    Active: Area {activePaneIndex + 1}
                  </span>
                )}
              </div>

              <div className=" border border-(--tsh-border) bg-(--tsh-canvas)/50 p-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-(--tsh-text-muted) uppercase">
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    >
                      <path d="M4 2.5h8v11l-4-2.8-4 2.8v-11z" />
                    </svg>
                    <span>Templates</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSavePreset((prev) => !prev)}
                    className="text-[10px] font-medium text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) cursor-pointer"
                  >
                    + Save Current
                  </button>
                </div>

                {showSavePreset && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      ref={presetInputRef}
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleCommitPreset();
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setShowSavePreset(false);
                          setPresetName("");
                        }
                      }}
                      placeholder="Preset name (e.g. Scalp 1m)"
                      className="min-w-0 flex-1 border border-(--tsh-border) bg-(--tsh-elevated) px-2 py-1 text-[11px] text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCommitPreset}
                      className=" bg-(--tsh-accent) px-2 py-1 text-[10px] font-semibold text-(--tsh-accent-fg) cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}

                {presets.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {presets.map((preset) => {
                      const isApplied = appliedPresetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className={`flex items-center border bg-(--tsh-elevated) text-[10px] transition-colors ${
                            isApplied
                              ? "border-(--tsh-border)"
                              : "border-(--tsh-border)"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleClickPreset(preset.id)}
                            className="flex items-center gap-1 px-1.5 py-0.5 text-(--tsh-text-primary) hover:bg-(--tsh-subtle) cursor-pointer"
                          >
                            {isApplied && (
                              <svg
                                width="10"
                                height="10"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                              >
                                <path d="M3 8.5L6.5 12L13 4.5" />
                              </svg>
                            )}
                            <span>{preset.name}</span>
                          </button>
                          {!preset.builtIn && (
                            <button
                              type="button"
                              onClick={() => onDeletePreset(preset.id)}
                              title="Delete template"
                              className="border-l border-(--tsh-border) px-1 py-0.5 text-(--tsh-text-muted) hover:bg-(--tsh-subtle) hover:text-(--tsh-text-primary) cursor-pointer"
                            >
                              x
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {visiblePanes.map((pane, idx) => {
                  const list = byPane[pane.id] ?? [];
                  const expanded = isPaneExpanded(pane.id);
                  const isActive = pane.id === activePane.id;

                  return (
                    <div key={pane.id} className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => togglePaneGroup(pane.id)}
                        className={`flex w-fit items-center gap-1.5 border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                          isActive
                            ? "border-(--tsh-border) bg-(--tsh-elevated) text-(--tsh-text-primary)"
                            : "border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-secondary)"
                        }`}
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          className={expanded ? "" : "rotate-180"}
                        >
                          <path d="M4 10L8 6L12 10" />
                        </svg>
                        <span>Chart Area {idx + 1}</span>
                        {visiblePanes.length > 1 && (
                          <span className="font-mono text-(--tsh-text-muted)">
                            {pane.symbol}
                          </span>
                        )}
                      </button>

                      {expanded && (
                        <div className="flex max-h-44 flex-col gap-1 overflow-y-auto pr-0.5">
                          {list.length === 0 ? (
                            <div className=" border border-dashed border-(--tsh-border) px-2.5 py-2 text-[10px] text-(--tsh-text-muted)">
                              No indicators on this chart.
                            </div>
                          ) : (
                            list.map((ind) => {
                              const def = getIndicatorDefinition(
                                ind.indicatorId,
                              );
                              const resolved = resolveInstanceParams(
                                ind,
                                pane.symbol,
                                lastParamsBySymbol,
                              );
                              const label = def
                                ? def.getSummary(resolved, pane.symbol)
                                : ind.name;

                              return (
                                <div
                                  key={ind.instanceId}
                                  className={`flex items-center justify-between bg-(--tsh-elevated) px-2 py-1.5 transition-colors hover:bg-(--tsh-subtle) ${
                                    ind.visible ? "" : "opacity-55"
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onRemoveIndicator(
                                          pane.id,
                                          ind.instanceId,
                                        )
                                      }
                                      title="Remove indicator"
                                      className="shrink-0 text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer"
                                    >
                                      <svg
                                        width="13"
                                        height="13"
                                        viewBox="0 0 16 16"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.4"
                                      >
                                        <path d="M2.5 4h11M6 4V2.5h4V4M4.5 4l.6 9.5h5.8L11.5 4" />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpen(false);
                                        resetMenuState();
                                        onOpenSettings(pane.id, ind.instanceId);
                                      }}
                                      className="truncate text-left text-[11px] font-medium text-(--tsh-text-primary) cursor-pointer"
                                    >
                                      {label}
                                    </button>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5 pl-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpen(false);
                                        resetMenuState();
                                        onOpenSettings(pane.id, ind.instanceId);
                                      }}
                                      title="Indicator settings"
                                      className="text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer"
                                    >
                                      <svg
                                        width="13"
                                        height="13"
                                        viewBox="0 0 16 16"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.4"
                                      >
                                        <circle cx="8" cy="8" r="2.2" />
                                        <path d="M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1" />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onToggleVisibility(
                                          pane.id,
                                          ind.instanceId,
                                        )
                                      }
                                      title={
                                        ind.visible
                                          ? "Hide indicator"
                                          : "Show indicator"
                                      }
                                      className="text-(--tsh-text-muted) hover:text-(--tsh-text-primary) cursor-pointer"
                                    >
                                      {ind.visible ? (
                                        <svg
                                          width="13"
                                          height="13"
                                          viewBox="0 0 16 16"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="1.4"
                                        >
                                          <path d="M1.5 8s2.5-4.2 6.5-4.2S14.5 8 14.5 8s-2.5 4.2-6.5 4.2S1.5 8 1.5 8z" />
                                          <circle cx="8" cy="8" r="1.8" />
                                        </svg>
                                      ) : (
                                        <svg
                                          width="13"
                                          height="13"
                                          viewBox="0 0 16 16"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="1.4"
                                        >
                                          <path d="M2 2l12 12M6.4 6.5a2 2 0 002.8 2.8M3.3 4.8C2.1 6 1.5 8 1.5 8s2.5 4.2 6.5 4.2c1.4 0 2.6-.5 3.6-1.2M6 4a7 7 0 012-.2c4 0 6.5 4.2 6.5 4.2a9 9 0 01-1.7 2.2" />
                                        </svg>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowAddPicker(true)}
                className="flex w-full items-center justify-center gap-1.5 bg-(--tsh-accent) py-1.5 text-[11px] font-semibold text-(--tsh-accent-fg) transition-opacity hover:opacity-90 cursor-pointer"
              >
                <span>Add indicator</span>
                <span>+</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-semibold">
                    Add indicator
                  </span>
                  {visiblePanes.length > 1 && (
                    <span className="font-mono text-[10px] text-(--tsh-text-muted)">
                      to Area {activePaneIndex + 1}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPicker(false);
                    setSearch("");
                    setCategory("all");
                  }}
                  title="Back"
                  className=" px-1.5 py-0.5 text-[11px] text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer"
                >
                  X
                </button>
              </div>

              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search indicator"
                className="w-full border border-(--tsh-border) bg-(--tsh-elevated) px-2.5 py-1.5 text-[11px] text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) focus:outline-none"
              />

              <div className="flex items-center gap-1">
                {CATEGORY_TABS.map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={` px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                          : "text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary)"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto overflow-x-hidden pr-1.5">
                {ALL_INDICATOR_CATALOG.length === 0 ? (
                  <div className=" border border-dashed border-(--tsh-border) px-3 py-4 text-center text-[11px] text-(--tsh-text-muted)">
                    No indicators registered yet.
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <div className=" border border-dashed border-(--tsh-border) px-3 py-4 text-center text-[11px] text-(--tsh-text-muted)">
                    No indicators match your search.
                  </div>
                ) : (
                  (["orderflow", "volumes"] as IndicatorCategory[]).map(
                    (cat) => {
                      const items = filteredCatalog.filter(
                        (item) => item.category === cat,
                      );
                      if (items.length === 0) return null;
                      const catLabel =
                        CATEGORY_TABS.find((t) => t.id === cat)?.label ?? cat;

                      return (
                        <div key={cat} className="flex flex-col gap-1">
                          {category === "all" && (
                            <div className="mt-1 px-0.5 font-mono text-[9px] font-semibold tracking-wider text-(--tsh-text-muted) uppercase first:mt-0">
                              {catLabel}
                            </div>
                          )}
                          {items.map((item) => {
                            const activeCount = activeInstances.filter(
                              (inst) => inst.indicatorId === item.id,
                            ).length;

                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() =>
                                  onAddIndicator(activePane.id, item.id)
                                }
                                className="flex flex-col items-start gap-0.5 border border-transparent bg-(--tsh-elevated) px-2.5 py-2 text-left transition-colors hover:bg-(--tsh-subtle) cursor-pointer"
                              >
                                <div className="flex w-full items-center justify-between gap-2">
                                  <span className="text-[11px] font-medium text-(--tsh-text-primary)">
                                    {item.name}
                                  </span>
                                  {activeCount > 0 && (
                                    <span className="font-mono text-[10px] text-(--tsh-highlight)">
                                      {activeCount} active
                                    </span>
                                  )}
                                </div>
                                <span className="w-full whitespace-normal break-words text-[10px] leading-snug text-(--tsh-text-muted)">
                                  {item.description}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    },
                  )
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
