import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  ArrowLeft, Search, Download, Plus,
  ChevronLeft, ChevronRight, Edit2, Trash2,
  AlertTriangle, FileX, Upload, FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { CustomInputField } from "@/CustomComponent/InputComponents/CustomInputField";
import { useAppState } from "@/globalState/hooks/useAppState";
import { apiPostCommonMaster, apiUpdateCommonMaster, apiDeleteCommonMaster } from "@/Services/Api";
import usePost from "@/hooks/usePostHook";
import useUpdate from "@/hooks/useUpdateHook";
import useDelete from "@/hooks/useDeleteHook";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/CustomComponent/PageComponents/EmptyState";
import { getErrorMessage } from "@/lib/errors";
import { downloadExcelTemplate, parseExcelFile } from "@/utils/excelUtils";

/* ── Types ────────────────────────────────────────────────── */
type RowData = Record<string, any>;

type Option = { label: string; value: string };

type HeaderDef = {
  field: string;
  label: string;
  input?: boolean;
  view?: boolean;
  type?: string;
  require?: boolean;
  options?: Option[];
  // Greys the input out in the Add/Edit form (e.g. a built-in row's locked name).
  disabled?: boolean;
  // type "search-select" only: look the options up on the server as the user types instead of holding a ready-made
  // `options` list (e.g. the HSN code on the Product master - 21.7 thousand codes).
  remoteSearch?: (query: string, signal?: AbortSignal) => Promise<{ items: Option[]; total: number }>;
  // With remoteSearch: the row field holding the label of the saved value, shown in the Edit form until another is picked.
  labelField?: string;
  // List column only: keep a long text to one line of fixed width (full text on hover) so it cannot stretch the table.
  truncate?: boolean;
  // Add/Edit form only: the field spans both columns of the form (for a long text such as a description).
  fullWidth?: boolean;
};

/**
 * A master that needs more than a flat grid of inputs (live lookups, dependent fields, its own
 * validation) can pass its own form as `customForm`. It replaces the body of the Add / Edit
 * dialogs; the table, search, sort, paging, Excel import and delete all stay as they are.
 * The form owns its validation and calls onSubmit(values) when the user saves.
 */
export type MasterFormProps = {
  mode: "add" | "edit";
  title: string;
  /** The row being edited (null when adding). */
  initialData: RowData | null;
  /** The rows currently in the table, for duplicate checks. */
  existingRows: RowData[];
  saving: boolean;
  onSubmit: (values: RowData) => void | Promise<void>;
  onCancel: () => void;
};

type DynamicTableProps = {
  headers?: HeaderDef[];
  data?: RowData[];
  title?: string;
  searchable?: boolean;
  sortable?: boolean;
  striped?: boolean;
  hoverable?: boolean;
  className?: string;
  exportEnabled?: boolean;
  onAddNew?: (() => void) | null;
  master?: string;
  setCurrentScreen?: (screen: string) => void;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  customForm?: React.ComponentType<MasterFormProps>;
};

