import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, Check, MapPin, Sparkles } from 'lucide-react';
import { Logo } from '@/components/logo';
import { RegisterForm } from '@/components/register-form';

export const metadata: Metadata = { title: 'Create your account' };

const PERKS = [
  { icon: CalendarDays, title: '30 actual bowls monthly', text: 'Sundays never count toward your plan. Your end date adjusts automatically.' },
  { icon: MapPin, title: 'Pinpoint delivery', text: 'Drop your exact map pin, save multiple addresses and set a default.' },
  { icon: Sparkles, title: 'Flexible by design', text: 'Pause, resume or skip an upcoming bowl. Your paid deliveries move to the end.' },
];

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-cream lg:grid lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-forest-950 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full border-[36px] border-white/[0.04]" />
        <div className="pointer-events-none absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-gold-400/10 blur-2xl" />
        <div className="relative">
          <Logo variant="light" />
          <p className="mt-16 text-[11px] font-extrabold uppercase tracking-[0.22em] text-gold-300">Your daily fruit ritual</p>
          <h1 className="mt-4 max-w-lg font-display text-[3.1rem] font-medium leading-[1.02] tracking-[-0.035em] xl:text-[3.6rem]">
            A little bowl of <span className="italic text-gold-300">freshness,</span> every day.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-forest-100/70">
            Seasonal fruit, hand-cut and delivered to your door Monday to Saturday. Create your account, pick a plan and set your delivery pin.
          </p>

          <div className="mt-10 space-y-5">
            {PERKS.map((perk) => (
              <div key={perk.title} className="flex items-start gap-3.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.07] text-gold-300 ring-1 ring-white/10">
                  <perk.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{perk.title}</p>
                  <p className="mt-0.5 max-w-sm text-xs leading-relaxed text-forest-100/60">{perk.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mt-12 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.05] p-5">
          <img src="/images/bowls-trio.jpg" alt="Three fruit bowls of different sizes" className="h-40 w-full rounded-2xl object-cover" />
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-bold text-forest-100/80">
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-gold-300" /> Petite, Classic & Family bowls</span>
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-gold-300" /> Weekly & monthly plans</span>
          </div>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between gap-2 px-4 py-4 sm:px-8 sm:py-5 lg:hidden">
          <Logo />
          <Link href="/" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-bold text-forest-800 sm:text-sm">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </header>

        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-6 sm:px-8 lg:py-12">
          <div className="mb-7">
            <p className="eyebrow mb-2">Customer registration</p>
            <h2 className="font-display text-[1.85rem] font-medium leading-[1.08] tracking-[-0.03em] text-forest-950 min-[400px]:text-[2.2rem]">Create your Fruit Bowl account</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">
              It takes less than a minute. You will choose a plan and add your delivery address next.
            </p>
          </div>
          <div className="card p-5 sm:p-8">
            <RegisterForm />
          </div>
        </div>
      </main>
    </div>
  );
}
