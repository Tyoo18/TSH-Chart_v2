import type { IndicatorCatalogItem, IndicatorParams } from "../types";
import {
  getDefaultVolumeProfileParams,
  getVolumeProfileSummary,
  normalizeVolumeProfileParams,
} from "./types";
import { VolumeProfileRenderer } from "./VolumeProfileRenderer";
import { VolumeProfileSettings } from "./VolumeProfileSettings";

export const VOLUME_PROFILE_SYMBOL_SCOPED_KEYS = [
  "rowStepMode",
  "customRowStep",
] as const;

export const volumeProfileCatalogItem: IndicatorCatalogItem = {
  id: "volume_profile",
  name: "Volume Profile",
  category: "orderflow",
  description:
    "Auto Daily/Session mirrored Volume + Delta profiles from shared 1m orderflow buckets with optional >7d kline fallback.",
  symbolScopedKeys: [...VOLUME_PROFILE_SYMBOL_SCOPED_KEYS],
  getDefaultParams: () =>
    ({ ...getDefaultVolumeProfileParams() }) as unknown as IndicatorParams,
  getSummary: (params) =>
    getVolumeProfileSummary(normalizeVolumeProfileParams(params)),
  Renderer: VolumeProfileRenderer,
  SettingsForm: VolumeProfileSettings,
};
