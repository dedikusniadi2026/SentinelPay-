import {
  Activity,
  ArrowLeftRight,
  BadgeCheck,
  BarChart3,
  Bell,
  ClipboardList,
  CreditCard,
  FileText,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LayoutTemplate,
  LifeBuoy,
  ListChecks,
  LockKeyhole,
  MessageCircle,
  PiggyBank,
  Receipt,
  RotateCcw,
  Scale,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { AuthUser, Permission } from "../../types/auth";
import { can } from "../../lib/permissions";

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  permission: Permission;
  end?: boolean;
  /**
   * Kept in the registry so breadcrumbs resolve, but not rendered in the
   * sidebar. Used for legacy routes that remain reachable by direct URL.
   */
  hidden?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        path: "/",
        icon: LayoutDashboard,
        permission: "self:portal",
        end: true,
      },
      {
        label: "Admin Overview",
        path: "/admin",
        icon: LayoutDashboard,
        permission: "reports:read",
        end: true,
      },
    ],
  },
  {
    id: "money",
    label: "Money Management",
    items: [
      {
        label: "My Wallets",
        path: "/wallets",
        icon: Wallet,
        permission: "self:portal",
      },
      {
        label: "Transfers",
        path: "/transfers",
        icon: ArrowLeftRight,
        permission: "self:portal",
      },
      {
        label: "Transactions",
        path: "/transactions",
        icon: Receipt,
        permission: "self:portal",
      },
      {
        label: "Savings Goals",
        path: "/savings-goals",
        icon: PiggyBank,
        permission: "self:portal",
      },
      {
        label: "Payment Methods",
        path: "/payment-methods",
        icon: CreditCard,
        permission: "self:portal",
      },
      {
        label: "Statements & Reports",
        path: "/statements",
        icon: FileText,
        permission: "self:portal",
      },
      {
        label: "Transfer Templates",
        path: "/transfer-templates",
        icon: LayoutTemplate,
        permission: "self:portal",
      },
      {
        label: "Spending Insights",
        path: "/insights",
        icon: BarChart3,
        permission: "self:portal",
      },
    ],
  },
  {
    id: "personal",
    label: "Personal",
    items: [
      {
        label: "Notifications",
        path: "/notifications",
        icon: Bell,
        permission: "self:portal",
      },
      {
        label: "Security Center",
        path: "/security",
        icon: ShieldCheck,
        permission: "self:portal",
      },
      {
        label: "Identity Verification",
        path: "/kyc",
        icon: BadgeCheck,
        permission: "self:portal",
      },
      {
        label: "Privacy & Data",
        path: "/privacy",
        icon: LockKeyhole,
        permission: "self:portal",
      },
      {
        label: "Profile & Settings",
        path: "/profile",
        icon: UserRound,
        permission: "self:portal",
      },
      {
        label: "Support Center",
        path: "/support",
        icon: MessageCircle,
        permission: "self:portal",
      },
      {
        label: "Help Center",
        path: "/help",
        icon: LifeBuoy,
        permission: "self:portal",
      },
    ],
  },
  {
    id: "customer-management",
    label: "Customer Management",
    items: [
      {
        label: "User Management",
        path: "/admin/users",
        icon: Users,
        permission: "customers:read",
      },
      {
        label: "Identity Review",
        path: "/admin/kyc",
        icon: BadgeCheck,
        permission: "kyc:read",
      },
      {
        label: "Support Desk",
        path: "/admin/support",
        icon: LifeBuoy,
        permission: "support:read",
      },
    ],
  },
  {
    id: "financial-operations",
    label: "Financial Operations",
    items: [
      {
        label: "Wallet Management",
        path: "/admin/wallets",
        icon: Wallet,
        permission: "wallets:read",
      },
      {
        label: "Transfer Monitoring",
        path: "/admin/transfers",
        icon: ArrowLeftRight,
        permission: "transactions:read",
      },
      {
        label: "Transactions",
        path: "/admin/transactions",
        icon: Receipt,
        permission: "transactions:read",
      },
      {
        label: "Refunds",
        path: "/admin/refunds",
        icon: RotateCcw,
        permission: "refunds:read",
      },
      {
        label: "Settlement & Reconciliation",
        path: "/admin/settlements",
        icon: Scale,
        permission: "settlements:read",
      },
      {
        label: "Financial Reports",
        path: "/admin/reports",
        icon: BarChart3,
        permission: "reports:read",
      },
      {
        label: "Business Intelligence",
        path: "/admin/bi",
        icon: BarChart3,
        permission: "bi:read",
        hidden: true,
      },
      {
        label: "Ledger Reconciliation",
        path: "/admin/reconciliation",
        icon: Scale,
        permission: "reports:read",
        hidden: true,
      },
    ],
  },
  {
    id: "risk-compliance",
    label: "Risk & Compliance",
    items: [
      {
        label: "Fraud & Risk Monitoring",
        path: "/admin/fraud",
        icon: ShieldAlert,
        permission: "fraud:read",
      },
      {
        label: "Compliance Cases",
        path: "/admin/compliance",
        icon: ShieldAlert,
        permission: "compliance:read",
      },
      {
        label: "Transaction Rules & Limits",
        path: "/admin/rules",
        icon: SlidersHorizontal,
        permission: "rules:read",
      },
    ],
  },
  {
    id: "security-governance",
    label: "Security & Governance",
    items: [
      {
        label: "Roles & Permissions",
        path: "/admin/roles",
        icon: KeyRound,
        permission: "roles:read",
      },
      {
        label: "Audit Logs",
        path: "/admin/audit",
        icon: ClipboardList,
        permission: "audit:read",
      },
      {
        label: "Security Events",
        path: "/admin/security",
        icon: Activity,
        permission: "security:read",
      },
      {
        label: "Privacy & Retention",
        path: "/admin/privacy",
        icon: LockKeyhole,
        permission: "privacy:read",
        hidden: true,
      },
    ],
  },
  {
    id: "platform-operations",
    label: "Platform Operations",
    items: [
      {
        label: "Operations & Monitoring",
        path: "/admin/operations",
        icon: Activity,
        permission: "transactions:read",
      },
      {
        label: "Infrastructure & Observability",
        path: "/admin/infrastructure",
        icon: Server,
        permission: "infrastructure:read",
      },
      {
        label: "Background Jobs & Queues",
        path: "/admin/jobs",
        icon: ListChecks,
        permission: "jobs:read",
      },
      {
        label: "Bank & Payment Integrations",
        path: "/admin/integrations",
        icon: Landmark,
        permission: "integrations:read",
      },
      {
        label: "System Configuration",
        path: "/admin/configuration",
        icon: Settings,
        permission: "settings:read",
      },
      {
        label: "Platform Settings",
        path: "/admin/settings",
        icon: Settings,
        permission: "settings:read",
        hidden: true,
      },
      {
        label: "System Health",
        path: "/admin/system",
        icon: Server,
        permission: "system:read",
        hidden: true,
      },
    ],
  },
];

export function visibleNavGroups(
  user: AuthUser | null | undefined,
): NavGroup[] {
  if (!user) {
    return [];
  }

  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.hidden && can(user, item.permission),
    ),
  })).filter((group) => group.items.length > 0);
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.end) {
    return pathname === item.path;
  }

  return (
    pathname === item.path || pathname.startsWith(`${item.path}/`)
  );
}

export function resolveBreadcrumbs(pathname: string): string[] {
  let match:
    | { group: NavGroup; item: NavItem }
    | undefined;

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (!isNavItemActive(item, pathname)) {
        continue;
      }

      if (!match || item.path.length > match.item.path.length) {
        match = { group, item };
      }
    }
  }

  if (!match) {
    return ["SentinelPay"];
  }

  const crumbs = [match.group.label, match.item.label];

  if (
    match.item.path !== "/" &&
    pathname !== match.item.path &&
    !match.item.end
  ) {
    crumbs.push("Details");
  }

  return crumbs;
}
