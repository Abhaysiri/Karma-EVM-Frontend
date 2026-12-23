import { afterEach, describe, expect, it, vi } from "vitest";
import { CLEAR_CACHE_SUCCESS_MESSAGE, clearLocalCache } from "./clearLocalCache";
import { logger } from "./logger";
import { readScanWatermark, writeScanWatermark } from "./scanWatermark";

function createStorageMock(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe("clearLocalCache", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("reports success and reloads only after watermarks and IndexedDB are cleared", async () => {
    const storage = createStorageMock({
      "lastRebalance_0xabc": "2026-12-01T00:00:00.000Z",
      "karma-protocol-theme": "dark",
    });
    vi.stubGlobal("window", { localStorage: storage });
    writeScanWatermark("trades", 11155111, "0xTokenA", BigInt(12_000_000), "0xUser");

    const clearIndexedDB = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onReload = vi.fn();

    const cleared = await clearLocalCache({
      clearIndexedDB,
      onSuccess,
      onError,
      onReload,
    });

    expect(cleared).toBe(true);
    expect(clearIndexedDB).toHaveBeenCalledTimes(1);
    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBeNull();
    expect(storage.getItem("lastRebalance_0xabc")).toBeNull();
    expect(storage.getItem("karma-protocol-theme")).toBe("dark");
    expect(onSuccess).toHaveBeenCalledWith(CLEAR_CACHE_SUCCESS_MESSAGE);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("does not report success, reload, or wipe IndexedDB when scan watermark cleanup fails", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const storage = createStorageMock({
      "karma-protocol-theme": "dark",
    });
    vi.stubGlobal("window", { localStorage: storage });
    writeScanWatermark("trades", 11155111, "0xTokenA", BigInt(12_000_000), "0xUser");

    storage.removeItem = () => {
      throw new Error("Storage write blocked");
    };

    const clearIndexedDB = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onReload = vi.fn();

    const cleared = await clearLocalCache({
      clearIndexedDB,
      onSuccess,
      onError,
      onReload,
    });

    expect(cleared).toBe(false);
    expect(clearIndexedDB).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onReload).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("Settings: clear cache failed", expect.any(Error));
    expect(onError).toHaveBeenCalledWith(
      "Could not clear scan watermarks from local storage: Storage write blocked"
    );
    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBe(
      BigInt(12_000_000)
    );
  });

  it("does not report success or reload when IndexedDB clearing rejects", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const storage = createStorageMock();
    vi.stubGlobal("window", { localStorage: storage });
    writeScanWatermark("trades", 11155111, "0xTokenA", BigInt(12_000_000), "0xUser");

    const clearIndexedDB = vi.fn().mockRejectedValue(new Error("IndexedDB locked"));
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onReload = vi.fn();

    const cleared = await clearLocalCache({
      clearIndexedDB,
      onSuccess,
      onError,
      onReload,
    });

    expect(cleared).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onReload).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith("Settings: clear cache failed", expect.any(Error));
    expect(onError).toHaveBeenCalledWith("IndexedDB locked");
    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBeNull();
  });
});
