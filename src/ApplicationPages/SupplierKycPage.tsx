// /supplier_onboarding#t=<token> — a new supplier registers (KYC) through the private link a buyer sent. No login: the link's encrypted token
// is the only credential, and it also says WHICH COMPANIES the supplier is registering for. The server (backend-stpl src/SupplierOnboarding,
// sql/164) opens the token, refuses a link that is spent / cancelled / expired, saves the KYC for exactly the link's companies and spends
// the link. Without a usable link this page shows nothing but an explanation — the old open URL no longer lets anyone register "for all".
// Reuses the same form as the staff-Dashboard-embedded SupplierKYCEntry, pointed at the public (non-verifyJWT) endpoints.
// See App.tsx for the route registration and backend-stpl/src/Kyc/routes/PublicKyc.routes.js for what those public endpoints expose.
import { useEffect, useState } from "react";
import axios from "axios";
import { BadgeCheck, Building2, CheckCircle2, FileCheck2, FileWarning, Loader2, ShieldCheck } from "lucide-react";
import spaceLogo from "@/assets/space.png";
import SupplierKYCEntry from "@/Application/Kyc-Screen/SupplierKYCEntry";
import { apiPublicKycMasterOptions, apiPublicKycCreate, apiPublicKycGetGSTNDetails, apiPublicOnboardingOpen } from "@/Services/Api";
import { getErrorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/formatDate";
import { joinCompanies, onboardingTokenFromLocation, type OnboardingInvitation } from "@/Application/SupplierOnboarding/supplierOnboardingModel";

const HIGHLIGHTS = [
  { icon: BadgeCheck, label: "GST, PAN & bank verified instantly" },
  { icon: FileCheck2, label: "Documents auto-attached where possible" },
  { icon: ShieldCheck, label: "Reviewed by our team" },
];

type View =
  | { kind: "loading" }
  | { kind: "gone"; message: string }
  | { kind: "form"; invitation: OnboardingInvitation }
  | { kind: "done"; companies: string };

/** The address bar keeps the token; this page must not be indexed or remembered by anything that crawls. */
function useNoIndex() {
  useEffect(() => {
    const metas = [["robots", "noindex, nofollow"], ["referrer", "no-referrer"]].map(([name, content]) => {
      const m = document.createElement("meta");
      m.name = name;
      m.content = content;
      document.head.appendChild(m);
      return m;
    });
    return () => metas.forEach((m) => m.remove());
  }, []);
}

function Hero({ children }: { children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-500">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-cyan-300/20 blur-3xl" />
      <div className="relative mx-auto max-w-5xl px-4 pb-24 pt-8 sm:pb-28 sm:pt-12 lg:px-8">
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:gap-6 sm:text-left">
          <div className="shrink-0 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-black/5">
            <img src={spaceLogo} alt="Space Textiles (P) Ltd" className="h-16 w-16 object-contain sm:h-20 sm:w-20" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-100">Space Textiles (P) Ltd</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">Supplier Onboarding</h1>
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}

function Shell({ children, banner }: { children: React.ReactNode; banner?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-background">
      <Hero>{banner}</Hero>
      {children}
      <footer className="pb-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Space Textiles (P) Ltd · Your details are used only for supplier verification.
      </footer>
    </div>
  );
}

/** A centred card over the hero edge — same placement as the form so the page does not jump. */
function Message({ icon: Icon, tone, title, children }: { icon: React.ElementType; tone: "ok" | "bad" | "wait"; title: string; children: React.ReactNode }) {
  const color = tone === "ok" ? "text-emerald-600" : tone === "bad" ? "text-amber-600" : "text-sky-600";
  return (
    <main className="relative z-10 mx-auto -mt-14 max-w-3xl px-4 pb-10 sm:-mt-16 lg:px-8">
      <div className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-10" role={tone === "bad" ? "alert" : "status"}>
        <Icon className={`mx-auto h-10 w-10 ${color} ${tone === "wait" ? "animate-spin" : ""}`} />
        <h2 className="mt-3 text-lg font-semibold">{title}</h2>
        <div className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">{children}</div>
      </div>
    </main>
  );
}

export default function SupplierKycPage() {
  useNoIndex();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [token] = useState(() => onboardingTokenFromLocation(window.location.hash, window.location.search));

  useEffect(() => {
    if (!token) {
      setView({
        kind: "gone",
        message: "This page needs the private link we sent you. Open that e-mail and use the “Start registration” button.",
      });
      return;
    }
    let live = true;
    axios
      .post(apiPublicOnboardingOpen, { token })
      .then((res) => live && setView({ kind: "form", invitation: res.data.data as OnboardingInvitation }))
      .catch((err) => live && setView({ kind: "gone", message: getErrorMessage(err, "We could not open your invitation. Please try again in a few minutes.") }));
    return () => { live = false; };
  }, [token]);

  if (view.kind === "loading") {
    return (
      <Shell>
        <Message icon={Loader2} tone="wait" title="Opening your invitation…">
          <p>One moment.</p>
        </Message>
      </Shell>
    );
  }

  if (view.kind === "gone") {
    return (
      <Shell>
        <Message icon={FileWarning} tone="bad" title="This link cannot be used">
          <p>{view.message}</p>
          <p className="mt-3">If you still want to register as a supplier, please contact our purchase team and ask for a new link.</p>
        </Message>
      </Shell>
    );
  }

  if (view.kind === "done") {
    return (
      <Shell>
        <Message icon={CheckCircle2} tone="ok" title="Thank you — your KYC was submitted">
          <p>
            Your supplier registration{view.companies ? <> for <strong>{view.companies}</strong></> : null} has been received. Our team will review it and contact you.
          </p>
          <p className="mt-3">This link has now been used. You can close this page.</p>
        </Message>
      </Shell>
    );
  }

  const { invitation } = view;
  const companies = joinCompanies(invitation.companies);
  const banner = (
    <div className="mt-6 flex items-start gap-3 rounded-2xl bg-white/15 p-4 text-white ring-1 ring-white/25 backdrop-blur-sm" role="status" data-testid="invitation-banner">
      <Building2 className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">
          You are registering{invitation.supplier_name ? ` ${invitation.supplier_name}` : ""} as a supplier of {companies || "our company"}
        </p>
        <p className="mt-0.5 text-sky-50/90">
          Invitation sent to {invitation.recipient_hint}
          {formatDate(invitation.expires_at) ? ` · valid until ${formatDate(invitation.expires_at)}` : ""}. Your details are shared only with the companies named here.
        </p>
      </div>
    </div>
  );
  return (
    <Shell banner={banner}>
      <SupplierKYCEntry
        masterOptionsUrl={apiPublicKycMasterOptions}
        submitUrl={apiPublicKycCreate}
        gstDetailsUrl={apiPublicKycGetGSTNDetails}
        onboardingToken={token}
        onSubmitted={() => setView({ kind: "done", companies })}
        hideHeader
      />
    </Shell>
  );
}
