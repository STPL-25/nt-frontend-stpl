import React from "react";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";

vi.mock("axios");
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const perms = vi.hoisted(() => ({ create: true, edit: true, delete: true }));
vi.mock("@/globalState/hooks/usePermissions", () => ({
  usePermissions: () => ({
    canCreate: () => perms.create,
    canEdit: () => perms.edit,
    canDelete: () => perms.delete,
    canView: () => true,
  }),
}));

import NotificationSchedulesPage from "@/Application/NotificationSchedules/NotificationSchedulesPage";

// jsdom has no ResizeObserver; Radix's Switch (react-use-size) needs one.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const SCHEDULE = {
  id: 7, name: "Daily 11 PM reminder", title: "Daily reminder - {date}", message: "Please check your pending items.", type: "info",
  run_time: "23:00", days: [1, 2, 3, 4, 5, 6, 7], audience_type: "ALL", audience_screen_id: null, audience_screen_name: null,
  audience_permission_id: null, audience_permission_name: null, audience_users: [], send_push: true, is_active: false,
  last_run_date: null, last_run_at: null, last_recipient_count: null, recipient_count: 15,
};
const LOOKUPS = {
  screens: [
    { screen_id: 33, screen_name: "Payment Page", comp: "PaymentPage", group_name: "Accounts and Payment" },
    { screen_id: 28, screen_name: "PO Approval Screen", comp: "POApprovalScreen", group_name: "Quotation" },
  ],
  permissions: [{ permission_id: 2, permission_name: "View" }, { permission_id: 7, permission_name: "Approve" }],
  users: [
    { id: "KTM1148", kind: "Staff", detail: "IT", detail2: "KTM-HO" },
    { id: "SNV11097", kind: "Staff", detail: "STORE INCHARGE", detail2: "AVN" },
    { id: "ED001", kind: "Non-staff", detail: "Eswar", detail2: null },
  ],
};

let schedules: any[];
const posted = () => vi.mocked(axios.post).mock.calls;

beforeEach(() => {
  vi.clearAllMocks();
  perms.create = perms.edit = perms.delete = true;
  schedules = [SCHEDULE];
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    if (url.endsWith("/schedules/lookups")) return { data: { success: true, data: LOOKUPS } };
    return { data: { success: true, data: schedules } };
  });
  vi.mocked(axios.post).mockResolvedValue({ data: { success: true, data: SCHEDULE, sent: 1 } });
  vi.mocked(axios.put).mockResolvedValue({ data: { success: true, data: SCHEDULE } });
  vi.mocked(axios.patch).mockResolvedValue({ data: { success: true } });
  vi.mocked(axios.delete).mockResolvedValue({ data: { success: true } });
});

const renderPage = async () => {
  render(<NotificationSchedulesPage />);
  await waitFor(() => expect(vi.mocked(axios.get)).toHaveBeenCalled());
};

describe("list", () => {
  it("shows each schedule as a card: time, days, what it says, who gets it, whether it is paused", async () => {
    await renderPage();
    const card = await screen.findByTestId("schedule-card");
    expect(within(card).getByText("Daily 11 PM reminder")).toBeInTheDocument();
    expect(within(card).getByTestId("schedule-time")).toHaveTextContent("11:00 PM");
    expect(within(card).getByText("Every day")).toBeInTheDocument();
    expect(within(card).getByText("Paused")).toBeInTheDocument();
    expect(within(card).getByText(/Daily reminder - \d{2} \w{3} \d{4}/)).toBeInTheDocument(); // {date} filled in
    expect(within(card).getByText("Everyone — 15 people")).toBeInTheDocument();
    expect(within(card).getByText("Bell + browser alert")).toBeInTheDocument();
    expect(within(card).getByTestId("schedule-last-run")).toHaveTextContent("Not sent yet");
    expect(card).toHaveAttribute("data-active", "false");
  });

  it("an empty list offers to create the first schedule", async () => {
    schedules = [];
    await renderPage();
    expect(await screen.findByText("No schedules yet")).toBeInTheDocument();
  });

  it("a failed load shows the reason", async () => {
    vi.mocked(axios.get).mockRejectedValue({ response: { data: { message: "You do not have permission to do this." } } });
    await renderPage();
    expect(await screen.findByText(/do not have permission/i)).toBeInTheDocument();
  });
});

