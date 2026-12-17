import { useEffect, useState } from "react";
import {
  DEFAULT_TIMELINE_SETTINGS,
  loadTimelineSettings,
  saveTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import {
  ALL_NEWS_CURRENCIES,
  type NewsCurrency,
  type NewsImpactFilter,
  type TimelineMaxTimeframe,
  type TimelineSettings,
} from "../core/types";
import {
  fetchNewsFeed,
  getNewsFeedState,
  subscribeNewsFeed,
  type NewsFeedState,
} from "../timeline/news";
import {
  formatLocalHhMm,
  SESSION_DEFINITIONS,
  getSessionLocalPreview,
} from "../timeline/sessions";
import { HmrSettingsSection } from "../timeline/HmrSettingsSection";

interface TimelineSettingsTabProps {
  checkboxStyle: React.CSSProperties;
}

export function TimelineSettingsTab({
  checkboxStyle,
}: TimelineSettingsTabProps) {
  const [settings, setSettings] =
    useState<TimelineSettings>(loadTimelineSettings);
  const [newsState, setNewsState] = useState<NewsFeedState>(() =>
    getNewsFeedState(loadTimelineSettings().newsEndpoint),
  );

  useEffect(() => {
    return subscribeTimelineSettings((next) => {
      setSettings(next);
      setNewsState(getNewsFeedState(next.newsEndpoint));
    });
  }, []);

  useEffect(() => {
    return subscribeNewsFeed((next) => {
      setNewsState(next);
    });
  }, []);

  const update = (patch: Partial<TimelineSettings>) => {
    const next: TimelineSettings = { ...settings, ...patch };
    saveTimelineSettings(next);
  };

  const toggleCurrency = (code: NewsCurrency) => {
    const exists = settings.newsCurrencies.includes(code);
    const nextCurrencies = exists
      ? settings.newsCurrencies.filter((c) => c !== code)
      : [...settings.newsCurrencies, code];
    update({ newsCurrencies: nextCurrencies });
  };

  const sessionToggleKey = (id: "asia" | "london" | "ny") =>
    id === "asia" ? "showAsia" : id === "london" ? "showLondon" : "showNy";

  const sessionsDisabled = !settings.stripEnabled || !settings.sessionsEnabled;
  const newsDisabled = !settings.stripEnabled || !settings.newsEnabled;

  let newsStatusText = "No data loaded yet";
  if (newsState.status === "loading") {
    newsStatusText = "Fetching feed...";
  } else if (newsState.status === "error") {
    newsStatusText = `Unavailable: ${newsState.error ?? "Feed error"}`;
  } else if (newsState.status === "ready" && newsState.lastFetchedAt !== null) {
    const updated = formatLocalHhMm(Math.floor(newsState.lastFetchedAt / 1000));
    newsStatusText = `${newsState.events.length} events cached · updated ${updated}`;
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Timeline Strip
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-(--tsh-text-primary)">
          <input
            type="checkbox"
            checked={settings.stripEnabled}
            onChange={(e) => update({ stripEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 cursor-pointer"
          />
          <span>Show bottom timeline strip</span>
        </label>

        <div className="flex items-center justify-between gap-3 pl-6">
          <span
            className={
              !settings.stripEnabled
                ? "text-(--tsh-text-muted)"
                : "text-(--tsh-text-secondary)"
            }
          >
            Show on timeframes
          </span>
          <select
            disabled={!settings.stripEnabled}
            value={settings.maxTimeframe}
            onChange={(e) =>
              update({
                maxTimeframe: e.target.value as TimelineMaxTimeframe,
              })
            }
            className="h-7 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 font-mono text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
          >
            <option value="1h">Intraday (&lt;= 1h)</option>
            <option value="4h">Intraday (&lt;= 4h)</option>
            <option value="1d">All (incl. 1d)</option>
          </select>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Sessions (DST-Aware)
        </div>

        <label
          className={`flex items-center gap-2.5 ${
            !settings.stripEnabled
              ? "cursor-not-allowed text-(--tsh-text-muted)"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={!settings.stripEnabled}
            checked={settings.sessionsEnabled}
            onChange={(e) => update({ sessionsEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Enable session segments</span>
        </label>

        <div className="space-y-2 pl-6">
          {SESSION_DEFINITIONS.map((def) => {
            const key = sessionToggleKey(def.id);
            const checked = settings[key];
            return (
              <label
                key={def.id}
                className={`flex items-start gap-2.5 ${
                  sessionsDisabled
                    ? "cursor-not-allowed opacity-45"
                    : "cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={sessionsDisabled}
                  checked={checked}
                  onChange={(e) => update({ [key]: e.target.checked })}
                  style={checkboxStyle}
                  className="mt-0.5 h-3.5 w-3.5 disabled:cursor-not-allowed"
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-(--tsh-text-primary)">
                    {def.label} ({def.fullName})
                  </div>
                  <div className="font-mono text-[10px] text-(--tsh-text-muted)">
                    {getSessionLocalPreview(def)}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Overlaps &amp; Chart Lines
        </div>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.highlightLondonNy}
            onChange={(e) => update({ highlightLondonNy: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Highlight LDN-NY overlap</span>
        </label>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.highlightAsiaLondon}
            onChange={(e) => update({ highlightAsiaLondon: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Highlight ASIA-LDN overlap</span>
        </label>

        <label
          className={`flex items-center gap-2.5 ${
            sessionsDisabled
              ? "cursor-not-allowed opacity-45"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={sessionsDisabled}
            checked={settings.showChartLines}
            onChange={(e) => update({ showChartLines: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Vertical break lines on chart</span>
        </label>
      </div>

      <div className="space-y-2.5 border-t border-(--tsh-border) pt-3.5">
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          Economic News
        </div>

        <label
          className={`flex items-center gap-2.5 ${
            !settings.stripEnabled
              ? "cursor-not-allowed text-(--tsh-text-muted)"
              : "cursor-pointer text-(--tsh-text-primary)"
          }`}
        >
          <input
            type="checkbox"
            disabled={!settings.stripEnabled}
            checked={settings.newsEnabled}
            onChange={(e) => update({ newsEnabled: e.target.checked })}
            style={checkboxStyle}
            className="h-3.5 w-3.5 disabled:cursor-not-allowed"
          />
          <span>Enable news markers on strip</span>
        </label>

        <div className="space-y-2.5 pl-6">
          <div className="flex items-center justify-between gap-3">
            <span
              className={
                newsDisabled
                  ? "text-(--tsh-text-muted)"
                  : "text-(--tsh-text-secondary)"
              }
            >
              Impact filter
            </span>
            <select
              disabled={newsDisabled}
              value={settings.newsImpactFilter}
              onChange={(e) =>
                update({
                  newsImpactFilter: e.target.value as NewsImpactFilter,
                })
              }
              className="h-7 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 font-mono text-[11px] text-(--tsh-text-primary) outline-none disabled:opacity-45"
            >
              <option value="high">High only</option>
              <option value="medium_high">Medium + High</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span
              className={
                newsDisabled
                  ? "text-(--tsh-text-muted)"
                  : "text-(--tsh-text-secondary)"
              }
            >
              Currencies
            </span>
            <div className="flex items-center gap-1">
              {ALL_NEWS_CURRENCIES.map((code) => {
                const active = settings.newsCurrencies.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={newsDisabled}
                    onClick={() => toggleCurrency(code)}
                    className={`h-6 cursor-pointer rounded-xs border px-2 font-mono text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      active
                        ? "border-(--tsh-accent) bg-(--tsh-subtle) text-(--tsh-accent)"
                        : "border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                disabled={newsDisabled}
                value={settings.newsEndpoint}
                onChange={(e) => update({ newsEndpoint: e.target.value })}
                placeholder="/api/news"
                spellCheck={false}
                className="h-7 min-w-0 flex-1 rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2 font-mono text-[11px] text-(--tsh-text-primary) placeholder:text-(--tsh-text-muted) outline-none disabled:opacity-45"
              />
              <button
                type="button"
                disabled={newsDisabled || newsState.status === "loading"}
                onClick={() =>
                  void fetchNewsFeed(settings.newsEndpoint, { force: true })
                }
                className="h-7 shrink-0 cursor-pointer rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 text-[11px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary) disabled:cursor-not-allowed disabled:opacity-45"
              >
                Refresh
              </button>
            </div>
            <div
              className={`font-mono text-[10px] ${
                newsState.status === "error"
                  ? "text-(--tsh-accent)"
                  : "text-(--tsh-text-muted)"
              }`}
            >
              {newsStatusText}
            </div>
          </div>
        </div>
      </div>

      <HmrSettingsSection
        settings={settings}
        checkboxStyle={checkboxStyle}
        onUpdate={update}
      />

      <div className="flex items-center justify-end border-t border-(--tsh-border) pt-3.5">
        <button
          type="button"
          onClick={() =>
            saveTimelineSettings({
              ...DEFAULT_TIMELINE_SETTINGS,
              newsCurrencies: [...DEFAULT_TIMELINE_SETTINGS.newsCurrencies],
            })
          }
          className="cursor-pointer rounded-xs border border-(--tsh-border) bg-(--tsh-surface) px-2.5 py-1 text-[11px] text-(--tsh-text-secondary) hover:text-(--tsh-text-primary)"
        >
          Reset timeline
        </button>
      </div>
    </div>
  );
}
