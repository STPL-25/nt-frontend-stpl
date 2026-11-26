/*
 * Non-Trade service worker - browser alerts (Web Push) ONLY. It caches nothing and never touches fetches, so it
 * cannot serve stale app code. It lets the notification-service alert this browser while the app is closed or
 * the user is logged out; clicking the alert opens the app (login first if needed) with the bell drawer open.
 *
 * Registered by src/lib/webPush.ts once the user turns alerts on. The payload comes from
 * notification-service/src/push/push.service.js (buildPushPayload): { title, body, tag, url, force? }.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    (async () => {
      // The user is looking at the app right now: the in-app toast / bell already told them. (`force` = the
      // "Alerts are on" test, which must always show.)
      if (!data.force) {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (windows.some((w) => w.visibilityState === "visible" && w.focused)) return;
      }

      await self.registration.showNotification(data.title || "Non-Trade", {
        body: data.body || "",
        icon: "/blupck.jpeg",
        tag: data.tag || undefined, // same notification twice -> one alert
        data: { url: data.url || "/" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  // Only ever open our own origin, whatever the payload says.
  let target = new URL("/", self.location.origin).href;
  try {
    const u = new URL(event.notification.data?.url || "/", self.location.origin);
    if (u.origin === self.location.origin) target = u.href;
  } catch {
    /* keep the default */
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        // The app is already open (possibly in the background): bring it forward and let it open the bell itself.
        await open.focus();
        open.postMessage({ type: "open-notifications" });
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