/* ── Component ────────────────────────────────────────────── */
const DynamicTable: React.FC<DynamicTableProps> = ({
  headers = [],
  data = [],
  title = "Records",
  searchable = true,
  sortable = true,
  striped = true,
  hoverable = true,
  className = "",
  exportEnabled = false,
  onAddNew = null,
  master = "",
  setCurrentScreen = () => {},
  canCreate = true,
  canEdit = true,
  canDelete = true,
  customForm: CustomForm,
}) => {
  const { userData, setFormData } = useAppState();
  const { postData, loading: isAdding } = usePost();
  const { updateData, loading: isUpdating } = useUpdate();
  const { deleteData, loading: isDeleting } = useDelete();

  /* ── Table state ── */
  const [tableData, setTableData]   = useState<RowData[]>(data || []);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortConfig, setSortConfig] = useState<{ key: string | null; direction: "asc" | "desc" }>({ key: null, direction: "asc" });
  const [importing, setImporting]   = useState(false);
  const importInputRef              = useRef<HTMLInputElement>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  /* ── Modal state ── */
  const [showAddModal,      setShowAddModal]      = useState(false);
  const [showEditModal,     setShowEditModal]      = useState(false);
  const [showDeleteModal,   setShowDeleteModal]    = useState(false);
  const [showImportPreview, setShowImportPreview]  = useState(false);
  const [importPreviewRows, setImportPreviewRows]  = useState<RowData[]>([]);
  const [isSavingImport,    setIsSavingImport]     = useState(false);
  const [editingItem,  setEditingItem]  = useState<RowData | null>(null);
  const [itemToDelete, setItemToDelete] = useState<RowData | null>(null);

  /* ── Form state (shared by add + edit modals) ── */
  const [formState, setFormState] = useState<RowData>({});

  useEffect(() => {
    setTableData(Array.isArray(data) ? data : []);
  }, [data]);

  useEffect(() => {
    if (showEditModal && editingItem) {
      setFormState({ ...editingItem });
      setFormData({ ...editingItem });
    }
    if (showAddModal) {
      setFormState({});
      setFormData({});
    }
  }, [showAddModal, showEditModal, editingItem]);

  const formHeaders = useMemo(() => headers.filter((h) => h.input !== false), [headers]);

  // Select/multi-select columns (e.g. com_sno, cat_sno) store the option's raw
  // id — resolve it to the matching option's label for display so cells show
  // "Acme Corp" instead of "14". Non-select fields, and values that don't
  // match any option (e.g. already-resolved name fields like com_name), pass
  // through unchanged.
  const getDisplayValue = (row: RowData, h: HeaderDef) => {
    const raw = row[h.field];
    if (raw === null || raw === undefined || raw === "") return null;
    if (!h.options || h.options.length === 0) return raw;

    if (Array.isArray(raw)) {
      const labels = raw.map(
        (v) => h.options!.find((o) => String(o.value) === String(v))?.label ?? v
      );
      return labels.join(", ");
    }

    const match = h.options.find((o) => String(o.value) === String(raw));
    return match ? match.label : raw;
  };

  // Every master's field list starts with its real primary key
  // (uom_sno, cat_sno, transport_sno, ...) marked view:false/input:false —
  // there is no generic `id`/`Sno` column on the underlying tables.
  const pkField = headers[0]?.field;
  const getRowId = useCallback(
    (row: RowData | null | undefined) => (row && pkField ? row[pkField] : undefined),
    [pkField]
  );

  const handleFieldChange = useCallback((field: string, value: any) => {
    setFormState((prev) => {
      const next = { ...prev, [field]: value };
      setFormData(next);
      return next;
    });
  }, [setFormData]);

  /* ── Required-field validation ──
   * The backend now rejects an incomplete write (422), but that should
   * never be the first place a user learns a field is missing — this
   * mirrors the same `require` flags so the form itself refuses to submit.
   */
  const isFieldBlank = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && value.trim() === "");

  const getMissingRequiredLabels = useCallback(
    (fd: RowData) =>
      formHeaders.filter((h) => h.require && isFieldBlank(fd[h.field])).map((h) => h.label),
    [formHeaders]
  );

  const isAddFormValid = useMemo(
    () => showAddModal && getMissingRequiredLabels(formState).length === 0,
    [showAddModal, formState, getMissingRequiredLabels]
  );
  const isEditFormValid = useMemo(
    () => showEditModal && getMissingRequiredLabels(formState).length === 0,
    [showEditModal, formState, getMissingRequiredLabels]
  );

  // A 2xx response is not proof a record now exists — verify the API
  // actually handed back the created/updated entity before telling the
  // user their data was saved.
  const responseHasEntity = (resp: unknown) => {
    if (!resp || typeof resp !== "object") return false;
    const envelope = resp as { success?: boolean; data?: unknown };
    if (envelope.success === false) return false;
    const payload = envelope.data;
    if (payload === undefined || payload === null) return false;
    if (Array.isArray(payload)) return payload.length > 0;
    if (typeof payload === "object") return Object.keys(payload as object).length > 0;
    return Boolean(payload);
  };

  /* ── Sorting ── */
  const handleSort = (key: string) => {
    if (!sortable) return;
    setSortConfig((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key, direction: "asc" }
    );
  };

  /* ── Processed data ── */
  const processedData = useMemo(() => {
    let filtered = [...tableData];
    if (searchable && searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter((row) =>
        Object.values(row).some((v) =>
          v == null ? false : String(v).toLowerCase().includes(q)
        )
      );
    }
    if (sortConfig.key && sortable) {
      const k = sortConfig.key;
      filtered.sort((a, b) => {
        const av = a[k], bv = b[k];
        if (av == null && bv == null) return 0;
        if (av == null) return sortConfig.direction === "asc" ? 1 : -1;
        if (bv == null) return sortConfig.direction === "asc" ? -1 : 1;
        if (!isNaN(Number(av)) && !isNaN(Number(bv)))
          return sortConfig.direction === "asc" ? Number(av) - Number(bv) : Number(bv) - Number(av);
        return sortConfig.direction === "asc"
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });
    }
    return filtered;
  }, [tableData, searchTerm, sortConfig, searchable, sortable]);

  /* ── Pagination ── */
  const totalPages = Math.max(1, Math.ceil(processedData.length / itemsPerPage));
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(1); }, [totalPages, currentPage]);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedData = processedData.slice(startIndex, startIndex + itemsPerPage);

  /* ── CRUD ── */
  const handleAddSave = async (fd: RowData) => {
    // A custom form checks its own fields (and the server re-checks them all).
    const missing = CustomForm ? [] : getMissingRequiredLabels(fd);
    if (missing.length > 0) {
      toast.error(`Fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    try {
      if (master) {
        // fd.created_by = userData[0]?.ecno || "";
        const resp = await postData(apiPostCommonMaster(master), fd);
        if (!responseHasEntity(resp)) {
          toast.error(resp?.error || "Save did not complete. Please try again.");
          return;
        }
        // The create SP returns the actual inserted row(s) — append, don't
        // replace the table (resp.data is never the full master list).
        if (resp?.data && Array.isArray(resp.data)) setTableData((p) => [...p, ...resp.data]);
        else if (resp?.data) setTableData((p) => [...p, resp.data]);
        toast.success(resp?.message || "Item added");
      } else {
        setTableData((p) => [...p, { ...fd, id: Date.now() }]);
        toast.success("Item added");
      }
      setShowAddModal(false);
    } catch (error) {
      console.log(error)
      toast.error(getErrorMessage(error, "Failed to add item"));
    }
  };

  const handleEditSave = async (fd: RowData) => {
    if (!editingItem) return;
    const missing = CustomForm ? [] : getMissingRequiredLabels(fd);
    if (missing.length > 0) {
      toast.error(`Fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    const editingId = getRowId(editingItem);
    try {
      if (master) {
        const resp = await updateData(apiUpdateCommonMaster(master, editingId), null, { ...editingItem, ...fd });
        if (!responseHasEntity(resp)) {
          toast.error(resp?.error || "Update did not complete. Please try again.");
          return;
        }
        // The update SP returns the current full row — use it as the source
        // of truth rather than re-merging the form's own (possibly partial) fd.
        const updatedRow = Array.isArray(resp?.data) ? resp.data[0] : resp?.data;
        setTableData((prev) =>
          prev.map((it) => getRowId(it) === editingId ? { ...it, ...(updatedRow ?? fd) } : it)
        );
        toast.success(resp?.message || "Item updated");
      } else {
        setTableData((prev) =>
          prev.map((it) => getRowId(it) === editingId ? { ...it, ...fd } : it)
        );
        toast.success("Item updated");
      }
      setShowEditModal(false);
      setEditingItem(null);
    } catch (error) { toast.error(getErrorMessage(error, "Failed to update item")); }
  };

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;
    const deletingId = getRowId(itemToDelete);
    try {
      if (master) {
        const resp = await deleteData(apiDeleteCommonMaster(master, deletingId), itemToDelete);
        setTableData((prev) => prev.filter((it) => getRowId(it) !== deletingId));
        toast.success(resp?.message || "Item deleted");
      } else {
        setTableData((prev) => prev.filter((it) => getRowId(it) !== deletingId));
        toast.success("Item deleted");
      }
      setShowDeleteModal(false);
      setItemToDelete(null);
    } catch (error) { toast.error(getErrorMessage(error, "Failed to delete item")); }
  };

  /* ── CSV export ── */
  const handleExportCSV = () => {
    const csvHeaders = headers.map((h) => h.label);
    const rows = tableData.map((row) =>
      headers.map((h) => JSON.stringify(row[h.field] ?? ""))
    );
    const csv = [csvHeaders, ...rows].map((r) => r.join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: `${title.replace(/\s+/g, "_").toLowerCase()}.csv`,
    });
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ── Excel template download ── */
  const handleDownloadTemplate = () => {
    const inputFields = formHeaders.map((h) => ({
      field: h.field,
      label: h.label,
      type: h.type,
      require: h.require,
      options: h.options,
    }));
    downloadExcelTemplate(inputFields, title);
    toast.success(`Template downloaded — fill it and import back`);
  };

  /* ── Excel import — parse only, show preview ── */
  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setImporting(true);
    try {
      const inputFields = formHeaders.map((h) => ({
        field: h.field,
        label: h.label,
        type: h.type,
        require: h.require,
        options: h.options,
      }));

      const { rows, errors } = await parseExcelFile(file, inputFields);

      if (errors.length > 0) {
        errors.forEach((err) => toast.error(err));
      }

      if (rows.length === 0) {
        toast.error("No valid rows found in the Excel file.");
        return;
      }

      setImportPreviewRows(rows);
      setShowImportPreview(true);
    } catch (err: any) {
      toast.error(`Import failed: ${err.message}`);
    } finally {
      setImporting(false);
    }
  };

  /* ── Save previewed import rows to DB ── */
  const handleImportSave = async () => {
    setIsSavingImport(true);
    try {
      if (master) {
        // Send all rows as a single array — SP bulk-inserts and returns the
        // real inserted rows (one per input row).
        const resp = await postData(apiPostCommonMaster(master), importPreviewRows);
        const insertedRows: any[] = Array.isArray(resp?.data) ? resp.data : (resp?.data ? [resp.data] : []);
        setTableData((p) => [...p, ...insertedRows]);
        const successCount = insertedRows.length;
        toast.success(`${successCount} record${successCount !== 1 ? "s" : ""} imported successfully`);
      } else {
        setTableData((p) => [...p, ...importPreviewRows.map((r, i) => ({ ...r, id: Date.now() + i }))]);
        toast.success(`${importPreviewRows.length} records imported successfully`);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Import failed. Please try again."));
    } finally {
      setIsSavingImport(false);
      setShowImportPreview(false);
      setImportPreviewRows([]);
    }
  };

  /* ── Pagination numbers ── */
  const getPageNumbers = (): (number | "...")[] => {
    const pages: (number | "...")[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else if (currentPage <= 3) {
      pages.push(1, 2, 3, 4, "...", totalPages);
    } else if (currentPage >= totalPages - 2) {
      pages.push(1, "...", totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      pages.push(1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages);
    }
    return pages;
  };

  const viewHeaders = useMemo(() => headers.filter((h) => h.view !== false), [headers]);

  /* ── Render ── */
  return (
    <div className={cn("space-y-4", className)}>
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">

        {/* ── Toolbar ── */}
        <div className="border-b bg-card px-4 py-4 sm:px-5">
          <Button
            variant="ghost"
            size="sm"
            className="mb-3 gap-1.5 text-muted-foreground hover:text-foreground -ml-1"
            onClick={() => setCurrentScreen("main")}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Main
          </Button>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{title}</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {processedData.length} record{processedData.length !== 1 ? "s" : ""}
                {searchTerm ? ` matching "${searchTerm}"` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {searchable && (
                <div className="relative w-full sm:w-auto">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder="Search records…"
                    className="pl-9 h-9 w-full sm:w-60 text-sm"
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  />
                </div>
              )}

              {/* Excel template download */}
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                onClick={handleDownloadTemplate}
                title="Download Excel template to fill and re-import"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span className="hidden sm:inline">Template</span>
              </Button>

              {/* Excel import */}
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleImportExcel}
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 border-primary/40 text-primary hover:bg-primary/5"
                onClick={() => importInputRef.current?.click()}
                disabled={importing}
                title="Import records from Excel"
              >
                {importing ? (
                  <Download className="h-4 w-4 animate-bounce" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">{importing ? "Importing…" : "Import"}</span>
              </Button>

              {exportEnabled && (
                <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleExportCSV}>
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Export</span>
                </Button>
              )}

              {canCreate && (
                <Button
                  size="sm"
                  className="h-9 gap-1.5"
                  onClick={() => (onAddNew ? onAddNew() : setShowAddModal(true))}
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Add New</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* ── Table or Empty State ── */}
        <div className="overflow-x-auto">
          {paginatedData.length === 0 ? (
            <EmptyState
              className="m-4 py-16"
              icon={FileX}
              message={searchTerm ? "No matching records" : "No records yet"}
              description={
                searchTerm
                  ? `Nothing matches "${searchTerm}". Try a different search.`
                  : "Nothing here yet. Add your first record to get started."
              }
              action={
                <>
                  {searchTerm && (
                    <Button variant="outline" size="sm" onClick={() => setSearchTerm("")}>
                      Clear search
                    </Button>
                  )}
                  {canCreate && (
                    <Button size="sm" onClick={() => setShowAddModal(true)}>
                      <Plus className="h-4 w-4 mr-1.5" />
                      Add New
                    </Button>
                  )}
                </>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-10 text-center text-xs font-semibold text-muted-foreground">#</TableHead>
                  {viewHeaders.map((h) => (
                    <TableHead
                      key={h.field}
                      className={cn(
                        "text-xs font-semibold text-muted-foreground whitespace-nowrap",
                        sortable && "cursor-pointer select-none hover:text-foreground"
                      )}
                      onClick={() => sortable && handleSort(h.field)}
                    >
                      <div className="flex items-center gap-1">
                        {h.label}
                        {sortConfig.key === h.field && (
                          <span className="text-primary text-[10px]">
                            {sortConfig.direction === "asc" ? "↑" : "↓"}
                          </span>
                        )}
                      </div>
                    </TableHead>
                  ))}
                  <TableHead className="text-xs font-semibold text-muted-foreground w-20 text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedData.map((row, idx) => (
                  <TableRow
                    key={getRowId(row) ?? idx}
                    className={cn(
                      striped && idx % 2 !== 0 && "bg-muted/20",
                      hoverable && "hover:bg-muted/40 transition-colors"
                    )}
                  >
                    <TableCell className="text-center text-xs text-muted-foreground font-mono">
                      {startIndex + idx + 1}
                    </TableCell>
                    {viewHeaders.map((h) => {
                      const shown = getDisplayValue(row, h);
                      return (
                        <TableCell key={h.field} className="text-sm text-foreground py-2.5 whitespace-nowrap">
                          {shown == null ? (
                            <span className="text-muted-foreground/50">—</span>
                          ) : h.truncate ? (
                            // one line of fixed width: a long text no longer stretches the table and pushes Actions off the
                            // screen; hover shows all of it (Edit shows it in full too)
                            <span className="block max-w-[24rem] truncate" title={String(shown)}>{shown}</span>
                          ) : (
                            shown
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-right py-2.5">
                      <div className="flex justify-end gap-0.5">
                        {canEdit && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            onClick={() => { setEditingItem(row); setShowEditModal(true); }}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => { setItemToDelete(row); setShowDeleteModal(true); }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {!canEdit && !canDelete && (
                          <span className="text-xs text-muted-foreground px-2">View only</span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* ── Pagination ── */}
        {totalPages > 1 && paginatedData.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t px-4 py-3.5 sm:px-5">
            <p className="text-xs text-muted-foreground">
              Showing{" "}
              <span className="font-medium text-foreground">{startIndex + 1}</span>
              {" – "}
              <span className="font-medium text-foreground">
                {Math.min(startIndex + itemsPerPage, processedData.length)}
              </span>{" "}
              of{" "}
              <span className="font-medium text-foreground">{processedData.length}</span> results
            </p>

            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>

              {getPageNumbers().map((page, i) =>
                page === "..." ? (
                  <span key={`e-${i}`} className="px-2 text-xs text-muted-foreground">…</span>
                ) : (
                  <Button
                    key={`p-${page}`}
                    variant={currentPage === page ? "default" : "outline"}
                    size="sm"
                    className="h-8 w-8 p-0 text-xs"
                    onClick={() => setCurrentPage(Number(page))}
                  >
                    {page}
                  </Button>
                )
              )}

              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>



      {/* ── Add Modal ── */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent
          // sm:max-w-* - DialogContent's own sm:max-w-lg beats a bare max-w-*.
          className={CustomForm ? "sm:max-w-4xl max-h-[92vh] overflow-y-auto" : "max-w-3xl max-h-[90vh] overflow-y-auto"}
          // A long custom form must not be lost to a stray click outside it.
          onInteractOutside={CustomForm ? (e) => e.preventDefault() : undefined}
        >
          <DialogHeader>
            <DialogTitle>Add New — {title}</DialogTitle>
          </DialogHeader>
          {CustomForm ? (
            <CustomForm
              mode="add"
              title={title}
              initialData={null}
              existingRows={tableData}
              saving={isAdding}
              onSubmit={handleAddSave}
              onCancel={() => setShowAddModal(false)}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                {formHeaders.map((h) => {
                  const input = (
                    <CustomInputField
                      key={h.fullWidth ? undefined : h.field}
                      field={h.field}
                      label={h.label}
                      type={h.type || "text"}
                      require={h.require || false}
                      options={h.options || []}
                      remoteSearch={h.remoteSearch}
                      selectedLabel={h.labelField ? formState[h.labelField] : undefined}
                      disabled={h.disabled}
                      value={formState[h.field] || ""}
                      onChange={(value) => handleFieldChange(h.field, value)}
                    />
                  );
                  // a long text field spans both columns instead of sitting in one half with an empty half beside it
                  return h.fullWidth ? <div key={h.field} className="md:col-span-2">{input}</div> : input;
                })}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAddModal(false)}>
                  Cancel
                </Button>
                <Button onClick={() => handleAddSave(formState)} disabled={isAdding || !isAddFormValid}>
                  {isAdding ? "Saving…" : "Save"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Edit Modal ── */}
      <Dialog
        open={showEditModal}
        onOpenChange={(open) => { setShowEditModal(open); if (!open) setEditingItem(null); }}
      >
        <DialogContent
          className={CustomForm ? "sm:max-w-4xl max-h-[92vh] overflow-y-auto" : "max-w-3xl max-h-[90vh] overflow-y-auto"}
          onInteractOutside={CustomForm ? (e) => e.preventDefault() : undefined}
        >
          <DialogHeader>
            <DialogTitle>Edit — {title}</DialogTitle>
          </DialogHeader>
          {CustomForm ? (
            editingItem && (
              <CustomForm
                key={String(getRowId(editingItem))}
                mode="edit"
                title={title}
                initialData={editingItem}
                existingRows={tableData}
                saving={isUpdating}
                onSubmit={handleEditSave}
                onCancel={() => { setShowEditModal(false); setEditingItem(null); }}
              />
            )
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                {formHeaders.map((h) => {
                  const input = (
                    <CustomInputField
                      key={h.fullWidth ? undefined : h.field}
                      field={h.field}
                      label={h.label}
                      type={h.type || "text"}
                      require={h.require || false}
                      options={h.options || []}
                      remoteSearch={h.remoteSearch}
                      selectedLabel={h.labelField ? formState[h.labelField] : undefined}
                      disabled={h.disabled}
                      value={formState[h.field] || ""}
                      onChange={(value) => handleFieldChange(h.field, value)}
                    />
                  );
                  // a long text field spans both columns instead of sitting in one half with an empty half beside it
                  return h.fullWidth ? <div key={h.field} className="md:col-span-2">{input}</div> : input;
                })}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => { setShowEditModal(false); setEditingItem(null); }}
                >
                  Cancel
                </Button>
                <Button onClick={() => handleEditSave(formState)} disabled={isUpdating || !isEditFormValid}>
                  {isUpdating ? "Updating…" : "Update"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Import Preview Modal ── */}
      <Dialog open={showImportPreview} onOpenChange={(open) => { if (!open) { setShowImportPreview(false); setImportPreviewRows([]); } }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Preview — {title}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground mb-2">
            {importPreviewRows.length} row{importPreviewRows.length !== 1 ? "s" : ""} ready to import. Review and click <strong>Save</strong> to save to database.
          </p>
          <div className="overflow-x-auto rounded border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="w-10 text-center text-xs">#</TableHead>
                  {formHeaders.map((h) => (
                    <TableHead key={h.field} className="text-xs font-semibold whitespace-nowrap">{h.label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {importPreviewRows.map((row, idx) => (
                  <TableRow key={idx} className={idx % 2 !== 0 ? "bg-muted/20" : ""}>
                    <TableCell className="text-center text-xs text-muted-foreground">{idx + 1}</TableCell>
                    {formHeaders.map((h) => (
                      <TableCell key={h.field} className="text-sm whitespace-nowrap">
                        {getDisplayValue(row, h) ?? <span className="text-muted-foreground/50">—</span>}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => { setShowImportPreview(false); setImportPreviewRows([]); }}>
              Cancel
            </Button>
            <Button onClick={handleImportSave} disabled={isSavingImport}>
              {isSavingImport ? "Saving…" : `Save ${importPreviewRows.length} Record${importPreviewRows.length !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirmation Modal ── */}
      <Dialog
        open={showDeleteModal}
        onOpenChange={(open) => { setShowDeleteModal(open); if (!open) setItemToDelete(null); }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Confirm Delete
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2 leading-relaxed">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-foreground">
              {String(itemToDelete?.name ?? itemToDelete?.title ?? itemToDelete?.id ?? "this item")}
            </span>
            ? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => { setShowDeleteModal(false); setItemToDelete(null); }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DynamicTable;
