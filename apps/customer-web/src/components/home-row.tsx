import { CaretRight } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/** A row of the home: its title, why it is there, and the way to all of it. */
export function HomeRow({
  id,
  title,
  hint,
  more = null,
  moreLabel,
  locale,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly hint?: string | undefined;
  readonly more?: string | null;
  readonly moreLabel?: string;
  readonly locale: Locale;
  readonly children: ReactNode;
}) {
  return (
    <section className="home-row" aria-labelledby={id}>
      <div className="home-row__head">
        <div>
          <h2 id={id}>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {more && (
          <Link href={more}>
            {moreLabel ?? lang(locale, 'Tout voir', 'عرض الكل', 'See all')}
            <CaretRight aria-hidden="true" size={14} weight="bold" className="flip-rtl" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
