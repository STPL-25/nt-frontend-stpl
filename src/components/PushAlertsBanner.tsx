import React from "react";
import { BellRing, BellOff, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PushStatus } from "@/hooks/usePushAlerts";

interface Props {
  status: PushStatus;
  onEnable: () => void;
  onDisable: () => void;
  onTest: () => void;
}

/**
 * The drawer's "get alerts on this device" strip. Shown only where alerts can work (secure context, a browser with Web
 * Push, and keys configured on the server); otherwise it renders nothing.
 */
const PushAlertsBanner: React.FC<Props> = ({ status, onEnable, onDisable, onTest }) => {
  if (status === "checking" || status === "hidden") return null;

  if (status === "blocked") {
    return (
      <div data-testid="push-banner" data-status="blocked" className="flex items-start gap-2.5 border-b bg-amber-50 px-4 py-2.5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p className="text-xs leading-relaxed">
          Alerts are blocked for this site in your browser. Allow notifications in the site settings (the icon left of the address), then reload.
        </p>
      </div>
    );
  }

  const on = status === "on";
  const working = status === "working";

  return (
    <div data-testid="push-banner" data-status={status} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-primary/[0.04] px-4 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden>
        {on ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-xs font-semibold text-foreground">{on ? "Alerts are on for this browser" : "Get alerts on this device"}</p>
        <p className="text-[11px] leading-snug text-muted-foreground">
          {on ? "You are told about new notifications even when the app is closed or you are logged out." : "Know about new notifications even when the app is closed or you are logged out."}
        </p>
      </div>
      {on ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={onTest} data-testid="push-test">Send test</Button>
          <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={onDisable} data-testid="push-disable">Turn off</Button>
        </div>
      ) : (
        <Button size="sm" className="h-7 shrink-0 px-3 text-[11px]" onClick={onEnable} disabled={working} data-testid="push-enable">
          {working ? "Working…" : "Turn on"}
        </Button>
      )}
    </div>
  );
};

export default PushAlertsBanner;
