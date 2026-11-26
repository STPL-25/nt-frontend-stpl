import React from "react";
import { renderHook, waitFor, act, render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios from "axios";

vi.mock("axios");
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, disabled, variant, size, ...rest }: any) => <button onClick={onClick} disabled={disabled} {...rest}>{children}</button>,
}));

import { usePushAlerts } from "@/hooks/usePushAlerts";
import PushAlertsBanner from "@/components/PushAlertsBanner";
import { urlBase64ToUint8Array } from "@/lib/webPush";

const KEY = "B" + "A".repeat(86);
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

// ── a fake browser push stack ───────────────────────────────────────────────
let permission: NotificationPermission;
let requestPermission: ReturnType<typeof vi.fn>;
let sub: any;
let reg: any;
let swListeners: Record<string, (e: any) => void>;

function installBrowser({ supported = true } = {}) {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  swListeners = {};
  sub = {
    endpoint: ENDPOINT,
    options: { applicationServerKey: urlBase64ToUint8Array(KEY).buffer },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => true),
  };
  let current: any = null;
  reg = {
    pushManager: {
      getSubscription: vi.fn(async () => current),
      subscribe: vi.fn(async () => { current = sub; return sub; }),
    },
  };
  const origUnsub = sub.unsubscribe;
  sub.unsubscribe = vi.fn(async () => { current = null; return origUnsub(); });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn(async () => reg),
      ready: Promise.resolve(reg),
      getRegistration: vi.fn(async () => reg),
      addEventListener: (t: string, fn: any) => { swListeners[t] = fn; },
      removeEventListener: (t: string) => { delete swListeners[t]; },
    },
  });
  requestPermission = vi.fn(async () => { permission = "granted"; return permission; });
  (window as any).Notification = Object.assign(function () {}, { requestPermission });
  Object.defineProperty((window as any).Notification, "permission", { configurable: true, get: () => permission });
  if (supported) (window as any).PushManager = function () {};
  else delete (window as any).PushManager;
}

const serverSays = (enabled: boolean) => {
  vi.mocked(axios.get).mockResolvedValue({ data: { success: true, enabled, publicKey: enabled ? KEY : null } });
  vi.mocked(axios.post).mockResolvedValue({ data: { success: true, sent: 1 } });
};
const postsTo = (suffix: string) => vi.mocked(axios.post).mock.calls.filter((c) => String(c[0]).endsWith(suffix));

describe("usePushAlerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    permission = "default";
    installBrowser();
    serverSays(true);
  });
  afterEach(() => { window.history.replaceState(null, "", "/"); });

  it("shows nothing when the browser has no Web Push, and never calls the server", async () => {
    installBrowser({ supported: false });
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("hidden"));
    expect(axios.get).not.toHaveBeenCalled();
  });

  it("shows nothing when the server has no VAPID keys", async () => {
    serverSays(false);
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("hidden"));
  });

  it("is 'blocked' when the user denied notifications for the site", async () => {
    permission = "denied";
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("blocked"));
  });

  it("is 'off' until the user turns it on - it never asks for permission by itself", async () => {
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("off"));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(postsTo("/subscribe")).toHaveLength(0);
  });

  it("Turn on: asks permission, subscribes with the server's key, saves it, sends a test alert", async () => {
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(async () => { await result.current.enable(); });

    expect(requestPermission).toHaveBeenCalledTimes(1);
    const arg = reg.pushManager.subscribe.mock.calls[0][0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(Array.from(arg.applicationServerKey)).toEqual(Array.from(urlBase64ToUint8Array(KEY)));
    expect(postsTo("/subscribe")[0][1]).toEqual({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } });
    expect(postsTo("/test")).toHaveLength(1);
    expect(result.current.status).toBe("on");
    expect(toast.success).toHaveBeenCalled();
  });

  it("a dismissed or denied permission prompt saves nothing", async () => {
    requestPermission.mockImplementation(async () => "default");
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("off"));
    await act(async () => { await result.current.enable(); });
    expect(result.current.status).toBe("off");
    expect(postsTo("/subscribe")).toHaveLength(0);

    requestPermission.mockImplementation(async () => { permission = "denied"; return "denied"; });
    await act(async () => { await result.current.enable(); });
    expect(result.current.status).toBe("blocked");
  });

  it("a server error while turning on leaves it off and says why", async () => {
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("off"));
    vi.mocked(axios.post).mockRejectedValueOnce({ response: { data: { message: "nope" } } });
    await act(async () => { await result.current.enable(); });
    expect(result.current.status).toBe("off");
    expect(toast.error).toHaveBeenCalled();
  });

  it("when permission was already granted, signing in re-points this browser at the current user (no prompt)", async () => {
    permission = "granted";
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("on"));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(postsTo("/subscribe")).toHaveLength(1);
    expect(postsTo("/test")).toHaveLength(0); // a quiet re-bind, not another test alert
  });

  it("respects a previous 'Turn off': granted permission alone does not switch alerts back on", async () => {
    permission = "granted";
    localStorage.setItem("nt_push_opt_out", "1");
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("off"));
    expect(postsTo("/subscribe")).toHaveLength(0);
  });

  it("Turn off: tells the server, drops the browser subscription and remembers the choice", async () => {
    permission = "granted";
    const { result } = renderHook(() => usePushAlerts());
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(async () => { await result.current.disable(); });

    expect(postsTo("/unsubscribe")[0][1]).toEqual({ endpoint: ENDPOINT });
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(localStorage.getItem("nt_push_opt_out")).toBe("1");
    expect(result.current.status).toBe("off");
  });

  it("opens the drawer when the app is opened from an alert (?notifications=1)", async () => {
    window.history.replaceState(null, "", "/?notifications=1");
    const open = vi.fn();
    renderHook(() => usePushAlerts(open));
    expect(open).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("");
  });

  it("opens the drawer when an already-open tab is told so by the service worker", async () => {
    const open = vi.fn();
    renderHook(() => usePushAlerts(open));
    swListeners.message({ data: { type: "open-notifications" } });
    swListeners.message({ data: { type: "something-else" } });
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("PushAlertsBanner", () => {
  const noop = () => {};
  const view = (status: any, handlers: Partial<React.ComponentProps<typeof PushAlertsBanner>> = {}) =>
    render(<PushAlertsBanner status={status} onEnable={noop} onDisable={noop} onTest={noop} {...handlers} />);

  it("renders nothing while checking or when alerts are unavailable", () => {
    for (const s of ["checking", "hidden"]) {
      const { container, unmount } = view(s);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("off: offers Turn on", () => {
    const onEnable = vi.fn();
    view("off", { onEnable });
    fireEvent.click(screen.getByTestId("push-enable"));
    expect(onEnable).toHaveBeenCalled();
    expect(screen.getByText(/Get alerts on this device/)).toBeInTheDocument();
  });

  it("on: offers a test and Turn off", () => {
    const onDisable = vi.fn();
    const onTest = vi.fn();
    view("on", { onDisable, onTest });
    fireEvent.click(screen.getByTestId("push-test"));
    fireEvent.click(screen.getByTestId("push-disable"));
    expect(onTest).toHaveBeenCalled();
    expect(onDisable).toHaveBeenCalled();
  });

  it("working: the button is disabled", () => {
    view("working");
    expect(screen.getByTestId("push-enable")).toBeDisabled();
  });

  it("blocked: explains how to allow notifications and offers no button", () => {
    view("blocked");
    expect(screen.getByText(/blocked for this site/i)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
