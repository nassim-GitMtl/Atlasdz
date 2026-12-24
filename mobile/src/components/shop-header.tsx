import { router } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { imageUri, shareLink } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { nextStep, setupProgress, type NextStep, type OnboardingStep } from '@/lib/seller-hub';
import { colors, gap } from '@/lib/theme';
import type { SellerAccount } from '@/lib/types';

/** First letters of the first two words (« Dar Bazar » → « DB »). */
function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('') || '?'
  );
}

/**
 * Top of the seller « Compte » (redesign 2026-12-22): logo, name and status; while waiting for
 * approval the set-up progress and the next step; once online, view and share the shop.
 */
export function ShopHeader({
  seller,
  name,
  steps,
  onNext,
}: {
  readonly seller: SellerAccount;
  readonly name: string | null;
  readonly steps: readonly OnboardingStep[] | null;
  readonly onNext: (step: NextStep) => void;
}) {
  const { t, locale } = useI18n();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const title = name?.trim() || words('Ma boutique', 'متجري', 'My shop');
  const approved = seller.status === 'APPROVED';
  const pending = seller.status === 'PENDING_REVIEW';
  const status = approved
    ? words('Boutique en ligne', 'المتجر متاح', 'Shop online')
    : pending
      ? words('En attente de validation', 'في انتظار الموافقة', 'Waiting for approval')
      : t.seller[seller.status];
  const next = steps ? nextStep(steps) : null;
  const progress = steps ? setupProgress(steps) : null;
  const nextLabel: Record<NextStep, string> = {
    PROFILE: words(
      'Ajoutez la présentation de la boutique',
      'أضف تقديم المتجر',
      'Add your shop presentation',
    ),
    PHONE: words('Ajoutez un téléphone', 'أضف رقم هاتف', 'Add a phone number'),
    DELIVERY: words('Choisissez votre livraison', 'اختر طريقة التوصيل', 'Set up delivery'),
    PRODUCTS: words('Ajoutez votre premier produit', 'أضف منتجك الأول', 'Add your first product'),
    DETAILS: words(
      'Complétez vos fiches produit',
      'أكمل بطاقات منتجاتك',
      'Complete your product details',
    ),
  };
  const path = `/store/${seller.slug ?? ''}`;
  return (
    <View style={styles.block}>
      <View style={styles.top}>
        {seller.logoUrl ? (
          <Photo uri={imageUri(seller.logoUrl, 'small')} style={styles.logo} />
        ) : (
          <View style={[styles.logo, styles.initials]}>
            <Text style={styles.initialsText}>{initials(title)}</Text>
          </View>
        )}
        <View style={styles.identity}>
          <Text accessibilityRole="header" style={styles.name}>
            {title}
          </Text>
          <View
            style={[
              styles.pill,
              approved ? styles.pillGood : pending ? styles.pillWait : styles.pillBad,
            ]}
          >
            <Text style={styles.pillText}>{status}</Text>
          </View>
        </View>
      </View>
      {pending && progress && progress.total > 0 ? (
        <View style={styles.progress}>
          <Text style={styles.sub}>
            {words(
              `${progress.done} étape(s) sur ${progress.total}`,
              `${progress.done} من ${progress.total} خطوات`,
              `${progress.done} of ${progress.total} steps`,
            )}
          </Text>
          <View
            style={styles.track}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: progress.total, now: progress.done }}
          >
            <View style={[styles.fill, { width: `${(progress.done / progress.total) * 100}%` }]} />
          </View>
        </View>
      ) : null}
      {pending && next ? (
        <>
          <Text style={styles.next}>{nextLabel[next]}</Text>
          <Button
            variant="strong"
            label={words('Compléter maintenant', 'أكمل الآن', 'Complete now')}
            onPress={() => onNext(next)}
          />
        </>
      ) : pending ? (
        <Text style={styles.sub}>{t.seller.pendingNote}</Text>
      ) : null}
      {/* View / share stay the owner's, as before the redesign. */}
      {approved && seller.slug && seller.role !== 'STAFF' ? (
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button
              variant="strong"
              label={words('Voir ma boutique', 'عرض متجري', 'View my shop')}
              // The shop as its clients see it, in the app (owner, 2026-12-24).
              onPress={() => router.push(`/store/${seller.slug ?? ''}`)}
            />
          </View>
          <View style={styles.action}>
            <Button
              variant="secondary"
              label={words('Partager le lien', 'مشاركة الرابط', 'Share the link')}
              onPress={() => void Share.share({ message: shareLink(path, locale) })}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.navy, borderRadius: 14, padding: gap, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 56, height: 56, borderRadius: 14, backgroundColor: colors.card },
  initials: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navySub },
  initialsText: { fontSize: 20, fontWeight: '800', color: colors.amber },
  identity: { flex: 1, gap: 6 },
  name: { fontSize: 22, fontWeight: '800', color: colors.card },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillGood: { backgroundColor: colors.successSoft },
  pillWait: { backgroundColor: colors.warningSoft },
  pillBad: { backgroundColor: colors.dangerSoft },
  pillText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  progress: { gap: 6 },
  sub: { fontSize: 14, lineHeight: 20, color: '#c9d3ee' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.navySub, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.amber },
  next: { fontSize: 16, fontWeight: '700', color: colors.card },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flexGrow: 1, flexBasis: 140 },
});
