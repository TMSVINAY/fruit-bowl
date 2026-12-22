import Link from 'next/link';
import { ArrowLeft, Leaf, ShieldCheck, Truck, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/logo';
import { LoginPanels, type RoleKey } from '@/components/login-panels';

type ScreenCopy = {
  badge: string;
  badgeIcon: LucideIcon;
  title: string;
  description: string;
  perks: Array<{ icon: LucideIcon; text: string }>;
};

const COPY: Record<RoleKey, ScreenCopy> = {
  CUSTOMER: {
    badge: 'Secure customer sign in',
    badgeIcon: Leaf,
    title: 'Welcome back to Fruit Bowl.',
    description:
      "Sign in to see this week's menu, track your deliveries, pause or skip bowls, and manage payments and addresses.",
    perks: [
      { icon: ShieldCheck, text: 'Private account access' },
      { icon: Leaf, text: 'Encrypted sessions' },
      { icon: Truck, text: 'Monday–Saturday deliveries' },
    ],
  },
  ADMIN: {
    badge: 'Staff access only',
    badgeIcon: ShieldCheck,
    title: 'Admin sign in.',
    description: 'Restricted area for Fruit Bowl store administrators. Do not share this address with customers.',
    perks: [
      { icon: ShieldCheck, text: 'Role-based access' },
      { icon: Leaf, text: 'Audit logged' },
    ],
  },
  DELIVERY_BOY: {
    badge: 'Delivery partner access',
    badgeIcon: Truck,
    title: 'Delivery partner sign in.',
    description: "Sign in to see today's route, update delivery status and check your history. Accounts are created by the Fruit Bowl team.",
    perks: [
      { icon: Truck, text: 'Assigned orders only' },
      { icon: ShieldCheck, text: 'Role-based access' },
    ],
  },
};

export function LoginScreen({
  role,
  showDemoHints,
  highlight,
  denied,
}: {
  role: RoleKey;
  showDemoHints: boolean;
  highlight?: boolean;
  denied?: boolean;
}) {
  const copy = COPY[role];
  const BadgeIcon = copy.badgeIcon;

  return (
    <div className="relative min-h-screen overflow-hidden bg-cream">
      <div className="pointer-events-none absolute -left-40 top-24 h-96 w-96 rounded-full bg-forest-100/70 blur-3xl animate-aurora" />
      <div className="pointer-events-none absolute -right-36 bottom-0 h-[28rem] w-[28rem] rounded-full bg-gold-100/60 blur-3xl animate-aurora-slow" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-emerald-200/30 blur-3xl animate-aurora" style={{ animationDelay: '-8s' }} />

      <header className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between gap-2 px-4 py-4 sm:px-8 sm:py-5">
        <Logo />
        <Link href="/" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-2 text-xs font-bold text-forest-800 transition hover:bg-forest-50 sm:gap-2 sm:px-4 sm:text-sm">
          <ArrowLeft className="h-4 w-4" /> Back to home
        </Link>
      </header>

      <main className="relative z-10 mx-auto max-w-[1320px] px-4 pb-8 pt-2 sm:px-8 sm:pb-16 sm:pt-4">
        <div className="animate-fade-up mx-auto mb-5 max-w-3xl text-center sm:mb-10">
          <div className="mb-4 inline-flex max-w-full items-center gap-2 rounded-full border border-gold-200 bg-white/70 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-gold-700 shadow-sm sm:px-4 sm:text-[11px] sm:tracking-[0.17em]">
            <BadgeIcon className="h-3.5 w-3.5 shrink-0" /> <span>{copy.badge}</span>
          </div>
          <h1 className="font-display text-[1.7rem] font-medium leading-[1.05] tracking-[-0.035em] text-forest-950 min-[400px]:text-[2rem] sm:text-5xl">
            {copy.title}
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-xs leading-relaxed text-muted sm:mt-4 sm:text-sm sm:text-[15px]">{copy.description}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-bold text-forest-800 sm:mt-5 sm:gap-x-6 sm:gap-y-2 sm:text-xs">
            {copy.perks.map((perk) => (
              <span key={perk.text} className="inline-flex items-center gap-1.5">
                <perk.icon className="h-4 w-4 text-gold-600" /> {perk.text}
              </span>
            ))}
          </div>
        </div>

        <div className="animate-fade-up" style={{ animationDelay: '120ms' }}>
          <LoginPanels only={role} highlight={highlight ? role.toLowerCase() : undefined} denied={denied} showDemoHints={showDemoHints} />
        </div>

        <p className="mt-10 text-center text-xs text-muted">
          Need help signing in? Write to{' '}
          <a href="mailto:hello@fruitbowl.in" className="font-bold text-forest-800 underline decoration-gold-400 underline-offset-4">hello@fruitbowl.in</a>
        </p>
      </main>
    </div>
  );
}
