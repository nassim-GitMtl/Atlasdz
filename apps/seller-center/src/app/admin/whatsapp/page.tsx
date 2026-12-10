import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getWhatsAppLog } from '@/lib/admin';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { accessToken } from '@/lib/session';

/**
 * Admin › WhatsApp (owner, 2026-12-10): the latest WhatsApp messages to customers. Until the
 * Meta business number and keys are set, nothing is sent: each message is only logged.
 */
export default async function AdminWhatsApp({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getWhatsAppLog(token)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const status = {
    SENT: ['badge--good', lang(locale, 'Envoyé', 'أُرسل', 'Sent')],
    LOGGED: ['badge--plain', lang(locale, 'Noté seulement', 'مُسجَّل فقط', 'Logged only')],
    FAILED: ['badge--bad', lang(locale, 'Échec', 'فشل', 'Failed')],
  } as const;
  return (
    <Shell locale={locale} currentPath="/admin/whatsapp" signedIn>
      <div className="page-heading">
        <div>
          <h1>WhatsApp</h1>
          <p>
            {lang(
              locale,
              'Le suivi des commandes et les messages des boutiques, envoyés aux clients qui l’ont accepté.',
              'متابعة الطلبات ورسائل المتاجر، تُرسل إلى الزبائن الذين وافقوا.',
              'Order updates and shop messages, sent to customers who agreed.',
            )}
          </p>
        </div>
      </div>
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/whatsapp" />
      ) : (
        <>
          <p className={`notice ${result.data.sending ? 'success' : ''}`} role="status">
            {result.data.sending
              ? lang(locale, 'Envoi activé.', 'الإرسال مفعّل.', 'Sending is on.')
              : lang(
                  locale,
                  'Envoi désactivé : ajoutez le numéro WhatsApp Business et les clés Meta (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) et faites valider les modèles atlas_order_update et atlas_shop_message. D’ici là, chaque message est seulement noté ici.',
                  'الإرسال متوقف: أضف رقم واتساب للأعمال ومفاتيح Meta واعتمد النموذجين. حتى ذلك الحين تُسجَّل الرسائل هنا فقط.',
                  'Sending is off: add the WhatsApp Business number and Meta keys and get the two templates approved. Until then each message is only logged here.',
                )}
          </p>
          <section className="panel">
            {result.data.items.length === 0 ? (
              <p className="panel--pad muted">
                {lang(locale, 'Aucun message pour l’instant.', 'لا رسائل بعد.', 'No messages yet.')}
              </p>
            ) : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="WhatsApp">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{lang(locale, 'Quand', 'متى', 'When')}</th>
                      <th scope="col">{lang(locale, 'Numéro', 'الرقم', 'Number')}</th>
                      <th scope="col">{lang(locale, 'Message', 'الرسالة', 'Message')}</th>
                      <th scope="col">{lang(locale, 'État', 'الحالة', 'State')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.items.map((item) => (
                      <tr key={item.id}>
                        <td className="muted">{relativeTime(item.createdAt, locale)}</td>
                        <td dir="ltr">{item.toPhone}</td>
                        <td>
                          {item.template === 'atlas_shop_message'
                            ? `${item.params[0]} : « ${item.params[2]} »`
                            : `#${item.params[0]} · ${item.params[1]} : ${item.params[2]}`}{' '}
                          {item.sellerOrderId && (
                            <Link href={href(`/admin/orders/${item.sellerOrderId}`, locale)}>
                              {lang(locale, 'commande', 'الطلب', 'order')}
                            </Link>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${status[item.status][0]}`}
                            title={item.note ?? undefined}
                          >
                            {status[item.status][1]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