describe("permissions", () => {
  it("without Create / Edit / Delete the buttons are not there", async () => {
    perms.create = perms.edit = perms.delete = false;
    await renderPage();
    await screen.findByTestId("schedule-card");
    expect(screen.queryByTestId("new-schedule")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("pause / resume", () => {
  it("the switch resumes a paused schedule", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("switch", { name: /Resume Daily 11 PM reminder/ }));
    await waitFor(() => expect(vi.mocked(axios.patch)).toHaveBeenCalledTimes(1));
    expect(vi.mocked(axios.patch).mock.calls[0][0]).toMatch(/\/schedules\/7\/active$/);
    expect(vi.mocked(axios.patch).mock.calls[0][1]).toEqual({ is_active: true });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });
});

describe("send test", () => {
  it("sends the schedule to the signed-in user only", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Send test to me/ }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0][0]).toMatch(/\/schedules\/7\/test$/);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });
});

describe("delete", () => {
  it("asks first, then deletes", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Delete Daily 11 PM reminder/ }));
    expect(vi.mocked(axios.delete)).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByTestId("confirm-delete"));
    await waitFor(() => expect(vi.mocked(axios.delete)).toHaveBeenCalledTimes(1));
    expect(vi.mocked(axios.delete).mock.calls[0][0]).toMatch(/\/schedules\/7$/);
  });

  it("'Keep it' deletes nothing", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Delete Daily 11 PM reminder/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    expect(vi.mocked(axios.delete)).not.toHaveBeenCalled();
  });
});

