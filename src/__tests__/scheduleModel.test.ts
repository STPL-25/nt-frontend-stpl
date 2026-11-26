import { describe, it, expect } from "vitest";
import {
  describeAudience, describeDays, describeLastRun, emptyForm, fillDate, formatTime12, toForm, toPayload, validateForm,
  type NotificationSchedule,
} from "@/Application/NotificationSchedules/scheduleModel";

const SCHEDULE: NotificationSchedule = {
  id: 7, name: "Daily 11 PM", title: "Daily - {date}", message: "Check {date}", type: "info", run_time: "23:00", days: [1, 2, 3, 4, 5, 6, 7],
  audience_type: "ALL", audience_screen_id: null, audience_screen_name: null, audience_permission_id: null, audience_permission_name: null,
  audience_users: [], send_push: true, is_active: true, last_run_date: null, last_run_at: null, last_recipient_count: null, recipient_count: 15,
};

describe("formatTime12", () => {
  it("shows 24-hour times the way people say them", () => {
    expect(formatTime12("23:00")).toBe("11:00 PM");
    expect(formatTime12("00:05")).toBe("12:05 AM");
    expect(formatTime12("12:00")).toBe("12:00 PM");
    expect(formatTime12("09:30")).toBe("9:30 AM");
    expect(formatTime12("junk")).toBe("junk");
  });
});

describe("describeDays", () => {
  it("names the common patterns and lists the rest", () => {
    expect(describeDays([1, 2, 3, 4, 5, 6, 7])).toBe("Every day");
    expect(describeDays([5, 4, 3, 2, 1])).toBe("Mon – Fri");
    expect(describeDays([7, 6])).toBe("Sat & Sun");
    expect(describeDays([1, 3, 5])).toBe("Mon, Wed, Fri");
    expect(describeDays([])).toBe("No days");
  });
});

describe("describeAudience", () => {
  it("says who gets it, with the live head-count", () => {
    expect(describeAudience(SCHEDULE)).toBe("Everyone — 15 people");
    expect(describeAudience({ ...SCHEDULE, audience_type: "USERS", audience_users: ["A"] })).toBe("1 person picked by name");
    expect(describeAudience({ ...SCHEDULE, audience_type: "SCREEN", audience_screen_name: "PO Approval Screen", recipient_count: 3 }))
      .toBe("Everyone with access to PO Approval Screen — 3 people");
    expect(describeAudience({ ...SCHEDULE, audience_type: "SCREEN", audience_screen_name: "PO Approval Screen", audience_permission_name: "Approve", recipient_count: 1 }))
      .toBe("Everyone with Approve permission on PO Approval Screen — 1 person");
  });
});

describe("describeLastRun", () => {
  it("is 'Not sent yet' until it has really sent (a 'skip today' marker has a date but no send time)", () => {
    expect(describeLastRun(SCHEDULE)).toBe("Not sent yet");
    expect(describeLastRun({ ...SCHEDULE, last_run_date: "2026-11-11", last_run_at: null })).toBe("Not sent yet");
  });
  it("reports the day and how many people", () => {
    expect(describeLastRun({ ...SCHEDULE, last_run_date: "2026-11-10", last_run_at: "2026-11-10T23:00:01.000", last_recipient_count: 15 })).toBe("Last sent 10 Nov 2026 to 15 people");
    expect(describeLastRun({ ...SCHEDULE, last_run_date: "2026-11-10", last_run_at: "2026-11-10T23:00:01.000", last_recipient_count: 1 })).toBe("Last sent 10 Nov 2026 to 1 person");
  });
});

describe("fillDate", () => {
  it("replaces every {date} the way the database does", () => {
    expect(fillDate("Daily - {date} / {date}", new Date(2026, 10, 11))).toBe("Daily - 11 Nov 2026 / 11 Nov 2026");
    expect(fillDate("no placeholder")).toBe("no placeholder");
  });
});

describe("form <-> API", () => {
  it("a new form has NO default time (the person chooses it); the rest starts as every day, to everyone, browser alert on", () => {
    const f = emptyForm();
    expect(f).toMatchObject({ run_time: "", audience_type: "ALL", send_push: true, is_active: true });
    expect(f.days).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(validateForm({ ...f, name: "N", title: "T" }).run_time).toBeTruthy();
  });

  it("toForm copies, and toPayload only sends the fields that belong to the audience", () => {
    const f = toForm({ ...SCHEDULE, audience_type: "SCREEN", audience_screen_id: 33, audience_permission_id: 7, audience_users: ["X"] });
    expect(f.id).toBe(7);
    const p = toPayload({ ...f, name: "  N  ", title: " T ", days: [3, 1] });
    expect(p).toMatchObject({ name: "N", title: "T", days: [1, 3], audience_type: "SCREEN", audience_screen_id: 33, audience_permission_id: 7, audience_users: [] });
    const u = toPayload({ ...f, audience_type: "USERS", audience_users: ["KTM1148"] });
    expect(u).toMatchObject({ audience_screen_id: null, audience_permission_id: null, audience_users: ["KTM1148"] });
    const all = toPayload({ ...f, audience_type: "ALL" });
    expect(all).toMatchObject({ audience_screen_id: null, audience_users: [] });
    expect("id" in p).toBe(false);
  });
});

describe("validateForm", () => {
  const ok = { ...emptyForm(), name: "N", title: "T", run_time: "23:00" };
  it("accepts a complete form", () => expect(validateForm(ok)).toEqual({}));
  it("flags each missing piece next to its field", () => {
    expect(validateForm({ ...ok, name: " " }).name).toBeTruthy();
    expect(validateForm({ ...ok, title: "" }).title).toBeTruthy();
    expect(validateForm({ ...ok, run_time: "" }).run_time).toBeTruthy();
    expect(validateForm({ ...ok, run_time: "25:00" }).run_time).toBeTruthy();
    expect(validateForm({ ...ok, days: [] }).days).toBeTruthy();
    expect(validateForm({ ...ok, audience_type: "SCREEN" }).screen).toBeTruthy();
    expect(validateForm({ ...ok, audience_type: "SCREEN", audience_screen_id: 33 }).screen).toBeUndefined();
    expect(validateForm({ ...ok, audience_type: "USERS" }).users).toBeTruthy();
    expect(validateForm({ ...ok, audience_type: "USERS", audience_users: ["A"] }).users).toBeUndefined();
  });
});
