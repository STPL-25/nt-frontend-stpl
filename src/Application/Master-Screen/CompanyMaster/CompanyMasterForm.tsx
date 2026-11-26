/**
 * Add / Edit form for the Company master (plugged into DynamicTable as its `customForm`).
 *
 * - GST No: "Fetch details" (and on leaving the field) asks Cashfree for the GST record. An Active
 *   GSTIN fills the PAN (it is part of the GSTIN), the company name (when the user has not typed one)
 *   and the principal place of business, which IS the registered address. The PAN is then verified too.
 * - "Address and Registered address are the same": ticked, the one address on screen goes into BOTH
 *   sets of columns; unticked, the GST address goes into the Registered address and the Address is
 *   typed by hand.
 * - Every field is validated as the user goes (companyValidation.ts mirrors the server's rules), and
 *   everything the lookup filled stays editable. Edit opens with the saved values and shows at once
 *   which of them break the current rules.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { BadgeCheck, CheckCircle2, Loader2, Search, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/lib/errors";
import { apiGetGSTNDetails } from "@/Services/Api";
import {
  buildGstAddressPatch,
  buildGstSubmissionFields,
  completeGstAddressState,
  fetchGstStateMaster,
  isGstActive,
  type GstStateMasterRow,
} from "@/Application/Kyc-Screen/gstUtils";
import { cashfreeUrls, useVerifyBusy, verifyPan, VerifyLock } from "@/Application/Kyc-Screen/cashfreeVerify";
import type { MasterFormProps } from "@/LayoutComponent/DynamicTable";
import {
  ADDRESS_BLOCK,
  MAX_ADDRESS,
  MAX_NAME,
  REGISTERED_BLOCK,
  buildCompanyPayload,
  companyToFormValues,
  fitAddressLines,
  gstinProblem,
  hasRegisteredAddress,
  isSameAddress,
  mirrorAddress,
  panHolderType,
  panProblem,
  titleCase,
  validateCompanyForm,
  type CompanyFormValues,
} from "./companyValidation";

type GstResult = {
  gst: string;
  active: boolean;
  status: string;
  legal: string;
  trade: string;
  type: string;
  constitution: string;
  regDate: string;
};

type PanResult = { pan: string; ok: boolean; registeredName: string; holder: string; message: string };

// Where the company name currently on screen came from; a lookup only replaces a name it (or nobody) wrote.
type NameSource = "" | "pan" | "gst" | "user";

const stateKey = (name: unknown) => String(name ?? "").toLowerCase().replace(/\band\b/g, "").replace(/[^a-z]/g, "");

const toStateCode = (code: unknown) => {
  const n = Number(String(code ?? "").trim());
  return Number.isFinite(n) && n > 0 ? String(n) : "";
};

const joinUnique = (first: string | undefined, second: string | undefined) => {
  const a = String(first ?? "").trim();
  const b = String(second ?? "").trim();
  if (!b || a.toLowerCase().includes(b.toLowerCase())) return a;
  if (!a) return b;
  return `${a}, ${b}`;
};

function Field({
  id, label, required, error, hint, className, children,
}: {
  id: string; label: string; required?: boolean; error?: string; hint?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)} data-field={id}>
      <Label htmlFor={id} className={cn("text-sm font-medium", required && "after:ml-1 after:text-red-500 after:content-['*']")}>
        {label}
      </Label>
      {children}
      {error ? (
        <p className="flex items-start gap-1 text-xs text-red-600" role="alert">
          <XCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {note}
      </div>
      {children}
    </section>
  );
}

export default function CompanyMasterForm({ mode, initialData, existingRows, saving, onSubmit, onCancel }: MasterFormProps) {
  const initial = useMemo(() => companyToFormValues(initialData), [initialData]);
  const [values, setValues] = useState<CompanyFormValues>(initial);
  const [sameAddress, setSameAddress] = useState(() => (mode === "add" ? true : isSameAddress(initial)));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  // Editing shows every problem straight away so old, non-conforming data is easy to spot and fix.
  const [showAll, setShowAll] = useState(mode === "edit");
  const [stateMaster, setStateMaster] = useState<GstStateMasterRow[]>([]);
  const [gstResult, setGstResult] = useState<GstResult | null>(null);
  const [panResult, setPanResult] = useState<PanResult | null>(null);
  const { busy, track } = useVerifyBusy();

  const sameRef = useRef(sameAddress);
  sameRef.current = sameAddress;
  const nameSource = useRef<NameSource>(mode === "edit" ? "user" : "");
  const lastGst = useRef("");
  const lastPan = useRef("");
  const urls = useMemo(() => cashfreeUrls(apiGetGSTNDetails), []);

  /* ---------- state master (name <-> GST code) ---------- */

  const states = useMemo(
    () => stateMaster
      .map((row) => ({ name: String(row.gst_state_un_name ?? "").trim(), code: toStateCode(row.gst_code) }))
      .filter((s) => s.name && s.code)
      .sort((a, b) => a.name.localeCompare(b.name)),
    [stateMaster]
  );
  const findState = useCallback((name: string) => states.find((s) => stateKey(s.name) === stateKey(name)), [states]);
  const codeOf = useCallback((name: string) => findState(name)?.code ?? "", [findState]);

  const update = useCallback((patch: Partial<CompanyFormValues>) => {
    setValues((prev) => {
      const next = { ...prev, ...patch };
      return sameRef.current ? mirrorAddress(next) : next;
    });
  }, []);

  const touch = (field: string) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));

  useEffect(() => {
    let alive = true;
    fetchGstStateMaster().then((rows) => alive && setStateMaster(rows));
    return () => { alive = false; };
  }, []);

  // Once the master is known: tidy saved spellings ("TAMILNADU" -> "Tamil Nadu") and fill a missing state code.
  useEffect(() => {
    if (states.length === 0) return;
    setValues((prev) => {
      const next = { ...prev };
      const addr = findState(prev.add_state);
      const reg = findState(prev.add_reg_state);
      if (addr) {
        next.add_state = addr.name;
        if (!prev.add_state_code) next.add_state_code = addr.code;
      }
      if (reg) next.add_reg_state = reg.name;
      return sameRef.current ? mirrorAddress(next) : next;
    });
  }, [states, findState]);

  /* ---------- validation ---------- */

  const currentGst = values.add_gst.trim().toUpperCase();
  const currentPan = values.add_pan.trim().toUpperCase();
  const gstShown = gstResult && gstResult.gst === currentGst ? gstResult : null;
  const panShown = panResult && panResult.pan === currentPan ? panResult : null;

  const errors = useMemo(
    () =>
      validateCompanyForm(values, {
        sameAddress,
        stateCodeOf: codeOf,
        gstStatusProblem: gstShown && !gstShown.active ? `This GST number is ${gstShown.status || "not active"} - it cannot be used` : undefined,
        panStatusProblem: panShown && !panShown.ok ? panShown.message || "This PAN could not be verified" : undefined,
        existing: existingRows,
        ownSno: initialData?.com_sno,
      }),
    [values, sameAddress, codeOf, gstShown, panShown, existingRows, initialData]
  );
  const errorCount = Object.keys(errors).length;
  const shown = (field: keyof CompanyFormValues) => (showAll || touched[field] ? errors[field] : undefined);

  /* ---------- Cashfree: PAN ---------- */

  const verifyPanNow = async (panArg?: string) => {
    const pan = (panArg ?? values.add_pan).trim().toUpperCase();
    const problem = panProblem(pan);
    if (problem) {
      touch("add_pan");
      toast.error(problem);
      return;
    }
    lastPan.current = pan;
    try {
      const res = await track(() => verifyPan(urls, pan));
      const registeredName = String(res.registered_name ?? "").trim();
      const ok = res.valid === true && Boolean(registeredName);
      setPanResult({ pan, ok, registeredName, holder: panHolderType(pan), message: String(res.message ?? "") });
      if (!ok) {
        toast.error(String(res.message ?? "") || "PAN could not be verified");
        return;
      }
      if (nameSource.current === "" || nameSource.current === "pan") {
        nameSource.current = "pan";
        update({ com_name: titleCase(registeredName).slice(0, MAX_NAME) });
      }
      toast.success("PAN verified");
    } catch (error) {
      lastPan.current = "";
      toast.error(getErrorMessage(error, "Unable to verify PAN"));
    }
  };

  /* ---------- Cashfree: GST ---------- */

  const fetchGst = async () => {
    const gst = values.add_gst.trim().toUpperCase();
    const problem = gstinProblem(gst);
    if (problem) {
      touch("add_gst");
      toast.error(problem);
      return;
    }
    lastGst.current = gst;
    try {
      const raw = await track(() => axios.post(apiGetGSTNDetails, { gst }).then((r) => (r.data?.data ?? {}) as Record<string, unknown>));
      const info = buildGstSubmissionFields(raw);
      const result: GstResult = {
        gst,
        active: isGstActive(info.gst_status),
        status: info.gst_status,
        legal: info.legal_name,
        trade: info.trade_name,
        type: info.txp_type,
        constitution: info.constitution_of_business,
        regDate: info.date_of_reg,
      };
      setGstResult(result);
      if (!result.active) {
        toast.error(`This GST number is ${result.status || "not active"} - nothing was filled`);
        return;
      }

      // The principal place of business is the registered address. Its state is the GSTIN's own state.
      const master = await fetchGstStateMaster();
      const patch = completeGstAddressState({ ...buildGstAddressPatch(raw), state_code: gst.slice(0, 2) }, master);
      const lines = fitAddressLines(patch.door_no ?? "", joinUnique(patch.street, patch.area));
      const stateName = findState(patch.state ?? "")?.name ?? titleCase(patch.state);
      const address = {
        door: lines.door_no,
        street: titleCase(lines.street),
        city: titleCase(patch.city).slice(0, MAX_ADDRESS),
        state: stateName,
        pin: String(patch.pincode ?? "").replace(/\D/g, "").slice(0, 6),
      };

      const fill: Partial<CompanyFormValues> = {
        add_pan: gst.slice(2, 12),
        add_reg_door_no: address.door,
        add_reg_street: address.street,
        add_reg_city: address.city,
        add_reg_state: address.state,
        add_reg_pincode: address.pin,
      };
      if (sameRef.current) {
        Object.assign(fill, {
          add_door_no: address.door,
          add_street: address.street,
          add_city: address.city,
          add_state: address.state,
          add_pin_code: address.pin,
          add_state_code: toStateCode(gst.slice(0, 2)),
        });
      }
      if (nameSource.current !== "user") {
        nameSource.current = "gst";
        fill.com_name = titleCase(result.legal || result.trade).slice(0, MAX_NAME);
      }
      update(fill);
      setTouched((t) => ({ ...t, add_pan: true, add_gst: true }));
      toast.success(sameRef.current ? "GST verified - PAN and both addresses filled" : "GST verified - PAN and registered address filled");
      if (lines.trimmed) toast.warning(`The GST address is longer than the ${MAX_ADDRESS} characters each line holds - please review the street.`);

      if (lastPan.current !== gst.slice(2, 12)) void verifyPanNow(gst.slice(2, 12));
    } catch (error) {
      lastGst.current = "";
      toast.error(getErrorMessage(error, "Unable to fetch GST details"));
    }
  };

  const onGstBlur = () => {
    touch("add_gst");
    if (values.is_gst_applicable !== "Y" || gstinProblem(currentGst) || currentGst === lastGst.current) return;
    if (mode === "edit" && currentGst === initial.add_gst) return; // a saved value is not looked up again unless asked
    void fetchGst();
  };
  const onPanBlur = () => {
    touch("add_pan");
    if (panProblem(currentPan) || currentPan === lastPan.current) return;
    if (mode === "edit" && currentPan === initial.add_pan) return;
    void verifyPanNow();
  };

  /* ---------- address helpers ---------- */

  const onToggleSame = (checked: boolean) => {
    setSameAddress(checked);
    if (!checked) return;
    // Keep the registered (GST) address when there is one - it is what the lookup fills - else the Address block.
    setValues((prev) => {
      const next = { ...prev };
      if (hasRegisteredAddress(prev)) {
        next.add_door_no = prev.add_reg_door_no;
        next.add_street = prev.add_reg_street;
        next.add_city = prev.add_reg_city;
        next.add_state = prev.add_reg_state;
        next.add_pin_code = prev.add_reg_pincode;
        next.add_state_code = codeOf(prev.add_reg_state) || prev.add_state_code;
      }
      return mirrorAddress(next);
    });
  };

  const onStateChange = (block: "add" | "reg", name: string) => {
    if (block === "add") update({ add_state: name, add_state_code: codeOf(name) });
    else update({ add_reg_state: name });
  };

  /* ---------- submit ---------- */

  const handleSubmit = async () => {
    if (busy || saving) return;
    setShowAll(true);
    const keys = Object.keys(errors);
    if (keys.length > 0) {
      toast.error(`Please fix ${keys.length} highlighted field${keys.length > 1 ? "s" : ""} before saving`);
      document.querySelector(`[data-field="${keys[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    await onSubmit(buildCompanyPayload(values, sameAddress));
  };

  /* ---------- render helpers ---------- */

  const text = (field: keyof CompanyFormValues, clean: (v: string) => string = (v) => v) => ({
    id: field,
    value: values[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => update({ [field]: clean(e.target.value) } as Partial<CompanyFormValues>),
    onBlur: () => touch(field),
    className: cn(shown(field) && "border-red-500"),
    "aria-invalid": Boolean(shown(field)),
  });
  const upper = (max: number) => (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, max);
  const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 6);

  const gstApplies = values.is_gst_applicable === "Y";
  const stateOptions = (current: string) =>
    current && !findState(current) ? [{ name: current, code: "" }, ...states] : states;

  // The state list is the GST State Code master. If it could not be loaded the state is typed instead
  // (and, for the Address, so is the code) so the form is never stuck.
  const renderStatePicker = (field: "add_state" | "add_reg_state", block: "add" | "reg") => (
    <Field id={field} label="State" required error={shown(field)}>
      {states.length === 0 ? (
        <Input {...text(field)} maxLength={MAX_ADDRESS} placeholder="State" />
      ) : (
        <Select value={values[field]} onValueChange={(name) => { touch(field); onStateChange(block, name); }}>
          <SelectTrigger id={field} className={cn("w-full", shown(field) && "border-red-500")}>
            <SelectValue placeholder="Select State" />
          </SelectTrigger>
          <SelectContent>
            {stateOptions(values[field]).map((s) => (
              <SelectItem key={s.name} value={s.name}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );

  const renderAddressBlock = (b: typeof ADDRESS_BLOCK, block: "add" | "reg", lineRequired: boolean) => {
    const stateCode = block === "add" ? values.add_state_code : codeOf(values.add_reg_state);
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id={b.door} label="Door No" required={lineRequired} error={shown(b.door)}>
          <Input {...text(b.door)} maxLength={MAX_ADDRESS} placeholder="e.g. 12 / 3rd Floor" />
        </Field>
        <Field id={b.street} label="Street" required={lineRequired} error={shown(b.street)}>
          <Input {...text(b.street)} maxLength={MAX_ADDRESS} placeholder="Street / area" />
        </Field>
        <Field id={b.city} label="City" required error={shown(b.city)}>
          <Input {...text(b.city)} maxLength={MAX_ADDRESS} />
        </Field>
        {renderStatePicker(b.state as "add_state" | "add_reg_state", block)}
        <Field
          id={block === "add" ? "add_state_code" : "reg_state_code"}
          label="State Code"
          required={block === "add"}
          error={block === "add" ? shown("add_state_code") : undefined}
          hint={block === "reg" ? "Taken from the state; kept for the Address only" : "Filled from the state"}
        >
          {block === "add" && states.length === 0 ? (
            <Input {...text("add_state_code", (v) => v.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" maxLength={2} />
          ) : (
            <Input id={block === "add" ? "add_state_code" : "reg_state_code"} value={stateCode} readOnly tabIndex={-1} className="bg-muted/50" />
          )}
        </Field>
        <Field id={b.pin} label="Pincode" required error={shown(b.pin)}>
          <Input {...text(b.pin, digitsOnly)} inputMode="numeric" maxLength={6} placeholder="6 digits" />
        </Field>
      </div>
    );
  };

  const applyName = (name: string) => {
    nameSource.current = "user";
    update({ com_name: titleCase(name).slice(0, MAX_NAME) });
    touch("com_name");
  };

  const lookupBusyLabel = busy ? "Checking with Cashfree..." : "";

  return (
    <div className="space-y-4">
      <VerifyLock busy={busy} className="space-y-4">
        <Card
          title="Tax registration"
          note={<span className="text-xs text-muted-foreground">GST and PAN are checked with Cashfree and fill the rest of the form</span>}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="is_gst_applicable" label="GST Applicable" required>
              <Select
                value={values.is_gst_applicable}
                onValueChange={(v) => {
                  update(v === "N" ? { is_gst_applicable: "N", add_gst: "" } : { is_gst_applicable: "Y" });
                  if (v === "N") setGstResult(null);
                }}
              >
                <SelectTrigger id="is_gst_applicable" className="w-full">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Y">Yes</SelectItem>
                  <SelectItem value="N">No</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <Field
              id="add_gst"
              label="GST No"
              required={gstApplies}
              error={shown("add_gst")}
              hint={gstApplies ? "Type the GST number and tab out - PAN, name and address fill in" : "GST does not apply to this company"}
            >
              <div className="flex gap-2">
                <Input
                  {...text("add_gst", upper(15))}
                  onBlur={onGstBlur}
                  disabled={!gstApplies}
                  maxLength={15}
                  placeholder="33AAKCS0757M1Z0"
                  className={cn("font-mono tracking-wide", shown("add_gst") && "border-red-500")}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 gap-1.5"
                  title="Fetch the GST details from Cashfree"
                  aria-label="Fetch GST details"
                  disabled={!gstApplies || Boolean(gstinProblem(currentGst))}
                  onClick={() => void fetchGst()}
                >
                  <Search className="h-4 w-4" /> <span className="hidden sm:inline">Fetch details</span>
                </Button>
              </div>
            </Field>

            <Field
              id="add_pan"
              label="PAN"
              required
              error={shown("add_pan")}
              hint={currentPan.length === 10 && !panProblem(currentPan) ? `PAN holder type: ${panHolderType(currentPan)}` : "10 characters, e.g. ABCDE1234F"}
            >
              <div className="flex gap-2">
                <Input
                  {...text("add_pan", upper(10))}
                  onBlur={onPanBlur}
                  maxLength={10}
                  placeholder="ABCDE1234F"
                  className={cn("font-mono tracking-wide", shown("add_pan") && "border-red-500")}
                />
                <Button type="button" variant="outline" className="shrink-0 gap-1.5" disabled={Boolean(panProblem(currentPan))} onClick={() => void verifyPanNow()}>
                  <ShieldCheck className="h-4 w-4" /> Verify
                </Button>
              </div>
            </Field>

            <Field id="add_tan" label="TAN" required={gstApplies} error={shown("add_tan")} hint="10 characters, e.g. CHEC12345A">
              <Input {...text("add_tan", upper(10))} maxLength={10} placeholder="CHEC12345A" className={cn("font-mono tracking-wide", shown("add_tan") && "border-red-500")} />
            </Field>

            <Field id="add_cin" label="CIN" required={gstApplies} error={shown("add_cin")} hint="21 characters, e.g. U17111TZ2006PTC012949" className="md:col-span-2">
              <Input {...text("add_cin", upper(21))} maxLength={21} placeholder="U17111TZ2006PTC012949" className={cn("font-mono tracking-wide", shown("add_cin") && "border-red-500")} />
            </Field>
          </div>

          {gstShown && (
            <div
              className={cn(
                "rounded-lg border p-3 text-sm",
                gstShown.active ? "border-emerald-500/30 bg-emerald-500/5" : "border-destructive/40 bg-destructive/5"
              )}
            >
              <div className={cn("flex items-center gap-2 font-medium", gstShown.active ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                {gstShown.active ? <BadgeCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                {gstShown.active ? `GST verified - ${gstShown.status}` : `GST number is ${gstShown.status || "not active"}`}
              </div>
              <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                {gstShown.legal && (
                  <div className="flex flex-wrap items-center gap-2">
                    <dt className="text-muted-foreground">Legal name:</dt>
                    <dd className="font-medium">{gstShown.legal}</dd>
                    {gstShown.active && <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => applyName(gstShown.legal)}>Use as company name</Button>}
                  </div>
                )}
                {gstShown.trade && (
                  <div className="flex flex-wrap items-center gap-2">
                    <dt className="text-muted-foreground">Trade name:</dt>
                    <dd className="font-medium">{gstShown.trade}</dd>
                    {gstShown.active && <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => applyName(gstShown.trade)}>Use as company name</Button>}
                  </div>
                )}
                {gstShown.type && <div className="flex gap-2"><dt className="text-muted-foreground">Taxpayer type:</dt><dd className="font-medium">{gstShown.type}</dd></div>}
                {gstShown.constitution && <div className="flex gap-2"><dt className="text-muted-foreground">Constitution:</dt><dd className="font-medium">{gstShown.constitution}</dd></div>}
                {gstShown.regDate && <div className="flex gap-2"><dt className="text-muted-foreground">Registered on:</dt><dd className="font-medium">{gstShown.regDate}</dd></div>}
              </dl>
            </div>
          )}

          {panShown && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border p-3 text-sm",
                panShown.ok ? "border-emerald-500/30 bg-emerald-500/5" : "border-destructive/40 bg-destructive/5"
              )}
            >
              {panShown.ok ? (
                <>
                  <span className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"><BadgeCheck className="h-4 w-4" /> PAN verified</span>
                  <span><span className="text-muted-foreground">Registered name:</span> <span className="font-medium">{panShown.registeredName}</span></span>
                  {panShown.holder && <span><span className="text-muted-foreground">Holder:</span> <span className="font-medium">{panShown.holder}</span></span>}
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => applyName(panShown.registeredName)}>Use as company name</Button>
                </>
              ) : (
                <span className="flex items-center gap-2 font-medium text-destructive"><ShieldAlert className="h-4 w-4" /> {panShown.message || "This PAN could not be verified"}</span>
              )}
            </div>
          )}
        </Card>

        <Card title="Company">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="com_name" label="Company Name" required error={shown("com_name")} hint={`${values.com_name.length}/${MAX_NAME} characters`}>
              <Input
                {...text("com_name", (v) => v.slice(0, MAX_NAME))}
                onChange={(e) => { nameSource.current = "user"; update({ com_name: e.target.value.slice(0, MAX_NAME) }); }}
                maxLength={MAX_NAME}
                placeholder="Registered / legal name"
              />
            </Field>
            <Field id="com_prefix" label="Prefix" error={shown("com_prefix")} hint="Short code used in numbering, up to 5 letters / digits">
              <Input {...text("com_prefix", upper(5))} maxLength={5} placeholder="e.g. STPL" />
            </Field>
          </div>
        </Card>

        <Card
          title={sameAddress ? "Address" : "Registered address"}
          note={
            gstShown?.active ? (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Filled from GST - you can still edit it
              </span>
            ) : undefined
          }
        >
          <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-3">
            <Checkbox id="same-address" checked={sameAddress} onCheckedChange={(c) => onToggleSame(c === true)} className="mt-0.5" />
            <div className="space-y-0.5">
              <Label htmlFor="same-address" className="cursor-pointer text-sm font-medium">Address and Registered address are the same</Label>
              <p className="text-xs text-muted-foreground">
                {sameAddress
                  ? "One address is saved as both the Address and the Registered address. The GST details fill it."
                  : "The GST details fill the Registered address. Enter the Address separately below."}
              </p>
            </div>
          </div>

          {sameAddress ? (
            renderAddressBlock(ADDRESS_BLOCK, "add", true)
          ) : (
            <>
              {renderAddressBlock(REGISTERED_BLOCK, "reg", true)}
              <div className="border-t pt-4">
                <h3 className="mb-4 text-sm font-semibold text-foreground">Address</h3>
                {renderAddressBlock(ADDRESS_BLOCK, "add", false)}
              </div>
            </>
          )}
        </Card>
      </VerifyLock>

      <DialogFooter className="items-center gap-2 sm:justify-between">
        <p className={cn("text-xs", showAll && errorCount > 0 ? "text-red-600" : "text-muted-foreground")} aria-live="polite">
          {lookupBusyLabel || (showAll && errorCount > 0 ? `${errorCount} field${errorCount > 1 ? "s" : ""} need attention` : "")}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={handleSubmit} disabled={saving || busy}>
            {saving ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {mode === "edit" ? "Updating..." : "Saving..."}</>) : mode === "edit" ? "Update" : "Save"}
          </Button>
        </div>
      </DialogFooter>
    </div>
  );
}
