
import type { Role } from "@/types/auth";

export type NavigationItem = {
  label: string;
  href: string;
  roles: Role[];
  implemented: boolean;
};

const allRoles: Role[] = [
  "customer",
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin",
];

const staffRoles: Role[] = [
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin",
];

export const navigationItems: NavigationItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    roles: allRoles,
    implemented: true,
  },
  {
    label: "Wallets",
    href: "/wallets",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Beneficiaries",
    href: "/beneficiaries",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Transfers",
    href: "/transfers",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Payments",
    href: "/payments",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Transactions",
    href: "/transactions",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Statements",
    href: "/statements",
    roles: ["customer"],
    implemented: true,
  },
  {
    label: "Disputes",
    href: "/disputes",
    roles: allRoles,
    implemented: true,
  },
  {
    label: "Notifications",
    href: "/notifications",
    roles: allRoles,
    implemented: true,
  },
  {
    label: "AI Assistant",
    href: "/assistant",
    roles: allRoles,
    implemented: true,
  },
  {
    label: "Agent Workflows",
    href: "/agents",
    roles: allRoles,
    implemented: true,
  },
  {
    label: "Operations",
    href: "/operations",
    roles: [
      "operations_analyst",
      "finance_admin",
      "platform_admin",
    ],
    implemented: true,
  },
  {
    label: "Reconciliation",
    href: "/reconciliation",
    roles: [
      "operations_analyst",
      "finance_admin",
      "platform_admin",
    ],
    implemented: true,
  },
  {
    label: "Support Workspace",
    href: "/support",
    roles: staffRoles,
    implemented: true,
  },
  {
    label: "Audit Logs",
    href: "/audit",
    roles: [
      "finance_admin",
      "platform_admin",
    ],
    implemented: true,
  },
];

export function navigationForRole(role: Role) {
  return navigationItems.filter(
    item => item.roles.includes(role)
  );
}

export function canAccessRoute(
  role: Role,
  href: string
) {
  return navigationItems.some(
    item =>
      item.href === href &&
      item.roles.includes(role)
  );
}
