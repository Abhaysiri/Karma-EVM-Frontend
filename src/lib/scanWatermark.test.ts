import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearScanWatermarks,
  readScanWatermark,
  writeScanWatermark,
} from "./scanWatermark";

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

describe("clearScanWatermarks", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("removes karmaScan watermarks and rebalance caches while keeping unrelated keys", () => {
    const storage = createStorageMock({
      "lastRebalance_0xabc": "2026-12-01T00:00:00.000Z",
      "lastRebalanceBlock_0xabc": "123456",
      "lastRebalance_0xdef": "2026-12-02T00:00:00.000Z",
      "karma-protocol-theme": "dark",
      "wallet-connection-persist": "true",
      "custom_karmaScan_note": "keep",
    });
    vi.stubGlobal("window", { localStorage: storage });

    writeScanWatermark("trades", 11155111, "0xTokenA", BigInt(12_000_000), "0xUser");
    writeScanWatermark("trades", 11155111, "0xTokenB", BigInt(12_000_500), "0xUser");
    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBe(
      BigInt(12_000_000)
    );

    clearScanWatermarks();

    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBeNull();
    expect(readScanWatermark("trades", 11155111, "0xTokenB", "0xUser")).toBeNull();
    expect(storage.getItem("lastRebalance_0xabc")).toBeNull();
    expect(storage.getItem("lastRebalanceBlock_0xabc")).toBeNull();
    expect(storage.getItem("lastRebalance_0xdef")).toBeNull();
    expect(storage.getItem("karma-protocol-theme")).toBe("dark");
    expect(storage.getItem("wallet-connection-persist")).toBe("true");
    expect(storage.getItem("custom_karmaScan_note")).toBe("keep");

    // Once cleared, a fresh scan can record an earlier block again.
    writeScanWatermark("trades", 11155111, "0xTokenA", BigInt(11_800_000), "0xUser");
    expect(readScanWatermark("trades", 11155111, "0xTokenA", "0xUser")).toBe(
      BigInt(11_800_000)
    );
  });

  it("is a no-op when window is unavailable or localStorage throws", () => {
    expect(() => clearScanWatermarks()).not.toThrow();

    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("Storage disabled");
      },
    });
    expect(() => clearScanWatermarks()).not.toThrow();
  });
});
