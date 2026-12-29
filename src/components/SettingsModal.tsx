import { isVibrationSupported, loadTactileSettings, saveTactileSettings, subscribeTactileSettings, type TactileSettings } from "../core/tactile";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_SIGNAL_COLORS } from "../core/theme";
import { ColorPicker } from "./ColorPicker";
import { TimelineSettingsTab } from "./TimelineSettingsTab";
import { loadTimelineSettings, saveTimelineSettings } from "../core/storage";
import { OBSIDIAN_DARK_THEME, PAPER_LIGHT_THEME } from "../core/theme";
import type {
  ChartThemeSettings,
  LineStyleType,
  PriceLineLength,
  TimelineSettings,
} from "../core/types";

type SettingsTab = "symbol" | "scales" | "canvas" | "ui" | "timeline" | "tactile";

interface SettingsModalProps {
  open: boolean;
  theme: ChartThemeSettings;
  onUpdateTheme: (patch: Partial<ChartThemeSettings>) => void;
  onReplaceTheme: (nextTheme: ChartThemeSettings) => void;
  onResetDefault: () => void;
  onClose: () => void;
}

interface ThemePreset {
  id: "dark" | "light";
  name: string;
  subtitle: string;
  theme: ChartThemeSettings;
}

const PRESETS: ThemePreset[] = [
  {
    id: "dark",
    name: "Obsidian Dark",
    subtitle: "#09090B base / #F4F4F5 accent",
    theme: OBSIDIAN_DARK_THEME,
  },
  {
    id: "light",
    name: "Paper Light",
    subtitle: "#F5F5F3 base / #111113 accent",
    theme: PAPER_LIGHT_THEME,
  },
];

function TabIcon({ id }: { id: SettingsTab }) {
  if (id === "symbol") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        className="h-4 w-4 shrink-0"
      >
        <path d="M9 5v4" />
        <rect x="7" y="9" width="4" height="6" rx="0.5" />
        <path d="M9 15v4" />
        <path d="M17 3v2" />
        <rect x="15" y="5" width="4" height="8" rx="0.5" />
        <path d="M17 13v6" />
      </svg>
    );
  }
  if (id === "scales") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        className="h-4 w-4 shrink-0"
      >
        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
        <polyline points="16 7 22 7 22 13" />
      </svg>
    );
  }
  if (id === "canvas") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        className="h-4 w-4 shrink-0"
      >
        <rect x="3" y="3" width="18" height="18" rx="1" />
        <line x1="3" y1="9" x2="21" y2="9" />
        <line x1="9" y1="21" x2="9" y2="9" />
      </svg>
    );
  }
  if (id === "tactile") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        className="h-4 w-4 shrink-0"
      >
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      </svg>
    );
  }
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      className="h-4 w-4 shrink-0"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

