import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MasterItemsGrid from "@/Application/Master-Screen/MasterPageScreen";

const access = vi.hoisted(() => ({ loaded: true, nonStaff: false, selectedMaster: null as string | null }));
const sidebarData = {};

vi.mock("@/globalState/hooks/useAppState", () => ({
  useAppState: () => {
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("all");
    const [viewMode, setViewMode] = useState("grid");
    const [currentScreen, setCurrentScreen] = useState("main");
    const [selectedMaster, updateSelectedMaster] = useState<string | null>(access.selectedMaster);
    const setSelectedMaster = (id: string | null) => { access.selectedMaster = id; updateSelectedMaster(id); };
    return {
      searchTerm, setSearchTerm, selectedCategory, setSelectedCategory,
      viewMode, setViewMode, currentScreen, setCurrentScreen, selectedMaster, setSelectedMaster,
      userData: access.nonStaff ? { login_id: "supplier" } : { ecno: "employee" }, data: sidebarData,
    };
  },
}));
vi.mock("@/globalState/hooks/usePermissions", () => ({
  masterScreenComp: (id: string) => `masters.${id}`,
  usePermissions: () => ({
    loaded: access.loaded,
    canView: (id: string) => !id.endsWith("Restricted"),
    canCreate: () => false, canEdit: () => false, canDelete: () => false,
  }),
}));
vi.mock("@/FieldDatas/Data", () => ({
  masterItems: [
    { id: "CompanyMaster", name: "Company Master", category: "organization", color: "bg-blue-500" },
    { id: "PaymentBankMaster", name: "Payment Bank", category: "finance", color: "bg-sky-700" },
    { id: "StaffMaster", name: "Staff Master", category: "compliance", staffOnly: true },
    { id: "Restricted", name: "Restricted Master", category: "finance" },
  ],
}));
vi.mock("@/FieldDatas/useMasterDataFields", () => ({ useMasterDataFields: () => ({ fields: {} }) }));
vi.mock("@/hooks/useFetchHook", () => ({ default: () => ({ data: { data: [] }, loading: false, error: null }) }));
vi.mock("@/Services/Api", () => ({ apiFetchCommonMaster: "/masters/" }));
vi.mock("@/Services/Socket", () => ({ socket: { on: vi.fn(), off: vi.fn() }, SOCKET_MASTER_UPDATED: "updated" }));
vi.mock("@/LayoutComponent/DynamicTable", () => ({ default: ({ title }: { title: string }) => <h1>{title} records</h1> }));

describe("Masters catalog", () => {
  beforeEach(() => { access.loaded = true; access.nonStaff = false; access.selectedMaster = null; });

  it("keeps search focused while typing and finds masters by name or category", async () => {
    const user = userEvent.setup();
    render(<MasterItemsGrid />);
    const search = screen.getByRole("searchbox", { name: "Search masters" });
    await user.type(search, "  PAYMENT bank  ");
    expect(search).toHaveFocus();
    expect(screen.getByRole("button", { name: /Payment Bank finance/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Company Master organization/i })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "organization");
    expect(screen.getByRole("button", { name: /Company Master organization/i })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3");
  });

  it("combines category and search filters and recovers from no results", async () => {
    const user = userEvent.setup();
    render(<MasterItemsGrid />);
    await user.click(within(screen.getByRole("navigation", { name: "Master categories" })).getByRole("button", { name: /Finance/ }));
    await user.type(screen.getByRole("searchbox"), "missing");
    expect(screen.getByText("No matching masters")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show all masters" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("button", { name: /All Items/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("3 of 3");
  });

  it("switches views and opens a master with the keyboard", async () => {
    const user = userEvent.setup();
    render(<MasterItemsGrid />);
    await user.click(screen.getByRole("button", { name: "List view" }));
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
    const company = screen.getByRole("button", { name: /Company Master organization/i });
    company.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Company Master records" })).toBeVisible();
  });

  it("excludes restricted and staff-only masters for non-staff sessions", () => {
    access.nonStaff = true;
    render(<MasterItemsGrid />);
    expect(screen.queryByRole("button", { name: /Restricted Master/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Staff Master/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 of 2");
  });

  it("waits for permissions before showing the catalog", () => {
    access.loaded = false;
    render(<MasterItemsGrid />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText("Loading masters...")).toBeInTheDocument();
  });
});
