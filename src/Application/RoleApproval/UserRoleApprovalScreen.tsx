/**
 * UserRoleApprovalScreen — Permission Manager
 *
 * Real-time flows:
 *  • When a new user registers  → socket "user:new"                → user dropdown auto-refreshes
 *  • When admin saves           → socket "admin:permissions:updated"→ other admins watching same
 *                                                                     user auto-refresh their view
 *  • The saved user             → socket "permissions:updated"      → their sidebar re-renders
 *                                                                     instantly (no page reload)
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isEqual } from "lodash";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errors";
import {
  Shield,
  Wifi,
  WifiOff,
  UserPlus,
  RefreshCw,
  Save,
  RotateCcw,
  Plus,
  Minus,
  Loader2,
} from "lucide-react";

import { Badge }  from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/CustomComponent/PageComponents";
import { Button } from "@/components/ui/button";
import { cn }     from "@/lib/utils";

import useFetch  from "@/hooks/useFetchHook";
import usePost   from "@/hooks/usePostHook";
import useUpdate from "@/hooks/useUpdateHook";
import useDelete from "@/hooks/useDeleteHook";
import { CustomInputField } from "@/CustomComponent/InputComponents/CustomInputField";
import PermissionTable      from "@/CustomComponent/InputComponents/PermissionTableProps";
import { useApprovalFlowHierarchy, type CascadeOption } from "@/FieldDatas/ApprovalWorkFlow";
import {
  socket,
  SOCKET_USER_NEW,
  SOCKET_ADMIN_PERMISSIONS_UPDATED,
} from "@/Services/Socket";
import {
  apiGetAllUsersSignUp,
  apiGetHierarchyDetails,
  apiGetAllDepartments,
  apiGetScreensWithGroups,
  apiGetPermissionDetails,
  apiSaveUserPermissionsJson,
  apiUpdateUserPermissionsJson,
  apiDeleteUserPermissionsJson,
  getUserPermissionsJson,
  apiNonStaffList,
  apiGetUsersInScope,
} from "@/Services/Api";

// ─── Types ────────────────────────────────────────────────────────────────────

interface User {
  nt_sign_up_sno: string;
  ecno:  string;
  ename: string;
  dept:  string;
  login_id?: string;
}

interface NonStaffUserRow {
  login_id: string;
  full_name: string;
  designation_name: string;
  is_active: string;
}

// Non-staff (temporary login ID) users share this screen's user picker with
// staff — tagged so a non-staff login_id (admin-chosen text) can never
// collide with a staff nt_sign_up_sno (a plain sequential int-as-string).
const NONSTAFF_PREFIX = "ns:";
const isNonStaffUserId = (id: string | number) => String(id).startsWith(NONSTAFF_PREFIX);
const rawUserId = (id: string) => isNonStaffUserId(id) ? id.slice(NONSTAFF_PREFIX.length) : id;
const identityQuery = (id: string) => isNonStaffUserId(id) ? "?identity=nonstaff" : "";

interface UsersInScope {
  restricted:         boolean;
  ecnos:              string[];
  login_ids:          string[];
  assigned_ecnos:     string[];
  assigned_login_ids: string[];
}

type Branch   = { brn_sno: string; brn_name: string };
type Division = { div_sno: string; div_name: string; branches: Branch[] };
type Company  = { com_sno: string; com_name: string; divisions: Division[] };

// API shapes ─────────────────────────────────────────────────
interface ScreenGroup {
  group_id:      number;
  group_name:    string;
  screen_id:     number;
  screen_name:   string;
  screen_code:   string;
  display_order: number | null;
}
interface PermissionDetail {
  permission_id:          number;
  permission_name:        string;
  permission_description: string;
}
type Permissions = Record<string, Record<number, boolean>>;
interface ExistingPermData {
  success:      boolean;
  exists?:      boolean;
  permissions:  Permissions;
  companies?:   Array<string | number>;
  divisions?:   Array<string | number>;
  branches?:    Array<string | number>;
  departments?: Array<string | number>;
}
interface ExistingPermResponse extends Partial<ExistingPermData> {
  decrypted?: ExistingPermData;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Build empty groups + permissions map from the screen list */
function buildFromScreens(screens: ScreenGroup[] | undefined) {
  const groups:      Record<string, string[]> = {};
  const permissions: Permissions              = {};
  if (!screens) return { groups, permissions };

  for (const s of screens) {
    if (!groups[s.group_name])               groups[s.group_name]      = [];
    if (!groups[s.group_name].includes(s.screen_name))
      groups[s.group_name].push(s.screen_name);
    if (!permissions[s.screen_name])         permissions[s.screen_name] = {};
  }
  return { groups, permissions };
}

/** Count total enabled permission-cells */
function countEnabled(p: Permissions) {
  return Object.values(p).reduce(
    (sum, perms) => sum + Object.values(perms).filter(Boolean).length,
    0
  );
}

