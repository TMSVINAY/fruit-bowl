import Link from 'next/link';
import { Salad } from 'lucide-react';
import { cn } from '@/lib/format';

export function Logo({
  variant = 'dark',
  compact = false,
  href = '/',
  className,
}: {
  variant?: 'dark' | 'light';
  compact?: boolean;
  href?: string;
  className?: string;
}) {
  return (
    <Link href={href} className={cn('inline-flex shrink-0 items-center gap-2 sm:gap-2.5', className)} aria-label="Fruit Bowl home">
      <span
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-xl shadow-sm sm:h-10 sm:w-10 sm:rounded-[14px]',
          variant === 'light' ? 'bg-white/10 text-gold-300 ring-1 ring-white/15' : 'bg-forest-900 text-gold-300',
        )}
      >
        <Salad className="h-[19px] w-[19px] sm:h-[21px] sm:w-[21px]" strokeWidth={1.9} />
      </span>
      <span className="leading-none">
        <span
          className={cn(
            'block font-display text-[19px] font-semibold leading-none tracking-[-0.02em] sm:text-[21px]',
            variant === 'light' ? 'text-white' : 'text-forest-950',
          )}
        >
          Fruit Bowl
        </span>
        {!compact && (
          <span
            className={cn(
              'mt-1 hidden text-[8.5px] font-extrabold uppercase tracking-[0.24em] sm:block',
              variant === 'light' ? 'text-gold-300/90' : 'text-gold-600',
            )}
          >
            Freshness Delivered
          </span>
        )}
      </span>
    </Link>
  );
}
