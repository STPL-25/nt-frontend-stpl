// Browser-side helpers for Web Push alerts (see public/sw.js and notification-service/src/push).
// Pure / thin wrappers so they can be unit-tested; the stateful flow lives in hooks/usePushAlerts.ts.

export const SERVICE_WORKER_URL = "/sw.js";
/** Set when the user switches alerts off, so a later sign-in does not silently switch them back on. */
export const PUSH_OPT_OUT_KEY = "nt_push_opt_out";
/** Query flag the alert's click adds to the app URL: open the bell drawer once the user is in. */
export const OPEN_NOTIFICATIONS_PARAM = "notifications";

/** Web Push needs a secure context (https or localhost), a service worker, the Push API and the Notification API. */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext === true &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** VAPID public keys travel as URL-safe base64; pushManager.subscribe wants the raw bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function sameBytes(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

export function getOptOut(): boolean {
  try {
    return localStorage.getItem(PUSH_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setOptOut(value: boolean): void {
  try {
    if (value) localStorage.setItem(PUSH_OPT_OUT_KEY, "1");
    else localStorage.removeItem(PUSH_OPT_OUT_KEY);
  } catch {
    /* private mode etc. - the choice just is not remembered */
  }
}

/** Registers (or reuses) the alerts service worker and waits until it is active. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  return navigator.serviceWorker.ready;
}

/**
 * This browser's push subscription for the given VAPID key: the existing one if it was made with that key, else a new
 * one (the browser refuses a second subscription with a different key, so the old one is dropped first).
 */
export async function ensureSubscription(reg: ServiceWorkerRegistration, publicKey: string): Promise<PushSubscription> {
  const key = urlBase64ToUint8Array(publicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing) {
    if (sameBytes(existing.options?.applicationServerKey, key)) return existing;
    await existing.unsubscribe();
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** True when the page was opened from an alert (?notifications=1); removes the flag so a refresh does not reopen the drawer. */
export function consumeOpenNotificationsFlag(): boolean {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get(OPEN_NOTIFICATIONS_PARAM) !== "1") return false;
    url.searchParams.delete(OPEN_NOTIFICATIONS_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    return true;
  } catch {
    return false;
  }
}
