import { logger } from "@/lib/logger";
import { clearScanWatermarks } from "@/lib/scanWatermark";

export const CLEAR_CACHE_SUCCESS_MESSAGE =
  "Local cache cleared. Pool and portfolio data will be re-read from the chain.";

export interface ClearLocalCacheOptions {
  clearIndexedDB: () => Promise<void>;
  clearWatermarks?: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onReload: () => void;
}

// Clears browser scan watermarks and IndexedDB together, notifying success and reloading
// only when both stores are reset.
export const clearLocalCache = async ({
  clearIndexedDB,
  clearWatermarks = clearScanWatermarks,
  onSuccess,
  onError,
  onReload,
}: ClearLocalCacheOptions): Promise<boolean> => {
  try {
    // Clear watermarks before IndexedDB so a localStorage failure never leaves an
    // empty database paired with stale watermarks that would hide older trades.
    clearWatermarks();
    await clearIndexedDB();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error("Settings: clear cache failed", err);
    onError(err.message);
    return false;
  }

  onSuccess(CLEAR_CACHE_SUCCESS_MESSAGE);
  onReload();
  return true;
};
