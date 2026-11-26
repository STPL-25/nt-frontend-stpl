import { LayoutGrid, List } from "lucide-react";

type ViewModeType = "grid" | "list";

interface ViewModeProps {
  viewMode: ViewModeType;
  setViewMode: (mode: ViewModeType) => void;
}

function ViewMode({ viewMode, setViewMode }: ViewModeProps) {
  return (
    <div role="group" aria-label="Master display" className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-muted/50 p-1">
      {([{ mode: "grid", icon: LayoutGrid }, { mode: "list", icon: List }] as const).map(({ mode, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          aria-label={`${mode === "grid" ? "Grid" : "List"} view`}
          title={`${mode === "grid" ? "Grid" : "List"} view`}
          aria-pressed={viewMode === mode}
          onClick={() => setViewMode(mode)}
          className={`flex size-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${viewMode === mode ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:bg-card/70 hover:text-foreground"}`}
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      ))}
    </div>
  );
}

export default ViewMode;
