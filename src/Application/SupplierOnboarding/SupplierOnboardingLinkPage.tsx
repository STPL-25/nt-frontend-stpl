import React, { useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Ban, Building2, CheckCircle2, Clock, Copy, Link2, Loader2, Mail, RefreshCw, Search, Send, XCircle } from "lucide-react";
import { PageHeader, LoadingState, ErrorState, EmptyState } from "@/CustomComponent/PageComponents";
import { Callout, Panel } from "@/CustomComponent/ServiceComponents/ServiceParts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/formatDate";
import { getErrorMessage } from "@/lib/errors";
import useFetch from "@/hooks/useFetchHook";
import { useMasterOptions } from "@/hooks/ReUsableHook/useMasterOptions";
import { apiOnboardingLinks, apiOnboardingResend, apiOnboardingRevoke, apiOnboardingSend } from "@/Services/Api";
import {
  CHANNELS, STATE_LABEL, VALID_DAY_CHOICES, canResend, canRevoke, countByState, emptyInvite, filterLinks, inviteProblem, joinCompanies,
  progressLine, toggleCompany, type InviteForm, type LinkState, type OnboardingLinkRow, type SendResult,
} from "./supplierOnboardingModel";

const COMPANY_FIELDS = ["CompanyMaster"];

const STATE_ICON: Record<LinkState, React.ElementType> = { ACTIVE: Clock, USED: CheckCircle2, EXPIRED: Clock, REVOKED: XCircle };
const STATE_TONE: Record<LinkState, string> = {
  ACTIVE: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-300",
  USED: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300",
  EXPIRED: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300",
  REVOKED: "border-border bg-muted text-muted-foreground",
};

function StateBadge({ state }: { state: LinkState }) {
  const Icon = STATE_ICON[state];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", STATE_TONE[state])} data-testid="link-state">
      <Icon className="h-3 w-3" />
      {STATE_LABEL[state]}
    </span>
  );
}

const FILTERS: { value: LinkState | "ALL"; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "ACTIVE", label: "Waiting" },
  { value: "USED", label: "Registered" },
  { value: "EXPIRED", label: "Expired" },
  { value: "REVOKED", label: "Cancelled" },
];

