import { router } from 'expo-router';

import { Button, Notice } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { FAILURE_LABELS, failureReasonOf } from '@/lib/returns';
import type { SellerOrder } from '@/lib/types';

/** The customer's side of a parcel that goes back to the shop (owner, 2026-12-24). */
export function NotDelivered({ order }: { readonly order: SellerOrder }) {
  const { locale } = useI18n();
  const reason = failureReasonOf(order.history);
  const deposit = order.preorderImport?.depositMinor ?? 0;
  return (
    <>
      <Notice>
        {say(locale, [
          'Le colis n’a pas été livré et retourne à la boutique. Vous n’avez rien à payer.',
          'لم يُسلَّم الطرد ويعود إلى المتجر. لا يُستحق عليك أي دفع.',
          'The parcel was not delivered and goes back to the shop. You owe nothing.',
        ])}
        {reason
          ? `\n${say(locale, ['Raison indiquée', 'السبب المذكور', 'Reason given'])} : ${say(locale, FAILURE_LABELS[reason])}.`
          : ''}
        {deposit > 0
          ? `\n${say(locale, [
              `Votre acompte de ${formatMoney(deposit, locale)} est chez la boutique : voyez avec elle.`,
              `عربونك (${formatMoney(deposit, locale)}) لدى المتجر: تواصل معه.`,
              `Your ${formatMoney(deposit, locale)} deposit is with the shop: ask them about it.`,
            ])}`
          : ''}
      </Notice>
      <Button
        label={say(locale, [
          'Ce n’est pas exact ? Écrire à la boutique',
          'هذا غير صحيح؟ راسل المتجر',
          'Not right? Message the shop',
        ])}
        variant="secondary"
        onPress={() => router.push(`/messages/${order.id}?order=${order.orderId}`)}
      />
    </>
  );
}
