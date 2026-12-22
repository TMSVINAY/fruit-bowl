'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Bike,
  CalendarDays,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Repeat,
  Sparkles,
  Truck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '@/components/logo';
import { RealtimeListener } from '@/components/realtime-listener';
import { cn, initials } from '@/lib/format';

type Role = 'ADMIN' | 'CUSTOMER' | 'DELIVERY_BOY';

type NavItem = { href: string; label: string; icon: LucideIcon };

const NAV: Record<Role, NavItem[]> = {
  ADMIN: [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard },
    { href: '/admin/menu', label: 'Weekly Menu', icon: CalendarDays },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: Repeat },
    { href: '/admin/orders', label: 'Orders & Delivery', icon: Truck },
    { href: '/admin/delivery-boys', label: 'Delivery Partners', icon: Bike },
    { href: '/admin/customers', label: 'Customers', icon: Users },
    { href: '/admin/inventory', label: 'Inventory', icon: Package },
    { href: '/admin/plans', label: 'Plans & Pricing', icon: Sparkles },
    { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { href: '/admin/activity', label: 'Activity Log', icon: History },
  ],
  CUSTOMER: [
    { href: '/customer', label: 'Overview', icon: LayoutDashboard },
    { href: '/customer/menu', label: 'Weekly Menu', icon: CalendarDays },
    { href: '/customer/plans', label: 'Plans', icon: Sparkles },
    { href: '/customer/subscription', label: 'My Subscription', icon: Repeat },
    { href: '/customer/orders', label: 'Deliveries', icon: Truck },
    { href: '/customer/payments', label: 'Payments', icon: CreditCard },
    { href: '/customer/addresses', label: 'Addresses', icon: MapPin },
    { href: '/customer/notifications', label: 'Notifications', icon: Bell },
  ],
  DELIVERY_BOY: [
    { href: '/delivery', label: 'Today', icon: Truck },
    { href: '/delivery/history', label: 'History', icon: History },
  ],
};

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrator',
  CUSTOMER: 'Customer',
  DELIVERY_BOY: 'Delivery Partner',
};

