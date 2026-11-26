import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errors";
import {
  consumeOpenNotificationsFlag,
  ensureSubscription,
  getOptOut,
  isPushSupported,
  registerServiceWorker,
  setOptOut,
} from "@/lib/webPush";
import { apiPushPublicKey, apiPushSubscribe, apiPushTest, apiPushUnsubscribe } from "@/Services/Api";

/**
 * checking - still finding out                       hidden  - this browser / server can't do alerts: show nothing
 * off      - supported, not switched on here          on      - this browser gets alerts
 * blocked  - the user denied notifications to the site working - turning on / off in progress
 */
export type PushStatus = "checking" | "hidden" | "off" | "on" | "blocked" | "working";

/**
 * Browser alerts for the signed-in user: an OS notification when something new arrives, even if the app is closed or the
 * user is logged out (see public/sw.js). Mounted with the bell, so every sign-in on a browser that already allowed alerts
 * quietly re-points that browser at the user who just signed in.
 *
 * `onOpenFromAlert` runs when the user clicks an alert (a fresh tab with ?notifications=1, or a message from the service
 * worker to an already-open tab) - the bell uses it to open its drawer.
 */
export function usePushAlerts(onOpenFromAlert?: () => void) {
  const [status, setStatus] = useState<PushStatus>("checking");
  const keyRef = useRef<string | null>(null);
  const openRef = useRef(onOpenFromAlert);
  useEffect(() => { openRef.current = onOpenFromAlert; }, [onOpenFromAlert]);

  const bind = useCallback(async (reg: ServiceWorkerRegistration) => {
    const sub = await ensureSubscription(reg, keyRef.current as string);
    await axios.post(apiPushSubscribe, sub.toJSON());
  }, []);

  // Alert clicked -> open the drawer. Not tied to push being supported: the flag can only be there if it was.
  useEffect(() => {
    if (consumeOpenNotificationsFlag()) openRef.current?.();
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => { if (e.data?.type === "open-notifications") openRef.current?.(); };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const set = (s: PushStatus) => { if (!cancelled) setStatus(s); };

    (async () => {
      if (!isPushSupported()) return set("hidden");
      try {
        const { data } = await axios.get(apiPushPublicKey);
        if (!data?.enabled || !data.publicKey) return set("hidden");
        keyRef.current = data.publicKey;

        if (Notification.permission === "denied") return set("blocked");
        if (Notification.permission === "granted" && !getOptOut()) {
          await bind(await registerServiceWorker());
          return set("on");
        }
        set("off");
      } catch {
        set("hidden"); // the bell must never break the header
      }
    })();

    return () => { cancelled = true; };
  }, [bind]);

  const enable = useCallback(async () => {
    if (!keyRef.current) return;
    setStatus("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }
      setOptOut(false);
      await bind(await registerServiceWorker());
      setStatus("on");
      const { data } = await axios.post(apiPushTest);
      if (data?.sent > 0) toast.success("Alerts are on for this browser");
      else toast.info("Alerts are on, but the test alert could not be delivered yet.");
    } catch (err) {
      setStatus("off");
      toast.error(getErrorMessage(err, "Could not turn alerts on"));
    }
  }, [bind]);

  const disable = useCallback(async () => {
    setStatus("working");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        // Tell the server first, while we still know the endpoint; a failure here must not keep alerts on.
        await axios.post(apiPushUnsubscribe, { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      setOptOut(true);
      setStatus("off");
      toast.info("Alerts are off for this browser");
    } catch (err) {
      setStatus("on");
      toast.error(getErrorMessage(err, "Could not turn alerts off"));
    }
  }, []);

  const sendTest = useCallback(async () => {
    try {
      const { data } = await axios.post(apiPushTest);
      if (!(data?.sent > 0)) toast.info("No alert could be delivered. Try turning alerts off and on again.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not send a test alert"));
    }
  }, []);

  return { status, enable, disable, sendTest };
}
