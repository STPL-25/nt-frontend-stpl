import { ChevronRight } from "lucide-react";
import { getCategoryPresentation } from "./masterPresentation";

export interface Category {
  id: string;
  name: string;
  count: number;
}

interface CategoryCardProps {
  category: Category;
  selectedCategory: string;
  setSelectedCategory: (id: string) => void;
}

function CategoryCard({ category, selectedCategory, setSelectedCategory }: CategoryCardProps) {
  const isSelected = selectedCategory === category.id;
  const Icon = getCategoryPresentation(category.id).icon;

  return (
    <button
      type="button"
      onClick={() => setSelectedCategory(category.id)}
      aria-pressed={isSelected}
      className={`group flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background xl:w-full ${
        isSelected
          ? "border-primary/20 bg-primary/10 text-primary"
          : "border-transparent text-muted-foreground hover:border-border hover:bg-muted/70 hover:text-foreground"
      }`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="flex-1 whitespace-nowrap">{category.name}</span>{" "}
      <span className={`min-w-6 rounded-md px-1.5 py-0.5 text-center text-xs tabular-nums ${isSelected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
        {category.count}
      </span>
      <ChevronRight aria-hidden="true" className={`hidden size-3.5 xl:block ${isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`} />
    </button>
  );
}

export default CategoryCard;