export function SettingsModal({
  open,
  theme,
  onUpdateTheme,
  onReplaceTheme,
  onResetDefault,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("symbol");
  const [tactile, setTactile] = useState<TactileSettings>(() => loadTactileSettings());
  useEffect(() => subscribeTactileSettings(setTactile), []);
  const snapshotRef = useRef<ChartThemeSettings>(theme);
  const timelineSnapshotRef = useRef<TimelineSettings>(loadTimelineSettings());

  useEffect(() => {
    if (open) {
      snapshotRef.current = { ...theme };
      timelineSnapshotRef.current = loadTimelineSettings();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onReplaceTheme(snapshotRef.current);
        saveTimelineSettings(timelineSnapshotRef.current);
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, onReplaceTheme]);

  if (!open) return null;

  const handleCancel = () => {
    onReplaceTheme(snapshotRef.current);
    saveTimelineSettings(timelineSnapshotRef.current);
    onClose();
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: "symbol", label: "Symbol" },
    { id: "scales", label: "Scales and lines" },
    { id: "canvas", label: "Canvas" },
    { id: "ui", label: "UI Theme" },
    { id: "timeline", label: "Timeline" },
    { id: "tactile", label: "Tactile" },
  ];

  const checkboxStyle: React.CSSProperties = {
    accentColor: theme.uiAccent,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-155 flex-col overflow-hidden border border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-primary) sm:h-125">
        <div className="flex items-center justify-between border-b border-(--tsh-border) px-5 py-3.5">
          <h2 className="text-sm font-semibold tracking-tight text-(--tsh-text-primary)">
            Settings
          </h2>
          <button
            type="button"
            onClick={handleCancel}
            className="cursor-pointer p-1 text-(--tsh-text-secondary) transition-colors hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav className="flex shrink-0 gap-1 overflow-x-auto no-scrollbar border-b border-(--tsh-border) p-2 sm:block sm:w-48 sm:space-y-1 sm:overflow-x-visible sm:border-r sm:border-b-0 sm:p-2.5">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 whitespace-nowrap cursor-pointer items-center gap-2 border px-3 py-2 text-left text-xs font-medium transition-colors sm:w-full sm:gap-2.5 ${
                    active
                      ? "border-(--tsh-border) bg-(--tsh-elevated) text-(--tsh-text-primary)"
                      : "border-transparent bg-transparent text-(--tsh-text-secondary) hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
                  }`}
                >
                  {tab.id === "timeline" ? (
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      className="shrink-0"
                    >
                      <rect x="1.5" y="3" width="13" height="10" rx="1" />
                      <line x1="5.5" y1="3" x2="5.5" y2="13" />
                      <line x1="10.5" y1="3" x2="10.5" y2="13" />
                    </svg>
                  ) : (
                    <TabIcon id={tab.id} />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-1 space-y-4 overflow-y-auto bg-(--tsh-elevated) p-5 text-xs">
            {activeTab === "symbol" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                  Candles
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-(--tsh-text-primary)">Body</span>
                  <div className="flex items-center gap-2">
                    <ColorPicker
                      value={theme.upColor}
                      onChange={(upColor) => onUpdateTheme({ upColor })}
                    />
                    <ColorPicker
                      value={theme.downColor}
                      onChange={(downColor) => onUpdateTheme({ downColor })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showBorders}
                      onChange={(e) =>
                        onUpdateTheme({ showBorders: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Borders</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <ColorPicker
                      disabled={!theme.showBorders}
                      value={theme.borderUpColor}
                      onChange={(borderUpColor) =>
                        onUpdateTheme({ borderUpColor })
                      }
                    />
                    <ColorPicker
                      disabled={!theme.showBorders}
                      value={theme.borderDownColor}
                      onChange={(borderDownColor) =>
                        onUpdateTheme({ borderDownColor })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showWicks}
                      onChange={(e) =>
                        onUpdateTheme({ showWicks: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Wick</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <ColorPicker
                      disabled={!theme.showWicks}
                      value={theme.wickUpColor}
                      onChange={(wickUpColor) => onUpdateTheme({ wickUpColor })}
                    />
                    <ColorPicker
                      disabled={!theme.showWicks}
                      value={theme.wickDownColor}
                      onChange={(wickDownColor) =>
                        onUpdateTheme({ wickDownColor })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === "scales" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                  Price Labels & Lines
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.noOverlappingLabels}
                      onChange={(e) =>
                        onUpdateTheme({ noOverlappingLabels: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>No overlapping labels</span>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showCountdown}
                      onChange={(e) =>
                        onUpdateTheme({ showCountdown: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Countdown to bar close</span>
                  </label>
                </div>

                <div className="space-y-2.5 border-t border-(--tsh-border) pt-3">
                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                      <input
                        type="checkbox"
                        checked={theme.showLastPriceLine}
                        onChange={(e) =>
                          onUpdateTheme({ showLastPriceLine: e.target.checked })
                        }
                        className="h-4 w-4"
                        style={checkboxStyle}
                      />
                      <span>Last price line</span>
                    </label>
                    <ColorPicker
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineColor}
                      onChange={(priceLineColor) =>
                        onUpdateTheme({ priceLineColor })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between pl-6">
                    <span className="text-(--tsh-text-secondary)">
                      Line span
                    </span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineLength}
                      onChange={(e) =>
                        onUpdateTheme({
                          priceLineLength: e.target.value as PriceLineLength,
                        })
                      }
                      className=" border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1 text-xs text-(--tsh-text-primary) outline-none disabled:opacity-40"
                    >
                      <option value="full">Full width (across chart)</option>
                      <option value="current">Current candle to right</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between pl-6">
                    <span className="text-(--tsh-text-secondary)">
                      Line style
                    </span>
                    <select
                      disabled={!theme.showLastPriceLine}
                      value={theme.priceLineStyle}
                      onChange={(e) =>
                        onUpdateTheme({
                          priceLineStyle: e.target.value as LineStyleType,
                        })
                      }
                      className=" border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1 text-xs text-(--tsh-text-primary) outline-none disabled:opacity-40"
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                      <option value="dotted">Dotted</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-(--tsh-border) pt-3">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showBidAskLines}
                      onChange={(e) =>
                        onUpdateTheme({ showBidAskLines: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Bid and ask (lines & labels)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <ColorPicker
                      disabled={!theme.showBidAskLines}
                      value={theme.bidLineColor}
                      onChange={(bidLineColor) =>
                        onUpdateTheme({ bidLineColor })
                      }
                    />
                    <ColorPicker
                      disabled={!theme.showBidAskLines}
                      value={theme.askLineColor}
                      onChange={(askLineColor) =>
                        onUpdateTheme({ askLineColor })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === "canvas" && (
              <div className="space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                  Chart Basic Styles
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-(--tsh-text-primary)">Background</span>
                  <ColorPicker
                    value={theme.background}
                    onChange={(background) => onUpdateTheme({ background })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showVertGrid}
                      onChange={(e) =>
                        onUpdateTheme({ showVertGrid: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Vertical grid lines</span>
                  </label>
                  <ColorPicker
                    disabled={!theme.showVertGrid}
                    value={theme.gridColor}
                    onChange={(gridColor) => onUpdateTheme({ gridColor })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
                    <input
                      type="checkbox"
                      checked={theme.showHorzGrid}
                      onChange={(e) =>
                        onUpdateTheme({ showHorzGrid: e.target.checked })
                      }
                      className="h-4 w-4"
                      style={checkboxStyle}
                    />
                    <span>Horizontal grid lines</span>
                  </label>
                  <ColorPicker
                    disabled={!theme.showHorzGrid}
                    value={theme.gridColor}
                    onChange={(gridColor) => onUpdateTheme({ gridColor })}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-(--tsh-text-primary)">Crosshair</span>
                  <ColorPicker
                    value={theme.crosshairColor}
                    onChange={(crosshairColor) =>
                      onUpdateTheme({ crosshairColor })
                    }
                  />
                </div>
              </div>
            )}

            {activeTab === "ui" && (
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                    Color System
                  </div>
                  <div className="grid grid-cols-2 border border-(--tsh-border)">
                    {PRESETS.map((p, idx) => {
                      const isSelected = theme.uiMode === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onReplaceTheme(p.theme)}
                          className={`flex cursor-pointer flex-col items-start gap-2 p-2.5 text-left transition-colors ${
                            idx > 0 ? "border-l border-(--tsh-border)" : ""
                          } ${
                            isSelected
                              ? "bg-(--tsh-elevated)"
                              : "bg-(--tsh-surface) hover:bg-(--tsh-subtle)"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-3.5 border"
                                style={{
                                  backgroundColor: p.theme.background,
                                  borderColor: p.theme.uiBorderStrong,
                                }}
                              />
                              <span
                                className="h-3.5 w-2 border"
                                style={{
                                  backgroundColor: p.theme.upColor,
                                  borderColor: p.theme.borderUpColor,
                                }}
                              />
                              <span
                                className="h-3.5 w-2"
                                style={{ backgroundColor: p.theme.downColor }}
                              />
                            </div>
                            {isSelected && (
                              <span className="font-mono text-[10px] uppercase text-(--tsh-text-primary)">
                                Active
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-medium text-(--tsh-text-primary)">
                              {p.name}
                            </div>
                            <div className="font-mono text-[10px] text-(--tsh-text-muted)">
                              {p.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 border-t border-(--tsh-border) pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                    Surface & Accent Tokens
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Bars & Sidebar Surface
                    </span>
                    <ColorPicker
                      value={theme.uiSurface}
                      onChange={(uiSurface) => onUpdateTheme({ uiSurface })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Cards & Modal Surface
                    </span>
                    <ColorPicker
                      value={theme.uiElevated}
                      onChange={(uiElevated) => onUpdateTheme({ uiElevated })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Hairline Borders
                    </span>
                    <ColorPicker
                      value={theme.uiBorder}
                      onChange={(uiBorder) => onUpdateTheme({ uiBorder })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Primary Accent
                    </span>
                    <ColorPicker
                      value={theme.uiAccent}
                      onChange={(uiAccent) => onUpdateTheme({ uiAccent })}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-(--tsh-border) space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-(--tsh-text-secondary)">
                      Signal Colors
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const defs = DEFAULT_SIGNAL_COLORS[theme.uiMode];
                        onUpdateTheme({
                          buyColor: defs.buy,
                          sellColor: defs.sell,
                          highlightColor: defs.highlight,
                        });
                      }}
                      className=" border border-(--tsh-border) px-2 py-0.5 text-[10px] font-mono text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) cursor-pointer transition-colors"
                    >
                      Reset ke default
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Buy / Bid
                    </span>
                    <ColorPicker
                      value={theme.buyColor}
                      onChange={(buyColor) => onUpdateTheme({ buyColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Sell / Ask
                    </span>
                    <ColorPicker
                      value={theme.sellColor}
                      onChange={(sellColor) => onUpdateTheme({ sellColor })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-(--tsh-text-primary)">
                      Highlight
                    </span>
                    <ColorPicker
                      value={theme.highlightColor}
                      onChange={(highlightColor) =>
                        onUpdateTheme({ highlightColor })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === "timeline" && (
              <TimelineSettingsTab checkboxStyle={checkboxStyle} />
            )}

            {activeTab === "tactile" && (
              <div className="space-y-4">
                <div className="border-b border-(--tsh-border) pb-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-(--tsh-text-muted)">
                    UI Feedback
                  </div>
                  <p className="mt-1 text-xs text-(--tsh-text-secondary)">
                    Short click and drag-release feedback. Separate from price alert sound.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 border border-(--tsh-border) bg-(--tsh-canvas) px-3 py-2.5">
                  <div>
                    <div className="text-xs font-medium text-(--tsh-text-primary)">
                      Sound
                    </div>
                    <div className="text-[11px] text-(--tsh-text-muted)">
                      Short mechanical click on buttons and drag release (silent on pan/zoom).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={tactile.soundEnabled}
                    onChange={(e) =>
                      saveTactileSettings({ soundEnabled: e.target.checked })
                    }
                    style={checkboxStyle}
                    className="h-4 w-4 cursor-pointer"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 border border-(--tsh-border) bg-(--tsh-canvas) px-3 py-2.5">
                  <div>
                    <div className="text-xs font-medium text-(--tsh-text-primary)">
                      Vibration
                    </div>
                    <div className="text-[11px] text-(--tsh-text-muted)">
                      {isVibrationSupported()
                        ? "Short haptic pulse on supported devices."
                        : "Vibration API is not supported on this browser/device."}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={tactile.vibrationEnabled}
                    disabled={!isVibrationSupported()}
                    onChange={(e) =>
                      saveTactileSettings({ vibrationEnabled: e.target.checked })
                    }
                    style={checkboxStyle}
                    className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-(--tsh-border) bg-(--tsh-surface) px-5 py-3">
          <button
            type="button"
            onClick={onResetDefault}
            className="flex cursor-pointer items-center gap-1.5 border border-(--tsh-border) bg-(--tsh-elevated) px-3 py-1.5 text-xs text-(--tsh-text-secondary) transition-colors hover:bg-zinc-500/10 hover:text-(--tsh-text-primary)"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>Reset Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="cursor-pointer border border-(--tsh-border) bg-(--tsh-elevated) px-4 py-1.5 text-xs font-medium text-(--tsh-text-primary) transition-colors hover:bg-zinc-500/10"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer bg-(--tsh-accent) px-5 py-1.5 text-xs font-semibold text-(--tsh-accent-fg) transition-opacity hover:opacity-90"
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
