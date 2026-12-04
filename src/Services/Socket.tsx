import io from 'socket.io-client';

const baseUrl = import.meta.env.VITE_API_URL || "";

// autoConnect: false — the socket must not connect at module load time because
// there is no JWT token yet.  useAppState watches decryptedData and calls
// socket.auth = { token } + socket.connect() once the user has authenticated.
export const socket = io(baseUrl, {
  autoConnect: false,
  withCredentials: true,
});

// ── Socket lifecycle events ───────────────────────────────────────────────────
export const SOCKET_CONNECT = "connect";
export const SOCKET_DISCONNECT = "disconnect";
export const SOCKET_CONNECT_ERROR = "connect_error";
export const SOCKET_RECONNECT_ATTEMPT = "reconnect_attempt";
export const SOCKET_RECONNECT = "reconnect";
export const SOCKET_RECONNECT_FAILED = "reconnect_failed";

// ── Connection diagnostics ───────────────────────────────────────────────────
// A socket that never connects is otherwise completely silent — nothing in the
// UI changes, real-time updates just stop arriving. These listeners make the
// failure visible in the browser console (and in production, where the usual
// culprits are CORS/cookie or proxy misconfiguration rather than app code).
socket.on(SOCKET_CONNECT, () => {
  console.info(`[socket] connected to ${baseUrl || window.location.origin} (${socket.id})`);
});

socket.on(SOCKET_CONNECT_ERROR, (err: Error) => {
  console.error(
    `[socket] connect_error → ${err.message}`,
    { url: baseUrl || window.location.origin, transport: socket.io.engine?.transport?.name }
  );
});

socket.on(SOCKET_DISCONNECT, (reason: string) => {
  console.warn(`[socket] disconnected → ${reason}`);
});

socket.io.on(SOCKET_RECONNECT_ATTEMPT, (attempt: number) => {
  console.info(`[socket] reconnect attempt ${attempt}`);
});

socket.io.on(SOCKET_RECONNECT_FAILED, () => {
  console.error("[socket] reconnection gave up — real-time updates are off until reload");
});

// ── Room events ───────────────────────────────────────────────────────────────
export const SOCKET_JOIN_COMPANY = "join-company";
export const SOCKET_LEAVE_COMPANY = "leave-company";
export const SOCKET_JOIN_PR_SCOPE = "join-pr-scope";
export const SOCKET_LEAVE_PR_SCOPE = "leave-pr-scope";
export const SOCKET_JOIN_PR_APPROVAL = "join-pr-approval";
export const SOCKET_LEAVE_PR_APPROVAL = "leave-pr-approval";
export const SOCKET_JOIN_PO_APPROVAL = "join-po-approval";
export const SOCKET_LEAVE_PO_APPROVAL = "leave-po-approval";

// ── PR approval real-time events ─────────────────────────────────────────────
export const SOCKET_PR_APPROVAL_UPDATED = "pr:approval:updated";

// ── PO approval real-time events ─────────────────────────────────────────────
export const SOCKET_PO_APPROVAL_UPDATED = "po:approval:updated";

// ── PR Tracking room + real-time events (one requester's full PR journey) ────
export const SOCKET_JOIN_PR_TRACK  = "join-pr-track";
export const SOCKET_LEAVE_PR_TRACK = "leave-pr-track";
export const SOCKET_PR_TRACK_UPDATED = "pr:track:updated";

// ── KYC room + real-time events ───────────────────────────────────────────────
export const SOCKET_JOIN_KYC_APPROVAL    = "join-kyc-approval";
export const SOCKET_LEAVE_KYC_APPROVAL   = "leave-kyc-approval";
export const SOCKET_KYC_SUBMITTED        = "kyc:submitted";
export const SOCKET_KYC_APPROVAL_UPDATED = "kyc:approval:updated";

// ── Service Agreement room + real-time events ─────────────────────────────────
export const SOCKET_JOIN_SERVICE_AGREEMENT_APPROVAL    = "join-service-agreement-approval";
export const SOCKET_LEAVE_SERVICE_AGREEMENT_APPROVAL   = "leave-service-agreement-approval";
export const SOCKET_SERVICE_AGREEMENT_APPROVAL_UPDATED = "service_agreement:approval:updated";
export const SOCKET_JOIN_SPECIAL_AGREEMENT_APPROVAL    = "join-special-agreement-approval";
export const SOCKET_LEAVE_SPECIAL_AGREEMENT_APPROVAL   = "leave-special-agreement-approval";
export const SOCKET_SPECIAL_AGREEMENT_APPROVAL_UPDATED = "special_agreement:approval:updated";

export const SOCKET_JOIN_SERVICE_PO_APPROVAL    = "join-service-po-approval";
export const SOCKET_LEAVE_SERVICE_PO_APPROVAL   = "leave-service-po-approval";
export const SOCKET_SERVICE_PO_APPROVAL_UPDATED = "service_po:approval:updated";

