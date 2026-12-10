'use client';

import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/** « Toutes les catégories »: a panel that closes outside, on Escape and on navigation. */
export function CategoryMenu({
  summary,
  children,
}: {
  readonly summary: ReactNode;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        menu.open = false;
        menu.querySelector('summary')?.focus();
        return;
      }
      if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details className="category-menu" ref={ref}>
      <summary className="category-menu__button">{summary}</summary>
      <div className="category-menu__panel">{children}</div>
    </details>
  );
}

/** The popular categories as chips, scrolled with arrows (shown only when there is more). */
export function CategoryChips({
  label,
  previous,
  next,
  children,
}: {
  readonly label: string;
  readonly previous: string;
  readonly next: string;
  readonly children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const scrolled = Math.abs(el.scrollLeft);
    setEdges({
      start: scrolled <= 2,
      end: scrolled + el.clientWidth >= el.scrollWidth - 2,
    });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);
  const move = (direction: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * 260, behavior: 'smooth' });
  };
  return (
    <div className="category-chips">
      {!edges.start && (
        <button
          type="button"
          className="category-chips__arrow is-start"
          onClick={() => move(-1)}
          aria-label={previous}
        >
          <CaretLeft aria-hidden="true" size={16} className="flip-rtl" />
        </button>
      )}
      <nav className="category-chips__row" ref={row} onScroll={measure} aria-label={label}>
        {children}
      </nav>
      {!edges.end && (
        <button
          type="button"
          className="category-chips__arrow is-end"
          onClick={() => move(1)}
          aria-label={next}
        >
          <CaretRight aria-hidden="true" size={16} className="flip-rtl" />
        </button>
      )}
    </div>
  );
}