/** Compare two snapshots → { added, removed } cell counts */
function diffPermissions(original: Permissions, current: Permissions) {
  let added = 0, removed = 0;
  const allScreens = new Set([...Object.keys(original), ...Object.keys(current)]);
  for (const screen of allScreens) {
    const origPerms    = original[screen] ?? {};
    const currentPerms = current[screen]  ?? {};
    const allPerms     = new Set([
      ...Object.keys(origPerms).map(Number),
      ...Object.keys(currentPerms).map(Number),
    ]);
    for (const id of allPerms) {
      const was = !!origPerms[id];
      const is  = !!currentPerms[id];
      if (!was && is)  added++;
      if (was  && !is) removed++;
    }
  }
  return { added, removed };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function LiveBadge({ connected }: { connected: boolean }) {
  return (
    <div className={cn(
      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
      connected
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        : "border-muted text-muted-foreground bg-muted/40"
    )}>
      {connected ? (
        <>
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <Wifi className="h-3 w-3" />
          Live
        </>
      ) : (
        <>
          <WifiOff className="h-3 w-3" />
          Offline
        </>
      )}
    </div>
  );
}

function StatChip({
  icon,
  label,
  value,
  variant = "default",
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  variant?: "default" | "add" | "remove";
}) {
  return (
    <div className={cn(
      "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
      variant === "add"    && "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      variant === "remove" && "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
      variant === "default" && "border-border bg-muted/40 text-muted-foreground",
    )}>
      {icon}
      <span>{value} {label}</span>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function PermissionManager() {
  // ── Selection state ────────────────────────────────────────────────────────
  const [selectedUser,      setSelectedUser]      = useState("");
  const [selectedUserEcno,  setSelectedUserEcno]  = useState("");
  const [selectedCompanies,  setSelectedCompanies]  = useState<string[]>([]);
  const [selectedDivisions,  setSelectedDivisions]  = useState<string[]>([]);
  const [selectedBranches,   setSelectedBranches]   = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [copyFromUserId,     setCopyFromUserId]     = useState("");

  // Baseline scope (as last saved / loaded) — compared against the selected* state above so
  // a scope-only change (no permission checkboxes touched) still enables Save.
  const [originalCompanies,   setOriginalCompanies]   = useState<string[]>([]);
  const [originalDivisions,   setOriginalDivisions]   = useState<string[]>([]);
  const [originalBranches,    setOriginalBranches]    = useState<string[]>([]);
  const [originalDepartments, setOriginalDepartments] = useState<string[]>([]);

  // ── Permission state ───────────────────────────────────────────────────────
  const [permissions,         setPermissions]         = useState<Permissions>({});
  const [originalPermissions, setOriginalPermissions] = useState<Permissions>({});
  const [groups,              setGroups]              = useState<Record<string, string[]>>({});
  const [permissionMap,       setPermissionMap]       = useState<Record<number, string>>({});

  // ── Real-time / UI state ───────────────────────────────────────────────────
  const [userListRefreshKey, setUserListRefreshKey] = useState(0);
  const [permRefreshKey,     setPermRefreshKey]     = useState(0);
  const [isLive,             setIsLive]             = useState(socket.connected);
  const [saving,             setSaving]             = useState(false);
  const [flashUserEcno,      setFlashUserEcno]      = useState<string | null>(null);

  // Ref so socket listeners always see the latest selectedUser w/o re-registering
  const selectedUserRef = useRef(selectedUser);
  useEffect(() => { selectedUserRef.current = selectedUser; }, [selectedUser]);

  // Prevents cascade effects from pruning valid divisions/branches during existing-data restore
  const restoringFromExisting = useRef(false);

  // ── Fetches ────────────────────────────────────────────────────────────────

  // API: { success, data: User[] }
  const { data: usersRes, loading: usersLoading } = useFetch<{ data?: User[] }>(
    apiGetAllUsersSignUp,
    "", null, userListRefreshKey
  );

  // API: { success, data: NonStaffUserRow[] } — merged into the same picker as staff
  const { data: nonStaffRes, loading: nonStaffLoading } = useFetch<{ data?: NonStaffUserRow[] }>(
    apiNonStaffList,
    "", null, userListRefreshKey
  );

  // API: { success, data: { companies: [...] } } — the WHOLE organisation (every company, division and
  // branch), so an admin can grant access to any of them. (Without this the screen used ?scoped=1, which
  // limited the tree to the admin's own companies and hid every other company.)
  const { data: hierarchyRes } = useFetch<{ data?: { companies: Company[] } }>(apiGetHierarchyDetails);

  // Every department of every company, for the same reason. [] while loading so the narrower
  // per-user DeptMaster list never flashes in; undefined (= fall back to it) only if this call fails.
  const { data: allDeptsRes, error: allDeptsError } = useFetch<{ data?: CascadeOption[] }>(apiGetAllDepartments);
  const fullDepartments = useMemo<CascadeOption[] | undefined>(
    () => allDeptsRes?.data ?? (allDeptsError ? undefined : []),
    [allDeptsRes, allDeptsError]
  );

  // Which users this admin may see (scope overlap, plus not-yet-assigned users)
  const { data: scopeUsersRes } = useFetch<{ data?: UsersInScope }>(
    apiGetUsersInScope, "", null, userListRefreshKey
  );

  // API: { success, data: ScreenGroup[] }
  const { data: screensRes } = useFetch<{ data?: ScreenGroup[] }>(
    apiGetScreensWithGroups
  );

  // API: { success, data: PermissionDetail[] }
  const { data: permDetailsRes } = useFetch<{ data?: PermissionDetail[] }>(
    apiGetPermissionDetails
  );

  // API: { success, exists, permissions, companies, divisions, branches }
  // Null URL → skipped until a user is selected; re-fetches whenever selectedUser changes
  const {
    data:    existingPermRes,
    loading: existingLoading,
  } = useFetch<ExistingPermResponse>(
    selectedUser
      ? `${getUserPermissionsJson(rawUserId(selectedUser))}${identityQuery(selectedUser)}`
      : null,
    "", null, permRefreshKey
  );

  // "Copy access from…" — reuses the same read endpoint the selected-user fetch above uses,
  // just keyed on a different user id. Reset to "" once applied so it behaves as a one-shot
  // action rather than a linked field.
  const {
    data: copySourceRes,
  } = useFetch<ExistingPermResponse>(
    copyFromUserId
      ? `${getUserPermissionsJson(rawUserId(copyFromUserId))}${identityQuery(copyFromUserId)}`
      : null
  );

  const { postData }             = usePost();
  const { updateData }           = useUpdate();
  const { deleteData }           = useDelete();
  const [deleting, setDeleting]  = useState(false);

  // ── Convenient accessors ───────────────────────────────────────────────────
  const nonStaffUsers: User[] = useMemo(
    () => (nonStaffRes?.data ?? [])
      .filter((u) => u.is_active === "Y")
      .map((u) => ({
        nt_sign_up_sno: `${NONSTAFF_PREFIX}${u.login_id}`,
        ecno: "",
        ename: u.full_name,
        dept: u.designation_name,
        login_id: u.login_id,
      })),
    [nonStaffRes]
  );
  // Department options — sourced from the same shared hook ApprovalWorkflowManager already
  // uses for its Department cascade (DeptMaster). departmentOptions is filtered by selected
  // branches for the dropdown; allDepartments (unfiltered, carries brn_sno/div_sno/com_sno on
  // each entry) is used below to resolve a selected department's company/division/branch.
  const { departmentOptions, allDepartments: allDeptRecords } = useApprovalFlowHierarchy(
    [], [], selectedBranches.map(Number), fullDepartments
  );

  // Only users inside the admin's own scope. Users with no saved scope yet stay visible so
  // they can be assigned one. While the scope list is still loading, show nothing rather
  // than flash the unfiltered list.
  const allUsers = useMemo(() => {
    const everyone = [...(usersRes?.data ?? []), ...nonStaffUsers];
    const scope = scopeUsersRes?.data;
    if (!scope) return [];
    if (!scope.restricted) return everyone;
    const ecnos = new Set(scope.ecnos), assignedEcnos = new Set(scope.assigned_ecnos);
    const logins = new Set(scope.login_ids), assignedLogins = new Set(scope.assigned_login_ids);
    return everyone.filter((u) =>
      isNonStaffUserId(u.nt_sign_up_sno)
        ? logins.has(u.login_id ?? "") || !assignedLogins.has(u.login_id ?? "")
        : ecnos.has(u.ecno) || !assignedEcnos.has(u.ecno)
    );
  }, [usersRes, nonStaffUsers, scopeUsersRes]);
  const allCompanies   = hierarchyRes?.data?.companies ?? [];
  const allScreens     = screensRes?.data            ?? [];
  const permDetails    = permDetailsRes?.data        ?? [];
  const existingPermData = existingPermRes?.decrypted ?? existingPermRes;

  // ── Socket: real-time listeners ────────────────────────────────────────────
  useEffect(() => {
    setIsLive(socket.connected);
    const onConnect    = () => setIsLive(true);
    const onDisconnect = () => setIsLive(false);

    // New user registered → refresh dropdown
    const onUserNew = (data: { ename?: string; ecno?: string }) => {
      setUserListRefreshKey((k) => k + 1);
      toast.info(`New user registered: ${data.ename ?? data.ecno ?? "unknown"}`, {
        icon: <UserPlus className="h-4 w-4" />,
      });
    };

    // Another admin saved permissions → refresh if viewing the same user
    const onAdminPermsUpdated = (data: { user_id?: string; user_ecno?: string }) => {
      if (data.user_id && data.user_id === selectedUserRef.current) {
        setPermRefreshKey((k) => k + 1);
        toast.warning("Permissions updated by another admin — refreshing…", {
          icon: <RefreshCw className="h-4 w-4" />,
        });
      }
      if (data.user_ecno) {
        setFlashUserEcno(data.user_ecno);
        setTimeout(() => setFlashUserEcno(null), 4000);
      }
    };

    socket.on("connect",                        onConnect);
    socket.on("disconnect",                     onDisconnect);
    socket.on(SOCKET_USER_NEW,                  onUserNew);
    socket.on(SOCKET_ADMIN_PERMISSIONS_UPDATED, onAdminPermsUpdated);
    return () => {
      socket.off("connect",                        onConnect);
      socket.off("disconnect",                     onDisconnect);
      socket.off(SOCKET_USER_NEW,                  onUserNew);
      socket.off(SOCKET_ADMIN_PERMISSIONS_UPDATED, onAdminPermsUpdated);
    };
  }, []); // stable — refs handle stale-closure for selectedUser

  // ── Build groups/base-permissions when screen list loads ───────────────────
  useEffect(() => {
    if (!allScreens.length) return;
    const { groups: g, permissions: p } = buildFromScreens(allScreens);
    if (!isEqual(groups, g)) setGroups(g);
    if (Object.keys(permissions).length === 0) {
      setPermissions(p);
      setOriginalPermissions(p);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allScreens]);

  // ── Reset when selected user changes ──────────────────────────────────────
  useEffect(() => {
    setSelectedCompanies([]);
    setSelectedDivisions([]);
    setSelectedBranches([]);
    setSelectedDepartments([]);
    setCopyFromUserId("");
    setOriginalCompanies([]);
    setOriginalDivisions([]);
    setOriginalBranches([]);
    setOriginalDepartments([]);
    const base = buildFromScreens(allScreens).permissions;
    setPermissions(base);
    setOriginalPermissions(base);
    const user = allUsers.find((u) => u.nt_sign_up_sno == selectedUser);
    console.log(user)
    setSelectedUserEcno(user?.ecno ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUser]);

  // ── Merge saved permissions when they arrive ───────────────────────────────
  useEffect(() => {
    if (!allScreens.length) return;

    const base = buildFromScreens(allScreens).permissions;

    restoringFromExisting.current = true;
    const baseCompanies   = (existingPermData?.companies ?? []).map(String);
    const baseDivisions   = (existingPermData?.divisions ?? []).map(String);
    const baseBranches    = (existingPermData?.branches ?? []).map(String);
    const baseDepartments = (existingPermData?.departments ?? []).map(String);
    setSelectedCompanies(baseCompanies);
    setSelectedDivisions(baseDivisions);
    setSelectedBranches(baseBranches);
    setSelectedDepartments(baseDepartments);
    setOriginalCompanies(baseCompanies);
    setOriginalDivisions(baseDivisions);
    setOriginalBranches(baseBranches);
    setOriginalDepartments(baseDepartments);

    if (!existingPermData?.permissions || Object.keys(existingPermData.permissions).length === 0) {
      // No existing permissions found → blank slate
      setPermissions(base);
      setOriginalPermissions(base);
      return;
    }

    // Merge saved permissions ON TOP of the blank base
    const merged: Permissions = { ...base };
    for (const [screen, perms] of Object.entries(existingPermData.permissions)) {
      merged[screen] = { ...(merged[screen] ?? {}), ...perms };
    }

    setPermissions(merged);
    setOriginalPermissions(JSON.parse(JSON.stringify(merged))); // deep-clone as baseline

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingPermRes]);

  // ── Apply a "Copy access from…" pick once its data arrives ─────────────────
  // Deliberately leaves originalPermissions/baseline untouched, so the copied
  // scope + permissions show up as pending changes the admin still has to Save.
  useEffect(() => {
    if (!copyFromUserId || !copySourceRes) return;
    const src = (copySourceRes as ExistingPermResponse)?.decrypted ?? copySourceRes;

    if (!src?.exists) {
      toast.error("That user has no saved access to copy.");
      setCopyFromUserId("");
      return;
    }

    restoringFromExisting.current = true;
    setSelectedCompanies((src.companies ?? []).map(String));
    setSelectedDivisions((src.divisions ?? []).map(String));
    setSelectedBranches((src.branches ?? []).map(String));
    setSelectedDepartments((src.departments ?? []).map(String));

    const base = buildFromScreens(allScreens).permissions;
    const merged: Permissions = { ...base };
    for (const [screen, perms] of Object.entries(src.permissions ?? {})) {
      merged[screen] = { ...(merged[screen] ?? {}), ...perms };
    }
    setPermissions(merged);

    const sourceName = allUsers.find((u) => String(u.nt_sign_up_sno) === String(copyFromUserId))?.ename ?? "user";
    toast.success(`Copied access from ${sourceName} — review and Save to apply.`);
    setCopyFromUserId("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copySourceRes]);

  // ── Cascade: prune stale divisions / branches when parents deselected ──────
  useEffect(() => {
    if (!selectedCompanies.length) return;
    if (restoringFromExisting.current) { restoringFromExisting.current = false; return; }
    const valid = new Set(availableDivisions().map((d) => String(d.div_sno)));
    setSelectedDivisions((p) => p.filter((id) => valid.has(String(id))));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanies]);

  useEffect(() => {
    if (!selectedDivisions.length) return;
    if (restoringFromExisting.current) return;
    const valid = new Set(availableBranches().map((b) => String(b.brn_sno)));
    setSelectedBranches((p) => p.filter((id) => valid.has(String(id))));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDivisions]);

  useEffect(() => {
    if (!selectedBranches.length) return;
    if (restoringFromExisting.current) { restoringFromExisting.current = false; return; }
    const valid = new Set(departmentOptions.map((d) => String(d.value)));
    setSelectedDepartments((p) => p.filter((id) => valid.has(String(id))));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranches]);

  // ── Permission description map ─────────────────────────────────────────────
  useEffect(() => {
    if (!permDetails.length) return;
    const m: Record<number, string> = {};
    permDetails.forEach((p) => { m[p.permission_id] = p.permission_description; });
    setPermissionMap(m);
  }, [permDetails]);

  // ── Hierarchy helpers ──────────────────────────────────────────────────────
  const availableDivisions = (): Division[] => {
    return selectedCompanies.flatMap(
      (id) => allCompanies.find((c) => String(c.com_sno) === String(id))?.divisions ?? []
    );
  };

  const availableBranches = (): Branch[] => {
    const allDivs = allCompanies.flatMap((c) => c.divisions);
    return selectedDivisions.flatMap(
      (id) => allDivs.find((d) => String(d.div_sno) === String(id))?.branches ?? []
    );
  };

  // ── Toggle helpers ─────────────────────────────────────────────────────────
  const togglePerm = useCallback((screen: string, permissionId: number) =>
    setPermissions((curr) => ({
      ...curr,
      [screen]: { ...(curr[screen] ?? {}), [permissionId]: !curr[screen]?.[permissionId] },
    })), []);

  const permChecked = useCallback(
    (screen: string, permissionId: number) => !!permissions?.[screen]?.[permissionId],
    [permissions]
  );

  // Per-row "select all" — sets every permission on one screen to the same value in one go
  // (bulk-set, not a loop of individual toggles, so mixed pre-existing states resolve cleanly).
  const setRowPermissions = useCallback((screen: string, enabled: boolean) => {
    setPermissions((curr) => ({
      ...curr,
      [screen]: Object.fromEntries(permDetails.map((p) => [p.permission_id, enabled])),
    }));
  }, [permDetails]);

  // ── Payload builders ───────────────────────────────────────────────────────
  const buildHierarchyPayload = useCallback(() => {
    const coms  = selectedCompanies;
    const divs  = selectedDivisions;
    const brs   = selectedBranches;
    const depts = selectedDepartments;
    const allDivs = allCompanies.flatMap((c) => c.divisions);
    const allBrs  = allDivs.flatMap((d) => d.branches);

    return {
      hierarchy: [
        ...coms.map((id) => ({ com_sno: id, div_sno: null, brn_sno: null, dept_sno: null })),
        ...divs.map((id) => {
          const com = allCompanies.find((c) => c.divisions.some((d) => String(d.div_sno) === String(id)));
          return { com_sno: com?.com_sno ?? null, div_sno: id, brn_sno: null, dept_sno: null };
        }),
        ...brs.map((id) => {
          const div = allDivs.find((d) => d.branches.some((b) => String(b.brn_sno) === String(id)));
          const com = allCompanies.find((c) => c.divisions.some((d) => d.branches.some((b) => String(b.brn_sno) === String(id))));
          return { com_sno: com?.com_sno ?? null, div_sno: div?.div_sno ?? null, brn_sno: id, dept_sno: null };
        }),
        ...depts.map((id) => {
          const dept = allDeptRecords.find((d) => String(d.value) === String(id));
          const brn  = dept?.brn_sno ?? null;
          const div  = brn != null ? allDivs.find((d) => d.branches.some((b) => String(b.brn_sno) === String(brn))) : undefined;
          const com  = brn != null ? allCompanies.find((c) => c.divisions.some((d) => d.branches.some((b) => String(b.brn_sno) === String(brn)))) : undefined;
          return { com_sno: com?.com_sno ?? null, div_sno: div?.div_sno ?? null, brn_sno: brn, dept_sno: id };
        }),
      ],
    };
  }, [allCompanies, selectedCompanies, selectedDivisions, selectedBranches, selectedDepartments, allDeptRecords]);

  const buildPermissionsPayload = useCallback(() => {
    const nameToId = new Map<string, number>(allScreens.map((s) => [s.screen_name, s.screen_id]));
    return Object.entries(permissions)
      .map(([name, perms]) => {
        const id = nameToId.get(name);
        if (!id) return null;
        const enabled = Object.entries(perms).filter(([, v]) => v).map(([k]) => Number(k));
        return enabled.length ? { screen_id: id, permissions: enabled } : null;
      })
      .filter(Boolean) as { screen_id: number; permissions: number[] }[];
  }, [allScreens, permissions]);

  // ── Reset ──────────────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    setSelectedUser("");
    setSelectedUserEcno("");
    setSelectedCompanies([]);
    setSelectedDivisions([]);
    setSelectedBranches([]);
    setSelectedDepartments([]);
    setOriginalCompanies([]);
    setOriginalDivisions([]);
    setOriginalBranches([]);
    setOriginalDepartments([]);
    const base = buildFromScreens(allScreens).permissions;
    setPermissions(base);
    setOriginalPermissions(base);
  }, [allScreens]);

  const handleDiscardChanges = useCallback(() => {
    setPermissions(JSON.parse(JSON.stringify(originalPermissions)));
    restoringFromExisting.current = true;
    setSelectedCompanies(originalCompanies);
    setSelectedDivisions(originalDivisions);
    setSelectedBranches(originalBranches);
    setSelectedDepartments(originalDepartments);
  }, [originalPermissions, originalCompanies, originalDivisions, originalBranches, originalDepartments]);

  // ── Save (create on first assignment, update once a record already exists) ─
  const handleSave = useCallback(async () => {
    if (!selectedUser) { toast.error("Select a user first."); return; }
    setSaving(true);
    try {
      const payload = isNonStaffUserId(selectedUser)
        ? {
            login_id: rawUserId(selectedUser),
            ...buildHierarchyPayload(),
            screens: buildPermissionsPayload(),
          }
        : {
            user_id:   selectedUser,
            user_ecno: selectedUserEcno,
            ...buildHierarchyPayload(),
            screens: buildPermissionsPayload(),
          };

      const recordExists = !!existingPermData?.exists;
      const res: any = recordExists
        ? await updateData(
            apiUpdateUserPermissionsJson,
            `${rawUserId(selectedUser)}${identityQuery(selectedUser)}`,
            payload
          )
        : await postData(apiSaveUserPermissionsJson, payload);

      if (res?.success) {
        // Update baseline so diff resets to 0 after save
        setOriginalPermissions(JSON.parse(JSON.stringify(permissions)));
        setOriginalCompanies(selectedCompanies);
        setOriginalDivisions(selectedDivisions);
        setOriginalBranches(selectedBranches);
        setOriginalDepartments(selectedDepartments);
        setPermRefreshKey((k) => k + 1);
        toast.success("Saved — permissions pushed to user instantly via WebSocket.");
      } else {
        toast.error(res?.error || "Failed to save permissions.");
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Error saving permissions."));
    } finally {
      setSaving(false);
    }
  }, [
    selectedUser, selectedUserEcno, existingPermData,
    buildHierarchyPayload, buildPermissionsPayload,
    postData, updateData, permissions,
    selectedCompanies, selectedDivisions, selectedBranches, selectedDepartments,
  ]);

  // ── Delete (revoke) — removes the user's saved hierarchy + screen permissions record ──
  const handleDelete = useCallback(async () => {
    if (!selectedUser) return;
    setDeleting(true);
    try {
      const res: any = await deleteData(
        `${apiDeleteUserPermissionsJson}/${rawUserId(selectedUser)}${identityQuery(selectedUser)}`
      );
      if (res?.success) {
        const base = buildFromScreens(allScreens).permissions;
        setPermissions(base);
        setOriginalPermissions(base);
        setSelectedCompanies([]);
        setSelectedDivisions([]);
        setSelectedBranches([]);
        setSelectedDepartments([]);
        setOriginalCompanies([]);
        setOriginalDivisions([]);
        setOriginalBranches([]);
        setOriginalDepartments([]);
        setPermRefreshKey((k) => k + 1);
        toast.success("Permissions revoked for this user.");
      } else {
        toast.error(res?.error || "Failed to delete permissions.");
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Error deleting permissions."));
    } finally {
      setDeleting(false);
    }
  }, [selectedUser, deleteData, allScreens]);

  // ── Derived values ─────────────────────────────────────────────────────────
  const { added, removed } = useMemo(
    () => diffPermissions(originalPermissions, permissions),
    [originalPermissions, permissions]
  );

  // Order-independent array comparison — used so re-selecting the same scope in a
  // different click order doesn't falsely report a change.
  const scopeChanged = useMemo(() => {
    const differs = (a: string[], b: string[]) => {
      if (a.length !== b.length) return true;
      const sortedA = [...a].sort();
      const sortedB = [...b].sort();
      return sortedA.some((v, i) => v !== sortedB[i]);
    };
    return (
      differs(selectedCompanies, originalCompanies) ||
      differs(selectedDivisions, originalDivisions) ||
      differs(selectedBranches, originalBranches) ||
      differs(selectedDepartments, originalDepartments)
    );
  }, [
    selectedCompanies, selectedDivisions, selectedBranches, selectedDepartments,
    originalCompanies, originalDivisions, originalBranches, originalDepartments,
  ]);

  const hasChanges = added > 0 || removed > 0 || scopeChanged;

  const enabledCount = useMemo(() => countEnabled(permissions), [permissions]);

  // ── Select-all (every screen × every permission) ──────────────────────────
  const allScreenNames = useMemo(
    () => Array.from(new Set(Object.values(groups).flat())),
    [groups]
  );
  const totalPossibleCells = allScreenNames.length * permDetails.length;
  const allSelected = totalPossibleCells > 0 && enabledCount === totalPossibleCells;
  const someSelected = enabledCount > 0 && !allSelected;

  const toggleSelectAll = useCallback(() => {
    const selectAll = !(totalPossibleCells > 0 && enabledCount === totalPossibleCells);
    setPermissions(() => {
      const next: Permissions = {};
      for (const screen of allScreenNames) {
        next[screen] = {};
        for (const { permission_id } of permDetails) {
          next[screen][permission_id] = selectAll;
        }
      }
      return next;
    });
  }, [allScreenNames, permDetails, enabledCount, totalPossibleCells]);

  const companyNames = useMemo(() => {
    return selectedCompanies
      .map((id) => allCompanies.find((c) => String(c.com_sno) === String(id))?.com_name)
      .filter(Boolean) as string[];
  }, [selectedCompanies, allCompanies]);

  const userOptions = useMemo(
    () => allUsers.map((u) => ({
      label: flashUserEcno === u.ecno
        ? `${u.ename} (${u.dept}) ✦`
        : `${u.ename} (${u.dept})`,
      value: u.nt_sign_up_sno,
    })),
    [allUsers, flashUserEcno]
  );

  const selectedUserName = useMemo(
    () => allUsers.find((u) => u.nt_sign_up_sno === selectedUser)?.ename ?? "",
    [allUsers, selectedUser]
  );

  // "Copy access from…" — same option list as the main user picker, minus whoever is
  // currently selected as the target (copying a user's access onto themselves is a no-op).
  const copyFromOptions = useMemo(
    () => userOptions.filter((u) => String(u.value) !== String(selectedUser)),
    [userOptions, selectedUser]
  );

  const showPermissions = !!selectedUser && Object.keys(groups).length > 0;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-full lg:h-full bg-muted/30">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <PageHeader
        icon={Shield}
        title="Role  Permissions"
        description="Changes reflect on the user's screen instantly"
      >
        <LiveBadge connected={isLive} />
      </PageHeader>

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden" style={{ minHeight: 0 }}>

        {/* ── LEFT PANEL: selection ─────────────────────────────────────── */}
        <div className="w-full lg:w-80 xl:w-96 flex-shrink-0 bg-background border-b lg:border-b-0 lg:border-r lg:overflow-y-auto">
          <div className="p-5 space-y-5">

            {/* User selector */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Select User</p>
              <CustomInputField
                field="user"
                label="User"
                type="select"
                options={userOptions}
                value={selectedUser}
                onChange={setSelectedUser}
                placeholder={usersLoading || nonStaffLoading ? "Loading users…" : "Choose a user…"}
              />
            </div>

            {/* Copy access from another user — one-shot: applies immediately, then clears */}
            {selectedUser && (
              <div>
                <CustomInputField
                  field="copyFromUser"
                  label="Copy access from…"
                  type="select"
                  options={copyFromOptions}
                  value={copyFromUserId}
                  onChange={setCopyFromUserId}
                  placeholder="Copy scope + permissions from another user"
                />
              </div>
            )}

            {/* Organisation scope */}
            {selectedUser && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Organisation Scope</p>
                <div className="space-y-3">
                  <CustomInputField
                    field="companies"
                    label="Companies"
                    type="multi-select"
                    options={allCompanies.map((c) => ({ label: c.com_name, value: String(c.com_sno) }))}
                    value={selectedCompanies}
                    onChange={setSelectedCompanies}
                  />
                  <CustomInputField
                    field="divisions"
                    label="Divisions"
                    type="multi-select"
                    options={availableDivisions().map((d) => ({ label: d.div_name, value: String(d.div_sno) }))}
                    value={selectedDivisions}
                    onChange={setSelectedDivisions}
                  />
                  <CustomInputField
                    field="branches"
                    label="Branches"
                    type="multi-select"
                    options={availableBranches().map((b) => ({ label: b.brn_name, value: String(b.brn_sno) }))}
                    value={selectedBranches}
                    onChange={setSelectedBranches}
                  />
                  <CustomInputField
                    field="departments"
                    label="Departments"
                    type="multi-select"
                    options={departmentOptions.map((d) => ({ label: d.label, value: String(d.value) }))}
                    value={selectedDepartments}
                    onChange={setSelectedDepartments}
                  />
                </div>
              </div>
            )}

            {/* Permission summary */}
            {selectedUser && !existingLoading && (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Current Roles</p>
                <Badge
                  variant={enabledCount > 0 ? "default" : "secondary"}
                  className="gap-1.5 px-3 py-1.5 text-sm font-normal w-full justify-center"
                >
                  <Shield className="h-3.5 w-3.5" />
                  {enabledCount} permission{enabledCount !== 1 ? "s" : ""} enabled
                </Badge>
                {companyNames.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Scope</p>
                    <p className="text-xs font-medium text-foreground">{companyNames.join(", ")}</p>
                  </div>
                )}
                {hasChanges && (
                  <div className="flex gap-2 flex-wrap">
                    {added   > 0 && <StatChip icon={<Plus  className="h-3 w-3" />} label="added"   value={added}   variant="add"    />}
                    {removed > 0 && <StatChip icon={<Minus className="h-3 w-3" />} label="removed" value={removed} variant="remove" />}
                  </div>
                )}
              </div>
            )}

            {selectedUser && existingLoading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading permissions…
              </div>
            )}

            {/* Action buttons */}
            {selectedUser && (
              <div className="space-y-2 pt-1">
                <Button
                  className="w-full gap-2"
                  onClick={handleSave}
                  disabled={saving || !hasChanges}
                >
                  {saving
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Save className="h-4 w-4" />
                  }
                  {saving
                    ? "Saving…"
                    : hasChanges
                      ? (added + removed) > 0
                        ? `Save ${added + removed} Change${added + removed !== 1 ? "s" : ""}`
                        : "Save Scope Changes"
                      : "No Changes"}
                </Button>
                {hasChanges && (
                  <Button
                    variant="outline"
                    className="w-full gap-2"
                    onClick={handleDiscardChanges}
                    disabled={saving}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Discard Changes
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="w-full text-muted-foreground text-sm"
                  onClick={handleReset}
                  disabled={saving}
                >
                  Clear Selection
                </Button>
                {existingPermData?.exists && (
                  <Button
                    variant="outline"
                    className="w-full gap-2 text-rose-600 hover:text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
                    onClick={handleDelete}
                    disabled={saving || deleting}
                  >
                    {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {deleting ? "Revoking…" : "Revoke All Permissions"}
                  </Button>
                )}
              </div>
            )}

          </div>
        </div>

        {/* ── RIGHT PANEL: permission matrix ───────────────────────────── */}
        <div className="flex-1 lg:overflow-y-auto">
          {!selectedUser ? (
            <div className="flex flex-col items-center justify-center h-full min-h-64 gap-4 text-muted-foreground">
              <div className="bg-muted rounded-full p-6">
                <Shield size={40} className="opacity-30" />
              </div>
              <div className="text-center">
                <p className="text-base font-medium text-foreground/60">Select a User</p>
                <p className="text-sm mt-1">Choose a user from the left panel to view and edit their permissions</p>
              </div>
            </div>
          ) : (
            <div className="p-5">
              {/* Section header */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Screen Permissions
                    {selectedUserName && (
                      <span className="ml-2 font-normal text-muted-foreground">— {selectedUserName}</span>
                    )}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Existing permissions are pre-checked. Uncheck to revoke.
                  </p>
                </div>
                {showPermissions && (
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground cursor-pointer select-none">
                      <Checkbox
                        checked={allSelected ? true : someSelected ? "indeterminate" : false}
                        onCheckedChange={toggleSelectAll}
                        className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                      />
                      Select All
                    </label>
                    {hasChanges && (
                      <>
                        {added   > 0 && <StatChip icon={<Plus  className="h-3 w-3" />} label="added"   value={added}   variant="add"    />}
                        {removed > 0 && <StatChip icon={<Minus className="h-3 w-3" />} label="removed" value={removed} variant="remove" />}
                        <Button size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-xs" onClick={handleDiscardChanges}>
                          <RotateCcw className="h-3 w-3" /> Discard
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {existingLoading ? (
                <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted-foreground">
                  <Loader2 className="h-8 w-8 animate-spin" />
                  <p className="text-sm">Loading existing permissions…</p>
                </div>
              ) : showPermissions ? (
                <PermissionTable
                  groups={groups}
                  permissions={permissions}
                  permChecked={permChecked}
                  togglePerm={togglePerm}
                  setRowPermissions={setRowPermissions}
                  permissionMap={permissionMap}
                  permissionDetails={permDetails}
                  handleSave={handleSave}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted-foreground">
                  <Shield className="h-10 w-10 opacity-30" />
                  <p className="text-sm">No screens found or still loading…</p>
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
