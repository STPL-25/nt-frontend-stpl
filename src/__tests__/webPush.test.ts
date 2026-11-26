import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  consumeOpenNotificationsFlag,
  ensureSubscription,
  getOptOut,
  isPushSupported,
  setOptOut,
  urlBase64ToUint8Array,
} from "@/lib/webPush";

describe("urlBase64ToUint8Array", () => {
  it("decodes URL-safe base64 (with and without padding) to the raw bytes", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]); // '-' = '+', '_' = '/'
    expect(urlBase64ToUint8Array("B" + "A".repeat(86))).toHaveLength(65); // a VAPID public key is 65 bytes
  });
});

describe("isPushSupported", () => {
  it("is false when the browser has no Push API (e.g. jsdom)", () => {
    expect(isPushSupported()).toBe(false);
  });
});

describe("opt-out flag", () => {
  beforeEach(() => localStorage.clear());
  it("round-trips and never throws", () => {
    expect(getOptOut()).toBe(false);
    setOptOut(true);
    expect(getOptOut()).toBe(true);
    setOptOut(false);
    expect(getOptOut()).toBe(false);
  });
});

describe("ensureSubscription", () => {
  const KEY = "B" + "A".repeat(86);
  const keyBytes = urlBase64ToUint8Array(KEY);
  const mkReg = (existing: unknown) => {
    const fresh = { endpoint: "https://fcm.googleapis.com/fcm/send/new" };
    const reg = {
      pushManager: { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => fresh) },
    };
    return { reg: reg as unknown as ServiceWorkerRegistration, fresh, subscribe: reg.pushManager.subscribe };
  };

  it("subscribes with userVisibleOnly and the server's key when there is none", async () => {
    const { reg, fresh, subscribe } = mkReg(null);
    await expect(ensureSubscription(reg, KEY)).resolves.toBe(fresh);
    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
    expect(Array.from((subscribe.mock.calls[0] as any)[0].applicationServerKey)).toEqual(Array.from(keyBytes));
  });

  it("reuses an existing subscription made with the same key", async () => {
    const existing = { options: { applicationServerKey: keyBytes.buffer }, unsubscribe: vi.fn() };
    const { reg, subscribe } = mkReg(existing);
    await expect(ensureSubscription(reg, KEY)).resolves.toBe(existing);
    expect(subscribe).not.toHaveBeenCalled();
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it("replaces a subscription made with an older key (the browser refuses two keys at once)", async () => {
    const other = new Uint8Array(65).fill(7);
    const existing = { options: { applicationServerKey: other.buffer }, unsubscribe: vi.fn(async () => true) };
    const { reg, fresh, subscribe } = mkReg(existing);
    await expect(ensureSubscription(reg, KEY)).resolves.toBe(fresh);
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalled();
  });
});

describe("consumeOpenNotificationsFlag", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("is true once for ?notifications=1 and strips only that flag", () => {
    window.history.replaceState(null, "", "/?notifications=1&x=2#h");
    expect(consumeOpenNotificationsFlag()).toBe(true);
    expect(window.location.search).toBe("?x=2");
    expect(window.location.hash).toBe("#h");
    expect(consumeOpenNotificationsFlag()).toBe(false);
  });

  it("is false for any other URL", () => {
    window.history.replaceState(null, "", "/?notifications=0");
    expect(consumeOpenNotificationsFlag()).toBe(false);
  });
});