describe("new schedule", () => {
  const openDialog = async () => {
    await renderPage();
    await userEvent.click(await screen.findByTestId("new-schedule"));
    return screen.findByTestId("schedule-dialog");
  };

  // There is no default time: every create has to choose one.
  const chooseTime = (dialog: HTMLElement, value = "21:30") =>
    fireEvent.change(within(dialog).getByLabelText("Time (IST)"), { target: { value } });

  it("starts with NO time chosen (every day, to everyone) and previews the text with today's date", async () => {
    const dialog = await openDialog();
    expect(within(dialog).getByLabelText("Time (IST)")).toHaveValue("");
    expect(within(dialog).getByText("Choose when to send")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { pressed: true })).toHaveLength(7); // all seven days selected
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "Reminder {date}" } }); // (userEvent.type treats braces as key syntax)
    expect(within(dialog).getByTestId("schedule-preview-title")).toHaveTextContent(/Reminder \d{2} \w{3} \d{4}/);
  });

  it("will not save an incomplete form; the problems show next to the fields", async () => {
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    expect(await within(dialog).findByText("Give the schedule a name.")).toBeInTheDocument();
    expect(within(dialog).getByText("The notification needs a title.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose the time to send it.")).toBeInTheDocument();
    expect(posted()).toHaveLength(0);
  });

  it("a complete form with no time chosen is still refused", async () => {
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "N");
    await userEvent.type(within(dialog).getByLabelText("Title"), "T");
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    expect(await within(dialog).findByText("Choose the time to send it.")).toBeInTheDocument();
    expect(posted()).toHaveLength(0);
    chooseTime(dialog, "08:15");
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0][1]).toMatchObject({ run_time: "08:15" });
  });

  it("creates the schedule with exactly what was entered", async () => {
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Night check");
    await userEvent.type(within(dialog).getByLabelText("Title"), "Night check");
    await userEvent.type(within(dialog).getByLabelText(/Message/), "Check your approvals");
    chooseTime(dialog, "21:30");
    await userEvent.click(within(dialog).getByRole("button", { name: "Mon – Fri" }));
    await userEvent.click(within(dialog).getByRole("switch", { name: /Also send a browser alert/ }));
    await userEvent.click(within(dialog).getByTestId("schedule-save"));

    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0][0]).toMatch(/\/api\/notifications\/schedules$/);
    expect(posted()[0][1]).toEqual({
      name: "Night check", title: "Night check", message: "Check your approvals", type: "info", run_time: "21:30", days: [1, 2, 3, 4, 5],
      audience_type: "ALL", audience_screen_id: null, audience_permission_id: null, audience_users: [], send_push: false, is_active: true,
    });
    await waitFor(() => expect(screen.queryByTestId("schedule-dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Schedule created");
  });

  it("'people with access to a screen' needs a screen, and sends the chosen screen and permission", async () => {
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Approvers");
    await userEvent.type(within(dialog).getByLabelText("Title"), "Approvals waiting");
    await userEvent.click(within(dialog).getByRole("radio", { name: /People with access to a screen/ }));
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    expect(await within(dialog).findByText("Choose a screen.")).toBeInTheDocument();
    expect(posted()).toHaveLength(0);

    await waitFor(() => expect(within(dialog).getByRole("option", { name: "PO Approval Screen" })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText("Screen"), "28");
    await userEvent.selectOptions(within(dialog).getByLabelText("Who exactly"), "7");
    chooseTime(dialog);
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0][1]).toMatchObject({ audience_type: "SCREEN", audience_screen_id: 28, audience_permission_id: 7, audience_users: [] });
  });

  it("'specific people' can be searched, picked and sent", async () => {
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Stores");
    await userEvent.type(within(dialog).getByLabelText("Title"), "Close the day");
    await userEvent.click(within(dialog).getByRole("radio", { name: /Specific people/ }));
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    expect(await within(dialog).findByText("Pick at least one person.")).toBeInTheDocument();

    await within(dialog).findByText("SNV11097");
    await userEvent.type(within(dialog).getByLabelText("Search people"), "store");
    expect(within(dialog).queryByText("KTM1148")).toBeNull();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    expect(within(dialog).getByTestId("picked-count")).toHaveTextContent("1 picked");
    chooseTime(dialog);
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0][1]).toMatchObject({ audience_type: "USERS", audience_users: ["SNV11097"], audience_screen_id: null });
  });

  it("a message from the server (e.g. a rule the form missed) is shown and the dialog stays open", async () => {
    vi.mocked(axios.post).mockRejectedValue({ response: { data: { message: "Time must be HH:mm (24-hour), for example 23:00." } } });
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "N");
    await userEvent.type(within(dialog).getByLabelText("Title"), "T");
    chooseTime(dialog);
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Time must be HH:mm (24-hour), for example 23:00."));
    expect(screen.getByTestId("schedule-dialog")).toBeInTheDocument();
  });
});

describe("edit", () => {
  it("opens with the saved values and saves with PUT to that schedule", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^Edit/ }));
    const dialog = await screen.findByTestId("schedule-dialog");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Daily 11 PM reminder");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Daily reminder - {date}");
    await userEvent.clear(within(dialog).getByLabelText("Name"));
    await userEvent.type(within(dialog).getByLabelText("Name"), "Renamed");
    await userEvent.click(within(dialog).getByTestId("schedule-save"));
    await waitFor(() => expect(vi.mocked(axios.put)).toHaveBeenCalledTimes(1));
    expect(vi.mocked(axios.put).mock.calls[0][0]).toMatch(/\/schedules\/7$/);
    expect(vi.mocked(axios.put).mock.calls[0][1]).toMatchObject({ name: "Renamed", run_time: "23:00", is_active: false });
  });

  it("opening 'New' after an edit starts from a clean form (no leftovers)", async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^Edit/ }));
    await userEvent.click(within(await screen.findByTestId("schedule-dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("schedule-dialog")).toBeNull());
    await userEvent.click(screen.getByTestId("new-schedule"));
    expect(within(await screen.findByTestId("schedule-dialog")).getByLabelText("Name")).toHaveValue("");
  });
});
