import { logger } from "@/lib/logger";

// Saves how far a scan got, even when it finds nothing. Without this, a user with no trades
// caches nothing and re-scans every block on every page load.

const PREFIX = "karmaScan";

const isAvailable = (): boolean => {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
};

const buildKey = (kind: string, chainId: number, contract: string, subject?: string): string => {
  const scope = subject ? `${contract.toLowerCase()}:${subject.toLowerCase()}` : contract.toLowerCase();
  return `${PREFIX}:${kind}:${chainId}:${scope}`;
};

export const readScanWatermark = (
  kind: string,
  chainId: number,
  contract: string,
  subject?: string
): bigint | null => {
  if (!isAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(buildKey(kind, chainId, contract, subject));
    if (!raw) return null;
    const parsed = BigInt(raw);
    return parsed >= BigInt(0) ? parsed : null;
  } catch {
    return null;
  }
};

// Never moves backwards, so a partial scan cannot erase a deeper completed one.
export const writeScanWatermark = (
  kind: string,
  chainId: number,
  contract: string,
  block: bigint,
  subject?: string
): void => {
  if (!isAvailable()) return;
  try {
    const key = buildKey(kind, chainId, contract, subject);
    const existing = readScanWatermark(kind, chainId, contract, subject);
    if (existing !== null && existing >= block) return;
    window.localStorage.setItem(key, block.toString());
  } catch (error) {
    logger.debug("writeScanWatermark: could not persist watermark", {
      kind,
      chainId,
      contract,
      message: (error as Error)?.message,
    });
  }
};

// Watermarks and rebalance timestamps are derived from cached/scanned chain state, so
// they become stale whenever the IndexedDB cache is wiped.
const DERIVED_CACHE_PREFIXES = [`${PREFIX}:`, "lastRebalance_", "lastRebalanceBlock_"];

const formatStorageError = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message || "unknown storage error";
  }
  return String(error || "unknown storage error");
};

// Removes derived scan watermarks and rebalance cache keys from localStorage while leaving
// unrelated user preferences intact. Throws on storage failures so cache resets cannot report success
// when stale watermarks remain.
export const clearScanWatermarks = (): void => {
  if (typeof window === "undefined") return;

  try {
    const storage = window.localStorage;
    if (!storage) {
      throw new Error("Local storage is unavailable");
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && DERIVED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keysToRemove.push(key);
      }
    }

    const remainingKeys: string[] = [];
    let firstError: unknown = null;

    for (const key of keysToRemove) {
      try {
        storage.removeItem(key);
        if (typeof storage.getItem === "function" && storage.getItem(key) != null) {
          remainingKeys.push(key);
        }
      } catch (error) {
        firstError ??= error;
        remainingKeys.push(key);
      }
    }

    if (firstError !== null) {
      throw firstError;
    }
    if (remainingKeys.length > 0) {
      throw new Error(`${remainingKeys.length} derived cache key(s) remained in localStorage`);
    }
  } catch (error) {
    const message = formatStorageError(error);
    logger.debug("clearScanWatermarks: could not clear derived cache keys", {
      message,
    });
    throw new Error(`Could not clear scan watermarks from local storage: ${message}`);
  }
};
