import type { Permission } from '@fixit/api-client';
import type { LucideIcon } from 'lucide-react';
import { LayoutDashboard, CalendarCheck, Users, Wrench, Layers, Package, CreditCard, BarChart3, Settings, CalendarRange, Tag, Wallet, Star, ShieldCheck, Image, Percent, ShoppingBag, MessageSquare, LifeBuoy } from 'lucide-react';

export interface NavItem { label: string; to: string; icon: LucideIcon; permission: Permission; children?: { label: string; to: string; permission: Permission }[] }

/** Sidebar structure from the proposal: Dashboard, Bookings, Customers, Technicians, Services & pricing, Products, Payments, Reports, Settings. */
export const NAV: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard:view' },
  { label: 'Bookings', to: '/bookings', icon: CalendarCheck, permission: 'bookings:view', children: [
    { label: 'All bookings', to: '/bookings', permission: 'bookings:view' },
    { label: 'Scheduling board', to: '/scheduling', permission: 'bookings:view' },
  ] },
  { label: 'Customers', to: '/customers', icon: Users, permission: 'customers:view' },
  { label: 'Technicians', to: '/technicians', icon: Wrench, permission: 'technicians:view' },
  { label: 'Services & pricing', to: '/services', icon: Layers, permission: 'services:view', children: [
    { label: 'Services', to: '/services', permission: 'services:view' },
    { label: 'Categories', to: '/services/categories', permission: 'services:view' },
    { label: 'Service areas', to: '/services/areas', permission: 'services:view' },
    { label: 'Commission rules', to: '/pricing', permission: 'pricing:view' },
    { label: 'Coupons', to: '/coupons', permission: 'coupons:view' },
    { label: 'Banners', to: '/banners', permission: 'banners:view' },
  ] },
  { label: 'Products', to: '/products', icon: Package, permission: 'products:view', children: [
    { label: 'Products', to: '/products', permission: 'products:view' },
    { label: 'Product categories', to: '/products/categories', permission: 'products:view' },
    { label: 'Orders', to: '/orders', permission: 'orders:view' },
  ] },
  { label: 'Payments', to: '/payments', icon: CreditCard, permission: 'payments:view', children: [
    { label: 'Transactions', to: '/payments', permission: 'payments:view' },
    { label: 'Payouts', to: '/payouts', permission: 'payouts:view' },
  ] },
  { label: 'Reviews & support', to: '/reviews', icon: Star, permission: 'reviews:view', children: [
    { label: 'Reviews', to: '/reviews', permission: 'reviews:view' },
    { label: 'Complaints', to: '/complaints', permission: 'reviews:view' },
    { label: 'Support tickets', to: '/support', permission: 'reviews:view' },
  ] },
  { label: 'Reports', to: '/reports', icon: BarChart3, permission: 'reports:view' },
  { label: 'Roles & users', to: '/roles', icon: ShieldCheck, permission: 'roles:view', children: [
    { label: 'Role matrix', to: '/roles', permission: 'roles:view' },
    { label: 'Admin users', to: '/roles/users', permission: 'roles:view' },
    { label: 'Audit log', to: '/roles/audit', permission: 'roles:view' },
  ] },
  { label: 'Settings', to: '/settings', icon: Settings, permission: 'settings:view' },
];

// Re-exported so feature pages can reuse icons consistently.
export const icons = { CalendarRange, Tag, Wallet, Image, Percent, ShoppingBag, MessageSquare, LifeBuoy };
