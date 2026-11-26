import React, { useState, useEffect, useMemo, lazy } from "react";
import DynamicTable, { type MasterFormProps } from "@/LayoutComponent/DynamicTable";
import CompanyMasterForm from "./CompanyMaster/CompanyMasterForm";
import MasterCatalog from "@/CustomComponent/MasterComponents/MasterCatalog";
import type { Category } from "@/CustomComponent/MasterComponents/CatagoryCard";
import { useAppState } from "@/globalState/hooks/useAppState";
import { useMasterDataFields } from "@/FieldDatas/useMasterDataFields";
import useFetch from "@/hooks/useFetchHook";
import { apiFetchCommonMaster } from "@/Services/Api";
import { masterItems, type MasterItemType } from "@/FieldDatas/Data";
import { socket, SOCKET_MASTER_UPDATED } from "@/Services/Socket";
import { LoadingState, ErrorState } from "@/CustomComponent/PageComponents";
import { usePermissions, masterScreenComp } from "@/globalState/hooks/usePermissions";

// Bespoke masters (Company/Division/Branch/Department picker, point-by-point
// list, working default-flag logic) that don't fit the generic
// DynamicTable/common_master pipeline render their own component instead of
// going through MasterScreen's generic table below.
const TermsConditionsMaster = lazy(() => import("../TermsConditions/TermsConditionsMaster"));
const ProductStockLevelMaster = lazy(() => import("../ProductStockLevel/ProductStockLevelMaster"));
const BESPOKE_MASTER_COMPONENTS: Record<string, React.LazyExoticComponent<React.ComponentType<any>>> = {
  TermsConditionsMaster,
  ProductStockLevelMaster,
};

// Masters that keep the generic table (search, sort, paging, Excel import, delete) but need their own
// Add / Edit form - the Company master checks GST / PAN with Cashfree and validates every field.
const CUSTOM_MASTER_FORMS: Record<string, React.ComponentType<MasterFormProps>> = {
  CompanyMaster: CompanyMasterForm,
};

const MasterScreen: React.FC = () => {
  const { selectedMaster, setCurrentScreen, setSelectedMaster } = useAppState() as any;
  const { canView, canCreate, canEdit, canDelete } = usePermissions();
  const [refreshKey, setRefreshKey] = useState(0);

  // Each master has its own access row (see masterScreenComp), so View / Create / Edit / Delete
  // are decided per master, not for the whole Masters page.
  const masterAccess = selectedMaster ? masterScreenComp(selectedMaster) : "";
  const hasViewAccess = !!selectedMaster && canView(masterAccess);

  const masterDataResult = useMasterDataFields() as any;
  const fields: Record<string, any[]> = masterDataResult?.fields || {};
  const headerData = selectedMaster ? (fields[selectedMaster] || []) : [];

  const masterTitle = useMemo(
    () =>
      masterItems.find((item) => item.id === selectedMaster)?.name ??
      (selectedMaster?.replace(/([a-z])([A-Z])/g, "$1 $2") || ""),
    [selectedMaster]
  );

  useEffect(() => {
    const handleMasterUpdated = ({ masterField }: { masterField: string }) => {
      if (masterField === selectedMaster) {
        setRefreshKey((k) => k + 1);
      }
    };
    socket.on(SOCKET_MASTER_UPDATED, handleMasterUpdated);
    return () => { socket.off(SOCKET_MASTER_UPDATED, handleMasterUpdated); };
  }, [selectedMaster]);

  const isBespoke = !!(selectedMaster && BESPOKE_MASTER_COMPONENTS[selectedMaster]);

  // Skip the generic common_master fetch entirely for a bespoke master —
  // it manages its own data fetching (see TermsConditionsMaster.tsx). Nor is anything fetched
  // for a master this user has no View access to.
  const { data: datas, loading, error } = useFetch(
    selectedMaster && !isBespoke && hasViewAccess ? `${apiFetchCommonMaster}${selectedMaster}` : '',
    "",
    null,
    refreshKey
  ) as { data?: any; loading: boolean; error: Error | null };

  if (!selectedMaster) {
    return <ErrorState message="Please select a master to view" fullPage />;
  }

  if (!hasViewAccess) {
    return (
      <ErrorState
        message={`You don't have access to ${masterTitle}. Ask an administrator to grant it on Role Permissions.`}
        onRetry={() => { setCurrentScreen("main"); setSelectedMaster(null); }}
        fullPage
      />
    );
  }

  if (isBespoke) {
    const BespokeComponent = BESPOKE_MASTER_COMPONENTS[selectedMaster];
    return <BespokeComponent />;
  }

  if (loading) {
    return <LoadingState message="Loading master data..." fullPage />;
  }

  if (error) {
    return (
      <ErrorState
        message={error.message || "Failed to load master data"}
        onRetry={() => { setCurrentScreen("main"); setSelectedMaster(null); }}
        fullPage
      />
    );
  }

  return (
    <div className="min-h-full bg-muted/20">
      <DynamicTable
        headers={headerData}
        data={datas?.data || []}
        title={masterTitle}
        master={selectedMaster}
        searchable={true}
        sortable={true}
        className="mb-8"
        setCurrentScreen={setCurrentScreen}
        canCreate={canCreate(masterAccess)}
        canEdit={canEdit(masterAccess)}
        canDelete={canDelete(masterAccess)}
        customForm={CUSTOM_MASTER_FORMS[selectedMaster]}
      />
    </div>
  );
};

