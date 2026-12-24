import {
  AlertTriangle, ArrowDownWideNarrow, Calculator, CreditCard, History, LayoutDashboard, Package, ReceiptIndianRupee, RotateCcw, Settings,
  ShoppingBag, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Management",
    items: [
      { name: "Dashboard", href: "/", icon: LayoutDashboard },
      { name: "Orders", href: "/orders", icon: ShoppingBag },
      { name: "Returns & RTO", href: "/returns", icon: RotateCcw },
      { name: "Payments", href: "/payments", icon: CreditCard },
      { name: "Expenses", href: "/expenses", icon: ReceiptIndianRupee },
      { name: "Products", href: "/products", icon: Package },
      { name: "Pricing & Margin", href: "/calculator", icon: Calculator },
      { name: "Claims", href: "/claims", icon: AlertTriangle },
      { name: "Import History", href: "/import", icon: History },
    ],
  },
  // Works the same whichever business is selected
  { label: "Tools for all businesses", items: [{ name: "Label Sorter", href: "/label-sorter", icon: ArrowDownWideNarrow }] },
  { label: "Configuration", items: [{ name: "Settings", href: "/settings", icon: Settings }] },
];

export function isActivePath(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
