'use client';

import { CaretDown, UserCircle } from '@phosphor-icons/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The top bar's account menu (approved 2026-12-10): one round button opening the space, the
 * language, switching space, the account and signing out. Closes outside, on Escape, on navigation.
 */
export function AccountMenu({
  label,
  heading,
  children,
}: {
  readonly label: string;
  readonly heading: string;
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
    <details className="account-menu" ref={ref}>
      <summary className="account-menu__button" aria-label={label} title={label}>
        <UserCircle aria-hidden="true" size={24} />
        <CaretDown aria-hidden="true" size={12} />
      </summary>
      <div className="account-menu__panel" role="region" aria-label={label}>
        <p className="account-menu__heading">{heading}</p>
        {children}
      </div>
    </details>
  );
}

/** The languages as three small links, the current one marked. */
export function LanguageLinks({
  links,
}: {
  readonly links: readonly { href: string; code: string; name: string; current: boolean }[];
}) {
  return (
    <div className="account-menu__languages">
      {links.map((link) => (
        <Link
          key={link.code}
          href={link.href}
          hrefLang={link.code}
          lang={link.code}
          aria-current={link.current ? 'true' : undefined}
        >
          {link.name}
        </Link>
      ))}
    </div>
  );
}
