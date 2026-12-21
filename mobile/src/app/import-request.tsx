import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from '@/components/text';
import { Button, Empty, Field, LoadState, Notice, Screen, text } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { importRequestMessage, parseImportRequest } from '@/lib/import-request';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';

/**
 * « Demander une importation » (owner, 2026-12-21, mockup approved): the client describes a
 * product not listed; it goes to the owner's import shop as a message in Messages.
 */
export default function ImportRequestScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const shop = useRequest('import-shop', () =>
    api<{ shop: { slug: string; name: string } | null }>('/api/v1/catalog/import-shop'),
  );
  const [fields, setFields] = useState({ product: '', link: '', quantity: '1', budget: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'invalid' | 'failed' | null>(null);
  const set = (key: keyof typeof fields) => (value: string) =>
    setFields((now) => ({ ...now, [key]: value }));
  const request = parseImportRequest((key) => fields[key as keyof typeof fields] ?? '');

  async function send() {
    const target = shop.data?.shop;
    if (!request) return setFailure('invalid');
    if (!target) return setFailure('failed');
    setBusy(true);
    setFailure(null);
    try {
      const thread = await session.request<{ id: string }>(
        `/api/v1/shop-chat/shops/${encodeURIComponent(target.slug)}`,
        { method: 'POST', body: { body: importRequestMessage(request, locale) } },
      );
      router.replace(`/messages/chat?thread=${thread.id}`);
    } catch {
      setFailure('failed');
    } finally {
      setBusy(false);
    }
  }

  if (!customer)
    return (
      <Screen>
        <Empty
          icon="airplane-outline"
          text={say(locale, [
            'Connectez-vous pour demander une importation.',
            'سجّل الدخول لطلب استيراد منتج.',
            'Sign in to request an import.',
          ])}
        />
        <Button
          label={say(locale, ['Se connecter', 'تسجيل الدخول', 'Sign in'])}
          onPress={() => router.push('/login')}
        />
      </Screen>
    );
  return (
    <Screen>
      <LoadState
        loading={shop.loading && !shop.data}
        error={shop.data ? undefined : shop.error}
        onRetry={() => void shop.reload()}
      />
      {shop.data?.shop ? (
        <Text style={text.muted}>
          {say(locale, [
            `Décrivez le produit : ${shop.data.shop.name} vous répond dans Messages avec un prix, un délai et l’acompte.`,
            `صف المنتج: يرد عليك ${shop.data.shop.name} في الرسائل بالسعر والمدة والعربون.`,
            `Describe the product: ${shop.data.shop.name} answers in Messages with a price, a delay and the deposit.`,
          ])}
        </Text>
      ) : null}
      <Field
        label={say(locale, [
          'Ce que vous cherchez',
          'ما الذي تبحث عنه',
          'What you are looking for',
        ])}
        value={fields.product}
        onChangeText={set('product')}
        multiline
        maxLength={600}
        placeholder={say(locale, [
          'Ex. : baskets Nike Air taille 42, noir',
          'مثال: حذاء Nike Air مقاس 42، أسود',
          'E.g. Nike Air sneakers size 42, black',
        ])}
      />
      <Field
        label={say(locale, [
          'Lien du produit (facultatif)',
          'رابط المنتج (اختياري)',
          'Product link (optional)',
        ])}
        value={fields.link}
        onChangeText={set('link')}
        autoCapitalize="none"
        keyboardType="url"
        placeholder="https://…"
        maxLength={500}
      />
      <Field
        label={say(locale, ['Quantité', 'الكمية', 'Quantity'])}
        value={fields.quantity}
        onChangeText={set('quantity')}
        keyboardType="number-pad"
        maxLength={3}
      />
      <Field
        label={say(locale, [
          'Budget (DA, facultatif)',
          'الميزانية (دج، اختياري)',
          'Budget (DA, optional)',
        ])}
        value={fields.budget}
        onChangeText={set('budget')}
        keyboardType="number-pad"
        maxLength={12}
      />
      {failure ? (
        <Notice tone="error">
          {failure === 'invalid'
            ? say(locale, [
                'Vérifiez la description (3 caractères au moins), le lien et la quantité.',
                'تحقق من الوصف (3 أحرف على الأقل) والرابط والكمية.',
                'Check the description (at least 3 characters), the link and the quantity.',
              ])
            : say(locale, [
                'Envoi impossible pour le moment. Réessayez.',
                'تعذّر الإرسال حاليًا. أعد المحاولة.',
                'Could not send right now. Try again.',
              ])}
        </Notice>
      ) : null}
      <Button
        label={say(locale, ['Envoyer la demande', 'إرسال الطلب', 'Send the request'])}
        busy={busy}
        disabled={!request || !shop.data?.shop}
        onPress={() => void send()}
      />
      <Text style={text.muted}>
        {say(locale, [
          'Réponse dans Messages. Rien n’est commandé tant que vous n’avez pas accepté le prix.',
          'الرد في الرسائل. لا يُطلب شيء حتى تقبل السعر.',
          'The answer comes in Messages. Nothing is ordered until you accept the price.',
        ])}
      </Text>
    </Screen>
  );
}
