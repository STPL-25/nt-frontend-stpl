import { Building2, Landmark, Boxes, Settings2, GitBranch, ShieldCheck, Users, Truck, Wrench, LayoutGrid, FolderOpen } from "lucide-react";

const categories = {
  all: { icon: LayoutGrid, description: "Your business essentials, all in one place." },
  organization: { icon: Building2, description: "Structure your companies, divisions, and teams." },
  finance: { icon: Landmark, description: "Keep accounts, payments, and financial settings in order." },
  inventory: { icon: Boxes, description: "Organize products, units, and stock settings." },
  administration: { icon: Settings2, description: "Configure screens, permissions, and designations." },
  approvals: { icon: GitBranch, description: "Define how work moves through your organization." },
  compliance: { icon: ShieldCheck, description: "Maintain supplier standards and business policies." },
  customer: { icon: Users, description: "Manage your customer reference data." },
  logistics: { icon: Truck, description: "Manage transport and delivery partners." },
  services: { icon: Wrench, description: "Set up services and recurring schedules." },
};

export const getCategoryPresentation = (category: string) =>
  categories[category as keyof typeof categories] ?? { icon: FolderOpen, description: "Manage your business reference data." };
