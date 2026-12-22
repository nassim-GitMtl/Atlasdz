import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteChrome } from '@/components/site-chrome';
import { ContactForm } from '@/components/contact-form';
import { getAccount } from '@/lib/account-api';
import { customerToken } from '@/lib/cart-api';
import { listContact } from '@/lib/contact-api';
import { contactWhen, orderChoices } from '@/lib/contact-copy';
import { listOrders } from '@/lib/orders-api';
import { lang, localizedHref, type SearchParams, resolveLocale } from '@/lib/i18n';

export const metadata: Metadata = { title: 'Contactez-nous — Atlas DZ' };

/**
 * « Contactez-nous » (owner, 2026-12-22): customers and visitors write to the Atlas team. A
 * visitor creates an account first; a guest account finishes it first.
 */
export default async function Contact({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  const account = token ? await getAccount(token).catch(() => null) : null;
  const ready = Boolean(token) && account !== null && account.guest !== true;
  const [list, orders] =
    ready && token
      ? await Promise.all([
          listContact(token).catch(() => null),
          listOrders(token, 50)
            .then((r) => orderChoices(r.items, locale))
            .catch(() => []),
        ])
      : [null, []];
  const login = (register: boolean) =>
    `${localizedHref('/login', locale, { next: '/contact' })}${register ? '#register' : ''}`;
  return (
    <SiteChrome locale={locale} pathname="/contact" searchParams={query}>
      <section className="page-container contact-page">
        <h1>{lang(locale, 'Contactez-nous', 'اتصل بنا', 'Contact us')}</h1>
        <p className="contact-intro">
          {lang(
            locale,
            'Une question, un souci avec une commande, ou envie de vendre sur Atlas DZ ? Écrivez à l’équipe : on vous répond par message, ici et dans l’app.',
            'سؤال، مشكلة في طلب، أو تريد البيع على أطلس؟ راسل الفريق: نردّ عليك برسالة، هنا وفي التطبيق.',
            'A question, a problem with an order, or want to sell on Atlas DZ? Write to the team: we answer by message, here and in the app.',
          )}
        </p>
        {!token || account === null ? (
          <div className="contact-card">
            <h2>
              {lang(
                locale,
                'Pour écrire, créez votre compte',
                'للكتابة، أنشئ حسابك',
                'To write, create your account',
              )}
            </h2>
            <p>
              {lang(
                locale,
                'Il faut un compte pour garder la conversation et recevoir la réponse. Ça prend une minute : email ou téléphone, et un mot de passe.',
                'يلزم حساب للاحتفاظ بالمحادثة واستلام الردّ. يستغرق ذلك دقيقة: بريد أو هاتف، وكلمة مرور.',
                'You need an account to keep the conversation and get the answer. It takes a minute: email or phone, and a password.',
              )}
            </p>
            <Link className="button button--primary" href={login(true)}>
              {lang(
                locale,
                'Créer mon compte et écrire',
                'إنشاء حسابي والكتابة',
                'Create my account and write',
              )}
            </Link>
            <Link className="button button--secondary" href={login(false)}>
              {lang(locale, 'J’ai déjà un compte', 'لديّ حساب', 'I already have an account')}
            </Link>
            <p className="contact-note">
              {lang(
                locale,
                'Après la connexion, vous revenez directement ici, au message.',
                'بعد تسجيل الدخول، تعود مباشرة إلى هنا.',
                'After signing in, you come straight back here.',
              )}
            </p>
          </div>
        ) : !ready ? (
          <div className="contact-card">
            <h2>
              {lang(
                locale,
                'Finalisez votre compte pour écrire',
                'أكمل حسابك للكتابة',
                'Finish your account to write',
              )}
            </h2>
            <p>
              {lang(
                locale,
                'Vous avez commandé sans compte. Choisissez un mot de passe pour garder la conversation, puis écrivez-nous.',
                'طلبت دون حساب. اختر كلمة مرور للاحتفاظ بالمحادثة، ثم راسلنا.',
                'You ordered without an account. Choose a password to keep the conversation, then write to us.',
              )}
            </p>
            <Link className="button button--primary" href={localizedHref('/account', locale)}>
              {lang(locale, 'Finaliser mon compte', 'إكمال حسابي', 'Finish my account')}
            </Link>
          </div>
        ) : (
          <>
            <div className="contact-card">
              <ContactForm locale={locale} orders={orders} />
            </div>
            <h2>{lang(locale, 'Mes conversations', 'محادثاتي', 'My conversations')}</h2>
            {list === null ? (
              <p className="contact-note">
                {lang(
                  locale,
                  'Conversations indisponibles pour le moment. Réessayez.',
                  'المحادثات غير متاحة حاليًا. أعد المحاولة.',
                  'Conversations unavailable right now. Try again.',
                )}
              </p>
            ) : list.items.length === 0 ? (
              <p className="contact-note">
                {lang(
                  locale,
                  'Aucune conversation pour l’instant.',
                  'لا توجد محادثات بعد.',
                  'No conversations yet.',
                )}
              </p>
            ) : (
              <ul className="contact-list">
                {list.items.map((ticket) => (
                  <li key={ticket.id}>
                    <Link
                      className={`contact-row ${ticket.unread ? 'is-unread' : ''}`}
                      href={localizedHref(`/contact/${ticket.id}`, locale)}
                    >
                      <strong>{ticket.subject}</strong>
                      <span>
                        {ticket.last?.author === 'STAFF'
                          ? `${lang(locale, 'Équipe Atlas', 'فريق أطلس', 'Atlas team')} : `
                          : ''}
                        {ticket.last?.body ?? ''} ·{' '}
                        <time dateTime={ticket.updatedAt}>
                          {contactWhen(ticket.updatedAt, locale)}
                        </time>
                      </span>
                      {ticket.unread && (
                        <span className="contact-badge">
                          {lang(locale, 'Nouveau', 'جديد', 'New')}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </SiteChrome>
  );
}
