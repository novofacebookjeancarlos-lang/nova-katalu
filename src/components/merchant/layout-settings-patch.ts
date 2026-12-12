import type { Theme } from "../../lib/catalog";
import type { LayoutId } from "../../features/storefront/config/defaults";
import type { LayoutSettings } from "../../features/storefront/config/layout-settings";

/** Merge a single editor change into the latest React theme state.
 * Building an entire settingsByLayout object from render-time props can erase
 * a second, closely-timed upload/edit before React commits the first update. */
export function withLayoutSettingsPatch(
  current: Theme,
  layout: LayoutId,
  patch: Partial<LayoutSettings>,
): Theme {
  return {
    ...current,
    settingsByLayout: {
      ...current.settingsByLayout,
      [layout]: {
        ...current.settingsByLayout?.[layout],
        ...patch,
      },
    },
  };
}

export type UpdateLayoutSettings = (layout: LayoutId, patch: Partial<LayoutSettings>) => void;
