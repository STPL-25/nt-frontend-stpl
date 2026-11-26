// public/sw.js runs outside the app (and while it is closed), so it gets its own tests: the file is evaluated against a fake
// ServiceWorkerGlobalScope and its push / notificationclick handlers are driven directly.
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");
const ORIGIN = "https://app.example.test";

type Win = { url: string; visibilityState: string; focused: boolean; focus: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> };
const win = (over: Partial<Win> = {}): Win => ({ url: `${ORIGIN}/`, visibilityState: "hidden", focused: false, focus: vi.fn(async () => {}), postMessage: vi.fn(), ...over });

let handlers: Record<string, (e?: any) => void>; // optional: sw.js's install handler takes no event
let windows: Win[];
let self_: any;

function load() {
  handlers = {};
  self_ = {
    location: { origin: ORIGIN },
    addEventListener: (t: string, fn: any) => { handlers[t] = fn; },
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async () => {}) },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => {}) },
  };
  new Function("self", source)(self_);
}

const pushEvent = (payload: unknown, asText = false) => {
  const waits: Promise<unknown>[] = [];
  const event = {
    data: { json: () => (asText ? JSON.parse("{not json") : payload), text: () => String(payload) },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  };
  handlers.push(event);
  return Promise.all(waits);
};

const clickEvent = (data: unknown) => {
  const waits: Promise<unknown>[] = [];
  const event = { notification: { close: vi.fn(), data }, waitUntil: (p: Promise<unknown>) => waits.push(p) };
  handlers.notificationclick(event);
  return { event, done: Promise.all(waits) };
};

describe("public/sw.js", () => {
  beforeEach(() => { windows = []; load(); });

  it("takes over immediately and caches nothing", () => {
    expect(Object.keys(handlers).sort()).toEqual(["activate", "install", "notificationclick", "push"]);
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""); // the header comment says "caches nothing"
    expect(code).not.toMatch(/\bcaches\b|addEventListener\("fetch"/);
    handlers.install();
    expect(self_.skipWaiting).toHaveBeenCalled();
  });

  it("shows an alert with the payload's title, body and tag when the app is not in front", async () => {
    await pushEvent({ title: "PO waiting", body: "Open Non-Trade", tag: "n1", url: "/?notifications=1" });
    expect(self_.registration.showNotification).toHaveBeenCalledWith("PO waiting", {
      body: "Open Non-Trade",
      icon: "/blupck.jpeg",
      tag: "n1",
      data: { url: "/?notifications=1" },
    });
  });

  it("stays quiet when the user is looking at the app (the in-app toast covers it)", async () => {
    windows = [win({ visibilityState: "visible", focused: true })];
    await pushEvent({ title: "PO waiting" });
    expect(self_.registration.showNotification).not.toHaveBeenCalled();
  });

  it("still shows when the app is open but in the background or on another monitor", async () => {
    windows = [win({ visibilityState: "visible", focused: false }), win({ visibilityState: "hidden", focused: false })];
    await pushEvent({ title: "PO waiting" });
    expect(self_.registration.showNotification).toHaveBeenCalledTimes(1);
  });

  it("a forced alert (the 'Alerts are on' test) shows even while the app is in front", async () => {
    windows = [win({ visibilityState: "visible", focused: true })];
    await pushEvent({ title: "Alerts are on", force: true });
    expect(self_.registration.showNotification).toHaveBeenCalledTimes(1);
  });

  it("survives a payload that is not JSON and one with no title", async () => {
    await pushEvent("plain words", true);
    expect(self_.registration.showNotification).toHaveBeenLastCalledWith("plain words", expect.any(Object));
    await pushEvent({});
    expect(self_.registration.showNotification).toHaveBeenLastCalledWith("Non-Trade", expect.objectContaining({ body: "" }));
  });

  it("click: closes the alert, brings an open app forward and tells it to open the bell", async () => {
    const open = win();
    windows = [open];
    const { event, done } = clickEvent({ url: "/?notifications=1" });
    await done;
    expect(event.notification.close).toHaveBeenCalled();
    expect(open.focus).toHaveBeenCalled();
    expect(open.postMessage).toHaveBeenCalledWith({ type: "open-notifications" });
    expect(self_.clients.openWindow).not.toHaveBeenCalled();
  });

  it("click: with no app open, opens the app with the flag that opens the bell after login", async () => {
    await clickEvent({ url: "/?notifications=1" }).done;
    expect(self_.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/?notifications=1`);
  });

  it("click: never opens another origin, whatever the payload says", async () => {
    await clickEvent({ url: "https://evil.example/phish" }).done;
    expect(self_.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);
    await clickEvent(undefined).done;
    expect(self_.clients.openWindow).toHaveBeenLastCalledWith(`${ORIGIN}/`);
  });
});