function isActive(pathname: string, href: string, root: string): boolean {
  if (href === root) return pathname === root;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  role,
  user,
  unreadCount = 0,
  children,
}: {
  role: Role;
  user: { name: string; email: string | null; mobile: string };
  unreadCount?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const items = NAV[role];
  const root = role === 'ADMIN' ? '/admin' : role === 'CUSTOMER' ? '/customer' : '/delivery';

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  async function logout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } finally {
      window.location.assign(role === 'ADMIN' ? '/admin/login' : role === 'DELIVERY_BOY' ? '/delivery/login' : '/login');
    }
  }

  // Mobile-first delivery partner shell
  if (role === 'DELIVERY_BOY') {
    return (
      <div className="min-h-screen bg-[#F5F5EF] pb-24">
        <RealtimeListener role="DELIVERY_BOY" />
        <header className="sticky top-0 z-30 border-b border-line/80 bg-cream/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
            <Logo href="/delivery" compact />
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-forest-900 ring-1 ring-line sm:inline-flex">
                <Bike className="h-3.5 w-3.5 text-gold-600" /> {user.name}
              </span>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-muted transition hover:border-red-200 hover:text-red-600"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-5">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <div className="mx-auto grid max-w-md grid-cols-2">
            {items.map((item) => {
              const active = isActive(pathname, item.href, root);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex flex-col items-center gap-1 px-4 py-3 text-[11px] font-bold transition',
                    active ? 'text-forest-900' : 'text-muted hover:text-forest-800',
                  )}
                >
                  <span className={cn('grid h-8 w-14 place-items-center rounded-full transition', active && 'bg-forest-900 text-white')}>
                    <item.icon className="h-[18px] w-[18px]" />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  const isAdmin = role === 'ADMIN';
  return (
    <div className="min-h-screen bg-[#F6F5EF]">
      <RealtimeListener role={role} />
      {open && <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-forest-950/50 backdrop-blur-[2px] lg:hidden" />}

      <aside
        suppressHydrationWarning
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[min(276px,88vw)] flex-col transition-transform duration-300 ease-out lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
          isAdmin ? 'bg-forest-950 text-white' : 'border-r border-line bg-white text-ink',
        )}
      >
        <div className={cn('flex h-[76px] items-center justify-between px-5', isAdmin ? 'border-b border-white/10' : 'border-b border-line')}>
          <Logo href={root} variant={isAdmin ? 'light' : 'dark'} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn('grid h-9 w-9 place-items-center rounded-full lg:hidden', isAdmin ? 'bg-white/10 text-white' : 'bg-forest-50 text-forest-900')}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="menu-scroll flex-1 overflow-y-auto px-3 py-5">
          <p className={cn('mb-2 px-3 text-[9.5px] font-extrabold uppercase tracking-[0.22em]', isAdmin ? 'text-forest-200/45' : 'text-muted/70')}>
            {isAdmin ? 'Business control' : 'Your fruit ritual'}
          </p>
          <nav className="space-y-1">
            {items.map((item) => {
              const active = isActive(pathname, item.href, root);
              const badge = item.href === '/customer/notifications' && unreadCount > 0 ? unreadCount : null;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition',
                    isAdmin
                      ? active
                        ? 'bg-white/[0.11] text-white shadow-[inset_2px_0_0_#D3A94B]'
                        : 'text-forest-100/65 hover:bg-white/[0.06] hover:text-white'
                      : active
                        ? 'bg-forest-50 text-forest-950'
                        : 'text-muted hover:bg-forest-50/70 hover:text-forest-900',
                  )}
                >
                  <item.icon
                    className={cn(
                      'h-[18px] w-[18px] shrink-0 transition',
                      isAdmin ? (active ? 'text-gold-300' : 'text-forest-200/55 group-hover:text-gold-300') : active ? 'text-forest-700' : 'text-muted/80 group-hover:text-forest-700',
                    )}
                    strokeWidth={1.9}
                  />
                  <span className="flex-1">{item.label}</span>
                  {badge !== null && (
                    <span className={cn('grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-extrabold', isAdmin ? 'bg-gold-400 text-forest-950' : 'bg-gold-400 text-forest-950')}>
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {isAdmin ? (
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.05] p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-300">Sunday rule</p>
              <p className="mt-1.5 text-xs leading-relaxed text-forest-100/70">
                No orders, assignments or deliveries on Sundays. Monthly plans always count 30 actual delivery days.
              </p>
            </div>
          ) : (
            <div className="mt-6 overflow-hidden rounded-2xl bg-forest-900 p-4 text-white">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-300">Freshness note</p>
              <p className="mt-1.5 text-xs leading-relaxed text-forest-100/80">
                We deliver Monday to Saturday. Sunday is a rest day for our farmers and your doorstep.
              </p>
            </div>
          )}
        </div>

        <div className={cn('p-4', isAdmin ? 'border-t border-white/10' : 'border-t border-line')}>
          <div className="flex items-center gap-3">
            <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-extrabold', isAdmin ? 'bg-gold-400 text-forest-950' : 'bg-forest-100 text-forest-800')}>
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('truncate text-sm font-bold', isAdmin ? 'text-white' : 'text-forest-950')}>{user.name}</p>
              <p className={cn('truncate text-[11px]', isAdmin ? 'text-forest-100/55' : 'text-muted')}>{ROLE_LABEL[role]}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              title="Sign out"
              className={cn(
                'grid h-9 w-9 shrink-0 place-items-center rounded-full transition',
                isAdmin ? 'bg-white/[0.07] text-forest-100/75 hover:bg-white/15 hover:text-white' : 'bg-forest-50 text-forest-800 hover:bg-red-50 hover:text-red-600',
              )}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[276px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line/70 bg-[#F6F5EF]/88 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-forest-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-600">{isAdmin ? 'Fruit Bowl Operations' : 'Fruit Bowl Membership'}</p>
              <p className="text-sm font-bold text-forest-950">{isAdmin ? 'Admin workspace' : 'Freshness, on schedule'}</p>
            </div>
            <span className="font-display text-lg font-semibold text-forest-950 sm:hidden">Fruit Bowl</span>
          </div>
          <div className="flex items-center gap-2">
            {role === 'CUSTOMER' && (
              <Link
                href="/customer/notifications"
                className="relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-forest-800 transition hover:border-forest-200 hover:bg-forest-50"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold-400 px-1 text-[10px] font-extrabold text-forest-950 ring-2 ring-[#F6F5EF]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>
            )}
            <div className="hidden items-center gap-2.5 rounded-xl border border-line bg-white py-1.5 pl-1.5 pr-3.5 md:flex">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-forest-900 text-[10px] font-extrabold text-gold-300">{initials(user.name)}</span>
              <div className="leading-tight">
                <p className="max-w-[140px] truncate text-xs font-bold text-forest-950">{user.name}</p>
                <p className="text-[10px] text-muted">{ROLE_LABEL[role]}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="hidden h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-xs font-bold text-muted transition hover:border-red-200 hover:text-red-600 lg:inline-flex"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