const MasterItemsGrid: React.FC = () => {
  const {
    searchTerm,
    setSearchTerm,
    selectedCategory,
    setSelectedCategory,
    viewMode,
    setViewMode,
    currentScreen,
    setCurrentScreen,
    selectedMaster,
    setSelectedMaster,
    userData,
    data: sidebarData,
  } = useAppState() as any;
  const { loaded: permissionsLoaded, canView } = usePermissions();

  // Non-staff (temporary login_id/password) sessions have no real ecno —
  // same check used across the app (App.tsx's RootRoute, Header.tsx).
  // staffOnly tiles (e.g. Terms & Conditions) never show in their grid.
  const isNonStaff = useMemo(() => {
    const firstUser = Array.isArray(userData) ? userData[0] : userData;
    return !firstUser?.ecno && !!firstUser?.login_id;
  }, [userData]);

  // A tile shows only if this user has View on that master's own access row (Role Permissions >
  // Individual Masters). canView reads the sidebar data, so the list is rebuilt whenever that is
  // (re)fetched — e.g. when an admin changes this user's access live.
  const visibleMasterItems = useMemo(
    () => masterItems.filter(
      (item) => (!isNonStaff || !item.staffOnly) && canView(masterScreenComp(item.id))
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isNonStaff, sidebarData]
  );

  const categories = useMemo<Category[]>(() => {
    const counts = new Map<string, number>();
    visibleMasterItems.forEach((item: MasterItemType) => {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    });
    const categoryOrder = ["organization", "finance", "inventory", "administration", "approvals", "compliance", "customer", "logistics"];
    const sorted = categoryOrder
      .filter((id) => counts.has(id))
      .map((id) => ({
        id,
        name: id.charAt(0).toUpperCase() + id.slice(1),
        count: counts.get(id)!,
      }));
    const extra = Array.from(counts.keys())
      .filter((id) => !categoryOrder.includes(id))
      .map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1), count: counts.get(id)! }));
    return [{ id: "all", name: "All Items", count: visibleMasterItems.length }, ...sorted, ...extra];
  }, [visibleMasterItems]);

  const filteredItems = useMemo(
    () =>
      visibleMasterItems.filter((item: MasterItemType) => {
        const query = (searchTerm ?? "").trim().toLowerCase();
        const matchesSearch = `${item.name} ${item.category}`.toLowerCase().includes(query);
        const matchesCategory = selectedCategory === "all" || item.category === selectedCategory;
        return matchesSearch && matchesCategory;
      }),
    [visibleMasterItems, searchTerm, selectedCategory]
  );

  const handleItemClick = (item: MasterItemType) => {
    setSelectedMaster(item.id);
    setCurrentScreen("master");
  };

  // Until the user's screens arrive "no access" can't be told from "not loaded yet".
  if (!permissionsLoaded) {
    return <LoadingState message="Loading masters..." fullPage />;
  }

  if (currentScreen === "master" && selectedMaster) {
    return <MasterScreen />;
  }

  return (
    <MasterCatalog
      categories={categories}
      filteredItems={filteredItems}
      searchTerm={searchTerm ?? ""}
      setSearchTerm={setSearchTerm}
      selectedCategory={selectedCategory}
      setSelectedCategory={setSelectedCategory}
      viewMode={viewMode}
      setViewMode={setViewMode}
      handleItemClick={handleItemClick}
    />
  );
};

export default MasterItemsGrid;
