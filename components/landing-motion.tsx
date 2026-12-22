'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Wraps a server-rendered page and reveals `[data-reveal]` elements as they
 * scroll into view. Elements already in view are revealed immediately. When
 * the user prefers reduced motion, or IntersectionObserver is missing, every
 * element is shown at once and no `has-reveal` class is applied.
 *
 * After a reveal finishes, `data-reveal` is removed so the element falls back
 * to its normal transitions (for example the fast `.lift` hover lift) instead
 * of keeping the longer reveal transition and its stagger delay.
 */
export function MotionRoot({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (items.length === 0) return;

    const timers: number[] = [];
    const reveal = (el: HTMLElement) => {
      el.classList.add('is-revealed');
      timers.push(window.setTimeout(() => el.removeAttribute('data-reveal'), 1500));
    };

    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('is-revealed'));
      return;
    }

    document.documentElement.classList.add('has-reveal');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            reveal(entry.target as HTMLElement);
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );

    items.forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.95) {
        reveal(el);
      } else {
        observer.observe(el);
      }
    });

    return () => {
      observer.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
      document.documentElement.classList.remove('has-reveal');
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