/** Copy to the clipboard, falling back to selecting the text when the browser refuses (insecure origin, old browser). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function ResultCard({ result, onDismiss }: { result: SendResult; onDismiss: () => void }) {
  const copy = async () => {
    if (await copyText(result.link_url)) toast.success("Link copied");
    else toast.error("Could not copy - select the link and copy it by hand");
  };
  return (
    <div className="space-y-2" data-testid="send-result">
      <Callout tone={result.sent ? "success" : "warning"} icon={result.sent ? CheckCircle2 : Mail}>
        <p className="font-semibold">
          {result.sent ? `The link was e-mailed to ${result.recipient}` : "The link was created, but it was not sent"}
        </p>
        <p className="mt-1">
          For {joinCompanies(result.companies)}. It works once and expires {formatDateTime(result.expires_at) ?? ""}.
        </p>
        {!result.sent && result.reason && <p className="mt-1">{result.reason}</p>}
      </Callout>
      <div className="flex items-center gap-2">
        <Input readOnly value={result.link_url} aria-label="Onboarding link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1" onClick={() => void copy()}>
          <Copy className="h-3.5 w-3.5" /> Copy
        </Button>
        <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={onDismiss}>Hide</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Anyone with this link can register as a supplier for the companies above - share it only with the supplier.</p>
    </div>
  );
}

export default function SupplierOnboardingLinkPage() {
  const [form, setForm] = useState<InviteForm>(emptyInvite);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filter, setFilter] = useState<LinkState | "ALL">("ALL");
  const [term, setTerm] = useState("");
  const [busyLink, setBusyLink] = useState<number | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<number | null>(null);

  const { options, loading: loadingCompanies, error: companyError } = useMasterOptions(COMPANY_FIELDS);
  const companies = useMemo(() => (options.CompanyMaster ?? []).map((o) => ({ com_sno: Number(o.value), com_name: String(o.label) })), [options]);

  const { data, loading, error } = useFetch<{ success: boolean; data: OnboardingLinkRow[] }>(apiOnboardingLinks, "", null, refreshKey);
  const rows = useMemo(() => data?.data ?? [], [data]);
  const counts = useMemo(() => countByState(rows), [rows]);
  const shown = useMemo(() => filterLinks(rows, filter, term), [rows, filter, term]);

  const set = <K extends keyof InviteForm>(key: K, value: InviteForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const problem = inviteProblem(form);

  const send = async () => {
    const why = inviteProblem(form);
    if (why) return toast.error(why);
    setSending(true);
    try {
      const res = await axios.post(apiOnboardingSend, {
        recipient: form.recipient.trim(),
        channel: "EMAIL",
        companies: form.companies,
        supplier_name: form.supplierName.trim() || undefined,
        note: form.note.trim() || undefined,
        valid_days: form.validDays,
      });
      const out = res.data?.data as SendResult;
      setResult(out);
      if (out.sent) toast.success(`Link e-mailed to ${out.recipient}`);
      else toast.warning(out.reason ?? "The link was created but not sent.", { duration: 12000 });
      setForm(emptyInvite());
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(getErrorMessage(err, "The link could not be created."));
    } finally {
      setSending(false);
    }
  };

  const resend = async (row: OnboardingLinkRow) => {
    setBusyLink(row.link_sno);
    try {
      const res = await axios.post(apiOnboardingResend, { link_sno: row.link_sno });
      const out = res.data?.data as SendResult;
      setResult(out);
      if (out.sent) toast.success(`Link e-mailed again to ${out.recipient}`);
      else toast.warning(out.reason ?? "The link was renewed but not sent.", { duration: 12000 });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(getErrorMessage(err, "The link could not be sent again."));
    } finally {
      setBusyLink(null);
    }
  };

  const revoke = async (row: OnboardingLinkRow) => {
    setBusyLink(row.link_sno);
    try {
      await axios.post(apiOnboardingRevoke, { link_sno: row.link_sno });
      toast.success("Link cancelled - the supplier can no longer use it.");
      setConfirmRevoke(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(getErrorMessage(err, "The link could not be cancelled."));
    } finally {
      setBusyLink(null);
    }
  };

  return (
    <div className="min-h-full bg-muted/20 pb-8">
      <PageHeader
        icon={Link2}
        title="Supplier Onboarding Link"
        description="Invite a new supplier to register. Choose the companies - the supplier's KYC is then visible only to users of those companies."
      />

      <div className="mx-2 space-y-4 sm:mx-3 lg:mx-5">
        <Panel icon={Send} title="Invite a supplier" description="The supplier gets a private link that works once. The companies are inside the link (encrypted).">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <fieldset>
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Send by</legend>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Send by">
                  {CHANNELS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      role="radio"
                      aria-checked={c.ready}
                      disabled={!c.ready}
                      title={c.ready ? undefined : `${c.label} is not set up yet`}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                        c.ready ? "border-primary bg-primary/10 text-primary" : "cursor-not-allowed border-dashed text-muted-foreground opacity-60",
                      )}
                    >
                      {c.value === "EMAIL" && <Mail className="h-3 w-3" />}
                      {c.label}
                      {!c.ready && <span className="text-[10px] uppercase">soon</span>}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <Label htmlFor="onb-recipient">Supplier e-mail <span className="text-destructive">*</span></Label>
                <Input
                  id="onb-recipient" type="email" inputMode="email" autoComplete="off" maxLength={200} placeholder="accounts@supplier.com"
                  value={form.recipient} onChange={(e) => set("recipient", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onb-name">Supplier name <span className="text-xs font-normal text-muted-foreground">(optional - used in the greeting)</span></Label>
                <Input id="onb-name" maxLength={200} value={form.supplierName} onChange={(e) => set("supplierName", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onb-note">Message <span className="text-xs font-normal text-muted-foreground">(optional - shown in the e-mail)</span></Label>
                <Textarea id="onb-note" rows={2} maxLength={500} value={form.note} onChange={(e) => set("note", e.target.value)} />
              </div>
              <fieldset>
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Link valid for</legend>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Link valid for">
                  {VALID_DAY_CHOICES.map((d) => (
                    <button
                      key={d} type="button" role="radio" aria-checked={form.validDays === d} onClick={() => set("validDays", d)}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium", form.validDays === d ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}
                    >
                      {d} days
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Companies <span className="text-destructive">*</span>
              </legend>
              <p className="text-xs text-muted-foreground">
                The supplier registers for these companies only. A supplier saved for Garsons is shown to Garsons users, not to every company.
              </p>
              {loadingCompanies ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading companies…</p>
              ) : companyError ? (
                <Callout tone="danger">{companyError}</Callout>
              ) : companies.length === 0 ? (
                <Callout tone="warning">You do not have access to any company, so you cannot invite a supplier. Ask for company access on Role Approval.</Callout>
              ) : (
                <ul className="max-h-64 space-y-1.5 overflow-y-auto rounded-lg border p-2" aria-label="Companies">
                  {companies.map((c) => {
                    const id = `onb-co-${c.com_sno}`;
                    return (
                      <li key={c.com_sno}>
                        <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                          <Checkbox id={id} checked={form.companies.includes(c.com_sno)} onCheckedChange={() => set("companies", toggleCompany(form.companies, c.com_sno))} />
                          <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate">{c.com_name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground" aria-live="polite">{problem || "Ready to send."}</p>
            <Button type="button" className="gap-1.5" onClick={() => void send()} disabled={sending || !!problem}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send link
            </Button>
          </div>
          {result && <div className="mt-4 border-t pt-4"><ResultCard result={result} onDismiss={() => setResult(null)} /></div>}
        </Panel>

        <Panel
          icon={Mail}
          title="Links sent"
          description="Where each invitation stands. Re-send gives the supplier a fresh link; cancel stops the old one working."
          action={
            <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => setRefreshKey((k) => k + 1)}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          }
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
              {FILTERS.map((f) => (
                <button
                  key={f.value} type="button" role="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium", filter === f.value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}
                >
                  {f.label} <span className="tabular-nums opacity-70">{counts[f.value]}</span>
                </button>
              ))}
            </div>
            <div className="relative ml-auto w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search links" placeholder="Search e-mail, name or company" className="h-8 pl-8 text-xs" value={term} onChange={(e) => setTerm(e.target.value)} />
            </div>
          </div>

          {loading ? (
            <LoadingState message="Loading links…" />
          ) : error ? (
            <ErrorState message={error} onRetry={() => setRefreshKey((k) => k + 1)} />
          ) : shown.length === 0 ? (
            <EmptyState icon={Mail} message={rows.length === 0 ? "No links sent yet" : "No links match"} description={rows.length === 0 ? "Invite your first supplier above." : "Try another filter or search."} />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Companies</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r) => (
                    <TableRow key={r.link_sno} data-testid="link-row">
                      <TableCell className="max-w-[16rem]">
                        <p className="truncate font-medium">{r.supplier_name || r.kyc_company_name || r.recipient}</p>
                        {(r.supplier_name || r.kyc_company_name) && <p className="truncate text-xs text-muted-foreground">{r.recipient}</p>}
                      </TableCell>
                      <TableCell>
                        <div className="flex max-w-[16rem] flex-wrap gap-1">
                          {r.companies.map((c) => (
                            <span key={c.com_sno} className="rounded-full border bg-muted px-2 py-0.5 text-[11px]">{c.com_name}</span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell><StateBadge state={r.state} /></TableCell>
                      <TableCell className="max-w-[18rem] text-xs text-muted-foreground">{progressLine(r, formatDateTime)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{r.state === "ACTIVE" ? formatDate(r.expires_at) : "-"}</TableCell>
                      <TableCell className="text-right">
                        {confirmRevoke === r.link_sno ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-xs text-muted-foreground">Cancel this link?</span>
                            <Button type="button" size="sm" variant="destructive" disabled={busyLink === r.link_sno} onClick={() => void revoke(r)}>Yes, cancel</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmRevoke(null)}>Keep</Button>
                          </span>
                        ) : (
                          <span className="inline-flex gap-1.5">
                            {canResend(r) && (
                              <Button type="button" size="sm" variant="outline" className="gap-1" disabled={busyLink === r.link_sno} onClick={() => void resend(r)}>
                                {busyLink === r.link_sno ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Re-send
                              </Button>
                            )}
                            {canRevoke(r) && (
                              <Button type="button" size="sm" variant="ghost" className="gap-1 text-destructive hover:text-destructive" onClick={() => setConfirmRevoke(r.link_sno)}>
                                <Ban className="h-3.5 w-3.5" /> Cancel
                              </Button>
                            )}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
