// Pure helpers for the Notification Schedules screen (notification-service sql/10_notification_schedules.sql): types, the form,
// validation and the plain-English descriptions. No React, so it is unit-tested directly.

export type NotificationType = "info" | "success" | "warning" | "error" | "pr" | "approval";
export type AudienceType = "ALL" | "SCREEN" | "USERS";

/** A schedule as returned by GET /api/notifications/schedules. */
export interface NotificationSchedule {
  id: number;
  name: string;
  title: string;
  message: string;
  type: NotificationType;
  /** "HH:mm", India time */
  run_time: string;
  /** ISO weekdays, 1 = Monday ... 7 = Sunday */
  days: number[];
  audience_type: AudienceType;
  audience_screen_id: number | null;
  audience_screen_name: string | null;
  audience_permission_id: number | null;
  audience_permission_name: string | null;
  audience_users: string[];
  send_push: boolean;
  is_active: boolean;
  last_run_date: string | null;
  last_run_at: string | null;
  last_recipient_count: number | null;
  /** how many people it would reach right now */
  recipient_count: number;
}

export interface ScheduleForm {
  id?: number;
  name: string;
  title: string;
  message: string;
  type: NotificationType;
  run_time: string;
  days: number[];
  audience_type: AudienceType;
  audience_screen_id: number | null;
  audience_permission_id: number | null;
  audience_users: string[];
  send_push: boolean;
  is_active: boolean;
}

export interface ScheduleLookups {
  screens: { screen_id: number; screen_name: string; comp: string; group_name: string | null }[];
  permissions: { permission_id: number; permission_name: string }[];
  users: { id: string; kind: "Staff" | "Non-staff"; detail: string | null; detail2: string | null }[];
}

export const DAYS = [
  { n: 1, short: "Mon", long: "Monday" },
  { n: 2, short: "Tue", long: "Tuesday" },
  { n: 3, short: "Wed", long: "Wednesday" },
  { n: 4, short: "Thu", long: "Thursday" },
  { n: 5, short: "Fri", long: "Friday" },
  { n: 6, short: "Sat", long: "Saturday" },
  { n: 7, short: "Sun", long: "Sunday" },
] as const;

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
export const WEEKDAYS = [1, 2, 3, 4, 5];

/** Same labels the bell uses for these types. */
export const TYPE_OPTIONS: { value: NotificationType; label: string }[] = [
  { value: "info", label: "Info" },
  { value: "warning", label: "Reminder" },
  { value: "error", label: "Alert" },
  { value: "success", label: "Success" },
  { value: "approval", label: "Approval" },
  { value: "pr", label: "Requisition" },
];

export const emptyForm = (): ScheduleForm => ({
  name: "",
  title: "",
  message: "",
  type: "info",
  run_time: "", // no default time: whoever creates the schedule chooses it (validateForm insists)
  days: [...EVERY_DAY],
  audience_type: "ALL",
  audience_screen_id: null,
  audience_permission_id: null,
  audience_users: [],
  send_push: true,
  is_active: true,
});

export const toForm = (s: NotificationSchedule): ScheduleForm => ({
  id: s.id,
  name: s.name,
  title: s.title,
  message: s.message,
  type: s.type,
  run_time: s.run_time,
  days: [...s.days],
  audience_type: s.audience_type,
  audience_screen_id: s.audience_screen_id,
  audience_permission_id: s.audience_permission_id,
  audience_users: [...s.audience_users],
  send_push: s.send_push,
  is_active: s.is_active,
});

/** The request body (the id travels in the URL). */
export const toPayload = (f: ScheduleForm) => ({
  name: f.name.trim(),
  title: f.title.trim(),
  message: f.message.trim(),
  type: f.type,
  run_time: f.run_time,
  days: [...f.days].sort((a, b) => a - b),
  audience_type: f.audience_type,
  audience_screen_id: f.audience_type === "SCREEN" ? f.audience_screen_id : null,
  audience_permission_id: f.audience_type === "SCREEN" ? f.audience_permission_id : null,
  audience_users: f.audience_type === "USERS" ? f.audience_users : [],
  send_push: f.send_push,
  is_active: f.is_active,
});

export type FormErrors = Partial<Record<"name" | "title" | "run_time" | "days" | "screen" | "users", string>>;

/** The same rules the database enforces, checked up front so the person sees them next to the field. */
export function validateForm(f: ScheduleForm): FormErrors {
  const errors: FormErrors = {};
  if (!f.name.trim()) errors.name = "Give the schedule a name.";
  if (!f.title.trim()) errors.title = "The notification needs a title.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.run_time)) errors.run_time = "Choose the time to send it.";
  if (f.days.length === 0) errors.days = "Pick at least one day.";
  if (f.audience_type === "SCREEN" && f.audience_screen_id == null) errors.screen = "Choose a screen.";
  if (f.audience_type === "USERS" && f.audience_users.length === 0) errors.users = "Pick at least one person.";
  return errors;
}

/** "23:00" -> "11:00 PM" */
export function formatTime12(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm ?? "");
  if (!m) return hhmm ?? "";
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** [1..7] -> "Every day"; [1..5] -> "Mon – Fri"; [6,7] -> "Sat & Sun"; otherwise "Mon, Wed, Fri". */
export function describeDays(days: number[]): string {
  const d = Array.from(new Set(days)).sort((a, b) => a - b);
  if (d.length === 7) return "Every day";
  if (d.length === 5 && d.join() === WEEKDAYS.join()) return "Mon – Fri";
  if (d.length === 2 && d.join() === "6,7") return "Sat & Sun";
  return d.map((n) => DAYS.find((x) => x.n === n)?.short ?? "?").join(", ") || "No days";
}

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export function describeAudience(s: NotificationSchedule): string {
  if (s.audience_type === "ALL") return `Everyone — ${people(s.recipient_count)}`;
  if (s.audience_type === "USERS") return `${people(s.audience_users.length)} picked by name`;
  const screen = s.audience_screen_name ?? "a screen";
  const perm = s.audience_permission_name;
  return `${perm ? `Everyone with ${perm} permission on` : "Everyone with access to"} ${screen} — ${people(s.recipient_count)}`;
}

const SHORT_DATE: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" };

/** "11 Nov 2026", the way the database fills {date}. */
export const formatDay = (d: Date) => d.toLocaleDateString("en-IN", SHORT_DATE);

/** A "YYYY-MM-DD" from the API -> "10 Nov 2026" (no time-zone shift). */
function dayFromIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return formatDay(new Date(y, m - 1, d));
}

export function describeLastRun(s: NotificationSchedule): string {
  if (!s.last_run_date || s.last_run_at == null) return "Not sent yet";
  return `Last sent ${dayFromIso(s.last_run_date)}${s.last_recipient_count != null ? ` to ${people(s.last_recipient_count)}` : ""}`;
}

/** Fills {date} the same way the database does, so the preview in the dialog is what people will read. */
export const fillDate = (text: string, when: Date = new Date()) => text.replace(/\{date\}/g, formatDay(when));
