import { ArrowUpRight, ChevronRight, Database } from "lucide-react";
import type { ReactNode } from "react";

export interface BaseItem {
  id?: string;
  name?: string;
  icon?: ReactNode;
  color?: string;
  category?: string;
}

interface ItemGridCardProps<T extends BaseItem> {
  viewMode: "grid" | "list";
  filteredItems: T[];
  handleItemClick: (item: T) => void;
}

function ItemGridCard<T extends BaseItem>({ viewMode, handleItemClick, filteredItems }: ItemGridCardProps<T>) {
  const isGrid = viewMode === "grid";

  return (
    <div className={isGrid ? "grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3 sm:gap-4" : "flex flex-col gap-2"}>
      {filteredItems.map((item, index) => (
        <button
          key={item.id ?? index}
          type="button"
          onClick={() => handleItemClick(item)}
          className={`group min-w-0 rounded-2xl border border-border/80 bg-card text-left shadow-xs transition duration-200 hover:border-primary/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none ${
            isGrid ? "flex flex-col p-4 sm:p-5 motion-safe:hover:-translate-y-0.5" : "flex items-center gap-3 p-3 sm:gap-4 sm:px-5"
          }`}
        >
          <span className={`flex w-full min-w-0 items-center gap-3 ${isGrid ? "mb-5 sm:mb-6" : ""}`}>
            <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${item.color || "bg-slate-500"}`}>
              {item.icon ?? <Database className="size-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-5 text-foreground transition-colors group-hover:text-primary sm:text-[15px]">
                {item.name ?? "Untitled"}
              </span>{" "}
              {item.category && <span className="mt-1 block text-xs capitalize text-muted-foreground">{item.category}</span>}
            </span>
            {!isGrid && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />}
          </span>
          {isGrid && (
            <span aria-hidden="true" className="mt-auto flex w-full items-center justify-between border-t border-border/60 pt-3 text-xs font-medium text-muted-foreground group-hover:text-primary">
              Manage records
              <ArrowUpRight className="size-4" />
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export default ItemGridCard;
