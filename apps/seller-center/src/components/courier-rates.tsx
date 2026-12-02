'use client';

import type { CourierProvider } from '@atlas/contracts';
import { useActionState, useEffect, useRef, useState } from 'react';
import {
  applyRateImportAction,
  continueRateImportAction,
  startRateImportAction,
} from '@/app/delivery/actions';
import { carrierName } from '@/lib/courier-copy';
import type { RateImport } from '@/lib/api';
import { lang, money, type Locale } from '@/lib/i18n';

/**
 * Imports the seller's own courier prices: read (in steps, the page continues by itself),
 * preview what changes, apply. Prices come only from the courier's account.
 */
export function CourierRates({
  locale,
  couriers,
  wilayas,
  initial,
}: {
  readonly locale: Locale;
  readonly couriers: readonly {
    readonly provider: CourierProvider;
    readonly host: string | null;
  }[];
  readonly wilayas: readonly { readonly code: string; readonly name: string }[];
  readonly initial: RateImport | null;
}) {
  const l = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [started, start, starting] = useActionState(startRateImportAction, {});
  const [stepped, step, stepping] = useActionState(continueRateImportAction, {});
  const [applied, apply, applying] = useActionState(applyRateImportAction, {});
  const [item, setItem] = useState<RateImport | null>(initial);
  const [restart, setRestart] = useState(false);
  useEffect(() => {
    if (started.item) {
      setItem(started.item);
      setRestart(false);
    }
  }, [started]);
  useEffect(() => {
    if (stepped.item) setItem(stepped.item);
  }, [stepped]);
  useEffect(() => {
    if (applied.item) setItem(applied.item);
  }, [applied]);
  // While the courier is being read, the next part is asked for by itself (not after an error).
  const stepForm = useRef<HTMLFormElement>(null);
  const stalled = Boolean(stepped.error);
  useEffect(() => {
    if (item?.status !== 'FETCHING' || stepping || stalled) return;
    const timer = setTimeout(() => stepForm.current?.requestSubmit(), 1200);
    return () => clearTimeout(timer);
  }, [item, stepping, stalled]);
  const name = (code: string) => wilayas.find((w) => w.code === code)?.name ?? code;
  const error = applied.error ?? stepped.error ?? started.error;
  const failure =
    item?.status === 'FAILED' && item.failure !== 'REPLACED'
      ? item.failure === 'COURIER_REFUSED'
        ? l(
            'Le transporteur refuse vos clés : reconnectez votre compte ci-dessus.',
            'شركة التوصيل ترفض مفاتيحك: أعد ربط حسابك أعلاه.',
            'The courier refuses your keys: reconnect your account above.',
          )
        : l(
            'Le transporteur ne répond pas. Réessayez dans quelques minutes.',
            'شركة التوصيل لا تستجيب. أعد المحاولة بعد دقائق.',
            'The courier is not answering. Try again in a few minutes.',
          )
      : null;
  const showStart = !item || item.status === 'APPLIED' || item.status === 'FAILED' || restart;
  const summary = item?.preview?.summary;
  return (
    <article className="seller-order-card" aria-labelledby="courier-rates-title">
      <h2 id="courier-rates-title">
        {l('Tarifs de votre transporteur', 'أسعار شركة التوصيل', 'Your courier’s prices')}
      </h2>
      <p>
        {l(
          'Lisez les prix de votre propre compte transporteur depuis la wilaya d’où partent vos colis. Vous voyez ce qui change avant d’appliquer ; les communes que le transporteur ne dessert pas sont désactivées.',
          'اقرأ أسعار حسابك لدى شركة التوصيل انطلاقًا من ولاية إرسال طرودك. ترى التغييرات قبل التطبيق؛ وتُعطَّل البلديات التي لا تخدمها الشركة.',
          'Read the prices of your own courier account from the wilaya your parcels leave. You see what changes before applying; communes the courier does not serve are switched off.',
        )}
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error === 'unavailable'
            ? l(
                'Service indisponible. Réessayez.',
                'الخدمة غير متاحة. أعد المحاولة.',
                'Service unavailable. Try again.',
              )
            : error === 'conflict'
              ? l(
                  'Cette lecture n’est plus à jour : recommencez.',
                  'هذه القراءة لم تعد محدّثة: أعد البدء.',
                  'This reading is out of date: start again.',
                )
              : l(
                  'Action refusée. Vérifiez la connexion du transporteur et vos droits.',
                  'تم رفض الإجراء. تحقق من ربط شركة التوصيل وصلاحياتك.',
                  'Refused. Check the courier connection and your access.',
                )}
        </p>
      )}
      {failure && (
        <p className="notice error" role="alert">
          {failure}
        </p>
      )}
      {item?.status === 'APPLIED' && (
        <p className="notice success" role="status">
          {l('Tarifs appliqués.', 'تم تطبيق الأسعار.', 'Prices applied.')}
          {applied.changed !== undefined &&
            ` ${applied.changed} ${l('réglages modifiés.', 'إعدادات معدَّلة.', 'settings changed.')}`}
        </p>
      )}
      {item?.status === 'FETCHING' && (
        <div role="status" aria-live="polite">
          <p>
            {l(
              'Lecture des tarifs du transporteur…',
              'جارٍ قراءة أسعار شركة التوصيل…',
              'Reading the courier’s prices…',
            )}{' '}
            {item.total !== null && `${item.done} / ${item.total} wilayas`}
          </p>
          <progress value={item.done} max={item.total ?? undefined} />
          <form ref={stepForm} action={step}>
            <input type="hidden" name="id" value={item.id} />
            <button className="button secondary small" type="submit" disabled={stepping}>
              {stalled
                ? l('Réessayer', 'أعد المحاولة', 'Try again')
                : l('Continuer', 'متابعة', 'Continue')}
            </button>
          </form>
        </div>
      )}
      {item?.status === 'READY' && summary && item.preview && (
        <section aria-labelledby="courier-rates-preview">
          <h3 id="courier-rates-preview">
            {l('Ce qui va changer', 'ما سيتغيّر', 'What will change')} ·{' '}
            {carrierName(
              item.provider,
              couriers.find((c) => c.provider === item.provider)?.host ?? null,
            )}
            , {l('depuis', 'من', 'from')} {name(item.fromWilaya)}
          </h3>
          <dl className="kv-list">
            <dt>{l('Wilayas livrées', 'ولايات مخدومة', 'Wilayas served')}</dt>
            <dd>{summary.wilayasServed}</dd>
            <dt>
              {l(
                'Wilayas non livrées (désactivées)',
                'ولايات غير مخدومة (معطَّلة)',
                'Wilayas not served (off)',
              )}
            </dt>
            <dd>{summary.wilayasOff}</dd>
            <dt>
              {l(
                'Communes avec leur propre prix',
                'بلديات بسعر خاص',
                'Communes with their own price',
              )}
            </dt>
            <dd>{summary.ownPrice}</dd>
            <dt>{l('Communes désactivées', 'بلديات معطَّلة', 'Communes switched off')}</dt>
            <dd>
              {summary.communesOff}
              {summary.unmatched > 0 &&
                ` (${summary.unmatched} ${l('introuvables chez le transporteur', 'غير موجودة لدى الشركة', 'not found at the courier')})`}
            </dd>
            <dt>
              {l('Wilayas avec point relais', 'ولايات بها مكتب استلام', 'Wilayas with a stop desk')}
            </dt>
            <dd>{summary.stopDesks}</dd>
          </dl>
          <details>
            <summary>{l('Prix par wilaya', 'السعر حسب الولاية', 'Price per wilaya')}</summary>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Wilaya</th>
                    <th scope="col" className="num">
                      {l('Domicile', 'المنزل', 'Home')}
                    </th>
                    <th scope="col" className="num">
                      {l('Point relais', 'مكتب الاستلام', 'Stop desk')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {item.preview.wilayas.map((w) => (
                    <tr key={w.code}>
                      <td>
                        {w.code} · {name(w.code)}
                      </td>
                      <td className="num">
                        {w.enabled
                          ? money(w.feeMinor, locale)
                          : l('Non livrée', 'غير مخدومة', 'Not served')}
                      </td>
                      <td className="num">
                        {w.deskMinor === null ? '—' : money(w.deskMinor, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {item.preview.unmatched.length > 0 && (
            <details>
              <summary>
                {l(
                  'Communes introuvables chez le transporteur (désactivées, à vérifier)',
                  'بلديات غير موجودة لدى الشركة (معطَّلة، للتحقق)',
                  'Communes not found at the courier (switched off, to check)',
                )}
              </summary>
              <p>{item.preview.unmatched.join(', ')}</p>
            </details>
          )}
          <form action={apply} className="form-actions">
            <input type="hidden" name="id" value={item.id} />
            <button className="button" type="submit" disabled={applying}>
              {l('Appliquer ces tarifs', 'تطبيق هذه الأسعار', 'Apply these prices')}
            </button>
            {!restart && (
              <button className="button secondary" type="button" onClick={() => setRestart(true)}>
                {l('Recommencer', 'إعادة البدء', 'Start again')}
              </button>
            )}
          </form>
        </section>
      )}
      {showStart && (
        <form action={start} className="auth-form">
          {couriers.length > 1 ? (
            <div className="field">
              <label htmlFor="rates-provider">{l('Transporteur', 'شركة التوصيل', 'Courier')}</label>
              <select id="rates-provider" name="provider" defaultValue={couriers[0]?.provider}>
                {couriers.map((c) => (
                  <option key={c.provider} value={c.provider}>
                    {carrierName(c.provider, c.host)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <input type="hidden" name="provider" value={couriers[0]?.provider} />
          )}
          <div className="field">
            <label htmlFor="rates-from">
              {l('Wilaya de départ des colis', 'ولاية إرسال الطرود', 'Wilaya your parcels leave')}
            </label>
            <select id="rates-from" name="fromWilaya" defaultValue={item?.fromWilaya ?? '16'}>
              {/* Couriers still number the 58 wilayas (before the 2026 law). */}
              {wilayas
                .filter((w) => Number(w.code) <= 58)
                .map((w) => (
                  <option key={w.code} value={w.code}>
                    {w.code} · {w.name}
                  </option>
                ))}
            </select>
          </div>
          <button className="button" type="submit" disabled={starting}>
            {starting
              ? l('Lecture…', 'جارٍ القراءة…', 'Reading…')
              : l(
                  'Lire les tarifs du transporteur',
                  'قراءة أسعار شركة التوصيل',
                  'Read the courier’s prices',
                )}
          </button>
        </form>
      )}
    </article>
  );
}
