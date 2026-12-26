import type { IndicatorCatalogItem } from "../types";
import { DEFAULT_WALL_HEATMAP_PARAMS, resolveWallHeatmapParams } from "./types";
import { WallHeatmapRenderer } from "./WallHeatmapRenderer";
import { WallHeatmapSettings } from "./WallHeatmapSettings";

export const wallHeatmapCatalogItem: IndicatorCatalogItem = {
  id: "wall_heatmap",
  name: "Wall Heatmap",
  category: "orderflow",
  description:
    "Rolling trail of large L2 DOM walls synced to the DOM wall threshold.",
  getDefaultParams: () => ({ ...DEFAULT_WALL_HEATMAP_PARAMS }),
  getSummary: (params) => {
    const p = resolveWallHeatmapParams(params);
    return p.minPersistSeconds > 0 ? `±${p.maxDistancePct}% · ${p.historyMinutes}m · >=${p.minPersistSeconds}s` : `±${p.maxDistancePct}% · ${p.historyMinutes}m`;
  },
  Renderer: WallHeatmapRenderer,
  SettingsForm: WallHeatmapSettings,
};