export const SOCKET_JOIN_SERVICE_GRN    = "join-service-grn";
export const SOCKET_LEAVE_SERVICE_GRN   = "leave-service-grn";
export const SOCKET_SERVICE_GRN_UPDATED = "service_grn:updated";


// ── Service Vendor KYC room + real-time events ────────────────────────────────
export const SOCKET_JOIN_SERVICE_VENDOR_KYC_APPROVAL    = "join-service-vendor-kyc-approval";
export const SOCKET_LEAVE_SERVICE_VENDOR_KYC_APPROVAL   = "leave-service-vendor-kyc-approval";
export const SOCKET_SERVICE_VENDOR_KYC_APPROVAL_UPDATED = "service_vendor_kyc:approval:updated";

// ── PR draft real-time events ─────────────────────────────────────────────────
export const SOCKET_PR_DRAFT_NEW = "pr:draft:new";
export const SOCKET_PR_DRAFT_UPDATED = "pr:draft:updated";
export const SOCKET_PR_DRAFT_DELETED = "pr:draft:deleted";
export const SOCKET_PR_DRAFT_SUBMITTED = "pr:draft:submitted";
export const SOCKET_PR_DRAFT_ALL_SUBMITTED = "pr:draft:all_submitted";

// ── Master data events ────────────────────────────────────────────────────────
export const SOCKET_MASTER_UPDATED = "master:updated";

// ── Notification events ───────────────────────────────────────────────────────
export const SOCKET_NOTIFICATION_NEW = "notification:new";

// ── Purchase Team room + real-time events ─────────────────────────────────────
export const SOCKET_JOIN_PURCHASE_TEAM  = "join-purchase-team";
export const SOCKET_LEAVE_PURCHASE_TEAM = "leave-purchase-team";
export const SOCKET_PT_SPLIT_UPDATED    = "pt:split:updated";

// ── GRN / Gate Entry room + real-time events ──────────────────────────────────
export const SOCKET_JOIN_GRN  = "join-grn";
export const SOCKET_LEAVE_GRN = "leave-grn";
export const SOCKET_PO_FAMILY_CHANGED = "po_family:changed";   // a PO was merged / split / given a child PO (grn-service sql/102)
export const SOCKET_GRN_CREATED             = "grn:created";
export const SOCKET_GRN_DRAFT_NEW           = "grn:draft:new";
export const SOCKET_GRN_DRAFT_UPDATED       = "grn:draft:updated";
export const SOCKET_GRN_DRAFT_DELETED       = "grn:draft:deleted";
export const SOCKET_GRN_DRAFT_SUBMITTED     = "grn:draft:submitted";
export const SOCKET_GATE_ENTRY_CREATED        = "gate_entry:created";
export const SOCKET_GATE_ENTRY_UPDATED        = "gate_entry:updated";
export const SOCKET_GATE_ENTRY_STATUS_UPDATED = "gate_entry:status_updated";
export const SOCKET_DEBIT_NOTE_CREATED         = "debit_note:created";
export const SOCKET_GRN_EXCESS_DECIDED         = "grn:excess_decided";
export const SOCKET_GRN_APPROVAL_DECIDED       = "grn:approval_decided";

// ── Payment room + real-time events ───────────────────────────────────────────
// join-payment puts the socket in the payment:live:com:… rooms of the user's own hierarchy
// (needs view permission on the Payment screen). Rooms belong to one connection, so re-join on reconnect.
export const SOCKET_JOIN_PAYMENT     = "join-payment";
export const SOCKET_LEAVE_PAYMENT    = "leave-payment";
export const SOCKET_PAYMENT_RELEASED = "payment:released";
// a payment was saved / approved / rejected / cancelled / paid in a run: the approval screen and the Payment Run refresh
export const SOCKET_PAYMENT_UPDATED  = "payment:updated";

// ── Inventory room + real-time events ─────────────────────────────────────────
export const SOCKET_JOIN_INVENTORY  = "join-inventory";
export const SOCKET_LEAVE_INVENTORY = "leave-inventory";
export const SOCKET_INVENTORY_UPDATED = "inventory:updated";
// Stock requests share the inventory room (issuing changes stock)
export const SOCKET_STOCK_REQUEST_UPDATED = "stockrequest:updated";
// Asset Management (return / service requests) also rides the inventory room
export const SOCKET_ASSET_UPDATED = "asset:updated";

// ── User / permission events ──────────────────────────────────────────────────
export const SOCKET_PERMISSIONS_UPDATED          = "permissions:updated";
export const SOCKET_USER_NEW                     = "user:new";
export const SOCKET_ADMIN_PERMISSIONS_UPDATED    = "admin:permissions:updated";
