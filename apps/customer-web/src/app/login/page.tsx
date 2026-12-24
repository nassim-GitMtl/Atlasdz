import { CheckCircle } from '@phosphor-icons/react/dist/ssr';
import { lang } from '@/lib/i18n';
import { localeOf } from '@/lib/page-meta';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { AuthForm } from '@/components/auth-forms';
import { CustomerSessionForm } from '@/components/cart-forms';
import { SiteChrome } from '@/components/site-chrome';
import { authCopy } from '@/lib/auth-copy';
import { customerLocalEnabled } from '@/lib/customer-security';
import type { SearchParams } from '@/lib/i18n';
import { resolveLocale } from '@/lib/i18n';

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return { title: lang(locale, 'Connexion', 'تسجيل الدخول', 'Sign in'), robots: { index: false } };
}

export default async function Login({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const t = authCopy[locale];
  const next = typeof params.next === 'string' ? params.next : '/cart';
  const local = customerLocalEnabled(process.env, (await headers()).get('host'));
  return (
    <SiteChrome locale={locale} pathname="/login" searchParams={params}>
      <section className="page-container auth-page">
        {/* The app's welcome card (owner, 2026-12-24). */}
        <header className="auth-welcome">
          <h1>
            {lang(locale, 'Bienvenue sur atlas dz', 'مرحبًا بك في atlas dz', 'Welcome to atlas dz')}
          </h1>
          <ul>
            {[
              lang(
                locale,
                'Commandez et payez à la livraison',
                'اطلب وادفع عند الاستلام',
                'Order and pay on delivery',
              ),
              lang(locale, 'Suivez vos commandes', 'تابع طلباتك', 'Follow your orders'),
              lang(locale, 'Écrivez aux boutiques', 'راسل المتاجر', 'Write to the shops'),
            ].map((line) => (
              <li key={line}>
                <CheckCircle aria-hidden="true" size={20} weight="fill" />
                {line}
              </li>
            ))}
          </ul>
        </header>
        <div className="auth-grid">
          <div className="cart-empty">
            <h2>{t.signIn}</h2>
            <p>{t.signInBody}</p>
            <AuthForm mode="login" locale={locale} next={next} />
          </div>
          <div className="cart-empty" id="register">
            <h2>{t.register}</h2>
            <p>{t.registerBody}</p>
            <AuthForm mode="register" locale={locale} next={next} />
          </div>
        </div>
        {/* « Contactez-nous » and import requests need a real account (owner, 2026-12-22): the
            answer comes back in Messages, so no guest order here. */}
        {!next.startsWith('/contact') && !next.startsWith('/import-request') && (
          <div className="cart-empty auth-guest">
            <h2>{t.guestTitle}</h2>
            <p>{t.guestBody}</p>
            <AuthForm mode="guest" locale={locale} next={next} />
          </div>
        )}
        {local && (
          <div className="cart-empty auth-local">
            <h2>{t.localTitle}</h2>
            <CustomerSessionForm locale={locale} />
          </div>
        )}
      </section>
    </SiteChrome>
  );
}
