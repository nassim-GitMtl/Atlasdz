import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Card, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';

type StepKey = 'APPROVED' | 'PROFILE' | 'LEGAL' | 'DELIVERY' | 'PRODUCTS' | 'DETAILS';
interface Onboarding {
  readonly steps: readonly {
    key: StepKey;
    done: boolean;
    count?: number;
    fixSubmissionId?: string | null;
  }[];
  readonly done: number;
  readonly total: number;
}
type Words = readonly [fr: string, ar: string, en: string];
/** Step titles and where to do each one in the app (else on the Espace vendeur website). */
const STEPS: Record<StepKey, { title: Words; route?: string }> = {
  APPROVED: {
    title: [
      'Boutique validée par Atlas DZ',
      'موافقة Atlas DZ على المتجر',
      'Shop approved by Atlas DZ',
    ],
  },
  PROFILE: {
    title: [
      'Profil de la boutique (logo, description)',
      'ملف المتجر (الشعار، الوصف)',
      'Shop profile (logo, description)',
    ],
    route: '/seller/profile',
  },
  LEGAL: {
    title: ['Informations légales', 'المعلومات القانونية', 'Legal details'],
    route: '/seller/legal',
  },
  DELIVERY: { title: ['Livraison', 'التوصيل', 'Delivery'], route: '/seller/delivery' },
  PRODUCTS: {
    title: ['3 produits en vente', '3 منتجات معروضة للبيع', '3 products on sale'],
    route: '/seller/product/new',
  },
  DETAILS: {
    title: [
      'Fiches complètes (marque, modèle, description)',
      'بطاقات كاملة (العلامة، الطراز، الوصف)',
      'Complete pages (brand, model, description)',
    ],
  },
};

/** Shop set-up progress (owner, 2026-12-11): shown until every step is done. */
export function OnboardingCard() {
  const { locale } = useI18n();
  const session = useSession();
  const pick = (words: Words) =>
    locale === 'ar' ? words[1] : locale === 'en' ? words[2] : words[0];
  const progress = useRequest('seller-onboarding', () =>
    session.request<Onboarding>('/api/v1/seller/onboarding'),
  );
  // Back on the dashboard after a step: read the progress again.
  const reload = progress.reload;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const data = progress.data;
  if (!data || data.done >= data.total) return null;
  const percent = Math.round((data.done / data.total) * 100);
  return (
    <Card>
      <Text style={text.heading}>
        {pick([
          `Votre boutique est prête à ${percent} %`,
          `متجرك جاهز بنسبة ${percent}٪`,
          `Your shop is ${percent}% ready`,
        ])}
      </Text>
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      {data.steps
        .filter((step) => !step.done)
        .map((step) => {
          const info = STEPS[step.key];
          // Complete pages: open the first product still to complete.
          const route =
            step.key === 'DETAILS'
              ? step.fixSubmissionId
                ? `/seller/product/${step.fixSubmissionId}`
                : '/catalog'
              : info.route;
          // Only approval has nothing to do in the app: the shop waits for the team.
          const where = route ? null : pick(['En attente', 'قيد الانتظار', 'Waiting']);
          return (
            <Pressable
              key={step.key}
              accessibilityRole={route ? 'button' : 'text'}
              disabled={!route}
              onPress={() => route && router.push(route as never)}
              style={styles.row}
            >
              <Ionicons name="ellipse-outline" size={20} color={colors.muted} />
              <View style={styles.rowText}>
                <Text style={text.body}>{pick(info.title)}</Text>
                {where ? <Text style={text.muted}>{where}</Text> : null}
              </View>
              {route ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
            </Pressable>
          );
        })}
    </Card>
  );
}

const styles = StyleSheet.create({
  bar: { height: 8, borderRadius: 999, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999, backgroundColor: colors.olive },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  rowText: { flex: 1, gap: 2 },
});
