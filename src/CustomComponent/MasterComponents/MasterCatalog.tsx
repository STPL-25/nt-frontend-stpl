import { Database, FolderOpen, Lock, Search, SearchX, X } from "lucide-react";
import { EmptyState } from "@/CustomComponent/PageComponents/EmptyState";
import ViewMode from "@/CustomComponent/ViewModes/ViewMode";
import CategoryCard, { type Category } from "./CatagoryCard";
import ItemGridCard, { type BaseItem } from "./ItemGridCard";
import { getCategoryPresentation } from "./masterPresentation";

interface MasterCatalogProps<T extends BaseItem> {
  categories: Category[];
  filteredItems: T[];
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  selectedCategory: string;
  setSelectedCategory: (value: string) => void;
  viewMode: "grid" | "list";
  setViewMode: (value: "grid" | "list") => void;
  handleItemClick: (item: T) => void;
}

function MasterCatalog<T extends BaseItem>({
  categories, filteredItems, searchTerm, setSearchTerm, selectedCategory,
  setSelectedCategory, viewMode, setViewMode, handleItemClick,
}: MasterCatalogProps<T>) {
  const total = categories.find((category) => category.id === "all")?.count ?? 0;
  const category = categories.find((item) => item.id === selectedCategory);
  const hasFilters = !!searchTerm || selectedCategory !== "all";
  const clearFilters = () => { setSearchTerm(""); setSelectedCategory("all"); };

  return (
    <div className="min-h-full min-w-0 bg-muted/20 p-3 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-[1600px] space-y-5 sm:space-y-6">
        <header className="relative overflow-hidden rounded-3xl border border-border bg-card p-5 sm:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-primary/5" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                <Database aria-hidden="true" className="size-4" /> Workspace configuration
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Master data</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">The foundation of your operations. Organize and maintain your business data in one place.</p>
            </div>
            <dl className="flex shrink-0 gap-6 border-t border-border pt-4 sm:gap-8 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Database aria-hidden="true" className="size-3.5" /> Available masters</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{total.toString().padStart(2, "0")}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><FolderOpen aria-hidden="true" className="size-3.5" /> Categories</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{Math.max(0, categories.length - 1).toString().padStart(2, "0")}</dd>
              </div>
            </dl>
          </div>
        </header>

        {total === 0 ? (
          <EmptyState icon={Lock} message="No masters available" description="You haven't been given access to any master. Ask an administrator to grant it on Role Permissions." />
        ) : (
          <div className="grid min-w-0 gap-5 xl:grid-cols-[230px_minmax(0,1fr)] xl:gap-6">
            <aside className="min-w-0 self-start rounded-2xl border border-border bg-card p-3 xl:p-4">
              <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground xl:mb-4">Browse categories</h2>
              <nav aria-label="Master categories" className="flex gap-1 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
                {categories.map((item) => <CategoryCard key={item.id} category={item} selectedCategory={selectedCategory} setSelectedCategory={setSelectedCategory} />)}
              </nav>
            </aside>

            <section aria-label="Master catalog" className="min-w-0 space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center">
                <div role="search" className="relative min-w-0 flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    aria-label="Search masters"
                    placeholder="Search masters by name or category..."
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    className="h-11 w-full rounded-xl border border-input bg-background py-2 pl-10 pr-11 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15 [&::-webkit-search-cancel-button]:appearance-none"
                  />
                  {searchTerm && <button type="button" aria-label="Clear search" onClick={() => setSearchTerm("")} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><X aria-hidden="true" className="size-4" /></button>}
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  {hasFilters ? <button type="button" onClick={clearFilters} className="min-h-11 rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Reset filters</button> : <span className="text-xs text-muted-foreground sm:hidden">Display</span>}
                  <ViewMode viewMode={viewMode} setViewMode={setViewMode} />
                </div>
              </div>

              <div className="flex items-start justify-between gap-3 px-1 pb-1 pt-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">{selectedCategory === "all" ? "All masters" : category?.name ?? "Masters"}</h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground sm:text-sm">{getCategoryPresentation(selectedCategory).description}</p>
                </div>
                <p role="status" aria-live="polite" aria-atomic="true" className="shrink-0 pt-1 text-xs tabular-nums text-muted-foreground">{filteredItems.length} of {total}</p>
              </div>

              {filteredItems.length > 0 ? (
                <ItemGridCard viewMode={viewMode} filteredItems={filteredItems} handleItemClick={handleItemClick} />
              ) : (
                <EmptyState icon={SearchX} message="No matching masters" description="Try a different name or category, or reset your filters to see all available masters." action={<button type="button" onClick={clearFilters} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">Show all masters</button>} />
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default MasterCatalog;
