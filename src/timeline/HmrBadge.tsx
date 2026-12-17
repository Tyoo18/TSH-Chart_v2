import { useEffect, useState } from "react";
import {
  loadTimelineSettings,
  subscribeTimelineSettings,
} from "../core/storage";
import type { TimelineSettings } from "../core/types";
import { getHmrCountdownState, type HmrCountdownState } from "./hmr";
import {
  fetchNewsFeed,
  getNewsFeedState,
  subscribeNewsFeed,
  type NewsFeedState,
} from "./news";

export function HmrBadge() {
  const [settings, setSettings] =
    useState<TimelineSettings>(loadTimelineSettings);
  const [newsState, setNewsState] = useState<NewsFeedState>(() =>
    getNewsFeedState(loadTimelineSettings().newsEndpoint),
  );
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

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

  useEffect(() => {
    if (!settings.hmrEnabled || !settings.hmrTopbarEnabled) return;
    if (settings.hmrNewsEnabled) {
      void fetchNewsFeed(settings.newsEndpoint);
    }
    const tick = () => {
      setNowSec(Math.floor(Date.now() / 1000));
      if (settings.hmrNewsEnabled) {
        void fetchNewsFeed(settings.newsEndpoint);
      }
    };
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [
    settings.hmrEnabled,
    settings.hmrTopbarEnabled,
    settings.hmrNewsEnabled,
    settings.newsEndpoint,
  ]);

  if (!settings.hmrEnabled || !settings.hmrTopbarEnabled) {
    return null;
  }

  const state: HmrCountdownState = getHmrCountdownState(
    nowSec,
    newsState.events,
    settings,
  );

  if (state.mode === "inactive") {
    return null;
  }

  return (
    <div
      data-header-cell
      data-border="left"
      title={state.title}
      className="flex h-full items-center border-l border-(--tsh-border) px-2 font-mono text-[10px] font-semibold tracking-wider whitespace-nowrap text-(--tsh-highlight) select-none sm:px-3"
    >
      <span
        data-header-text
        data-mono="true"
        data-tone="accent"
        data-size="10"
        data-weight="600"
      >
        {state.label}
      </span>
    </div>
  );
}
