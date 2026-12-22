import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import {
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  text,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { fill, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { dinarsText, parseDinars, parseStock } from '@/lib/quick-edit';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { CatalogEntry, SellerOffer } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { withVariant } from '@/lib/collections';

type Problem = 'invalid' | 'conflict' | 'unavailable';

/** Price and stock of many offers on one screen; only changed rows are saved. */
export default function QuickUpdateScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const offers = useRequest('quick-offers', () =>
    session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
  );
  const catalog = useRequest('catalog-entries', () =>
    session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
  );
  // Live and pending offers; refused or suspended ones are corrected from their own screen.
  const editable = (offers.data?.items ?? []).filter(
    (offer) => offer.status === 'APPROVED' || offer.status === 'PENDING_REVIEW',
  );
  const [edits, setEdits] = useState<Record<string, { price?: string; stock?: string }>>({});
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const [summary, setSummary] = useState<{ saved: number; failed: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const title = (productId: string) => {
    const entry = catalog.data?.items.find((item) => item.id === productId);
    return entry ? localized(entry.title, locale) : '—';
  };
  const edit = (id: string, key: 'price' | 'stock', value: string) =>
    setEdits((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));

  // Grey « ✓ Enregistré » until a price or stock differs from the shop's (owner, 2026-12-21).
  const changed = editable.some((offer) => {
    const change = edits[offer.id];
    if (!change) return false;
    return (
      (change.price ?? dinarsText(offer.priceMinor)) !== dinarsText(offer.priceMinor) ||
      (change.stock ?? String(offer.availableQuantity)) !== String(offer.availableQuantity)
    );
  });

  async function save() {
    setBusy(true);
    setSummary(null);
    const found: Record<string, Problem> = {};
    let saved = 0;
    for (const offer of editable) {
      const change = edits[offer.id];
      if (!change) continue;
      const priceText = change.price ?? dinarsText(offer.priceMinor);
      const stockText = change.stock ?? String(offer.availableQuantity);
      if (
        priceText === dinarsText(offer.priceMinor) &&
        stockText === String(offer.availableQuantity)
      )
        continue;
      const priceMinor = parseDinars(priceText);
      const availableQuantity = parseStock(stockText);
      if (priceMinor === undefined || availableQuantity === undefined) {
        found[offer.id] = 'invalid';
        continue;
      }
      try {
        // The version loaded on this screen must still be current (no silent overwrite).
        const current = await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`);
        if (current.rowVersion !== offer.rowVersion) {
          found[offer.id] = 'conflict';
          continue;
        }
        await session.request(`/api/v1/seller/offers/${offer.id}`, {
          body: {
            priceMinor,
            availableQuantity,
            handlingDays: current.handlingDays,
            preorder: current.preorder ?? null,
            expectedVersion: offer.rowVersion,
          },
        });
        saved += 1;
      } catch (error) {
        found[offer.id] =
          error instanceof ApiError && error.status === 409
            ? 'conflict'
            : error instanceof ApiError && (error.status === 400 || error.status === 422)
              ? 'invalid'
              : 'unavailable';
      }
    }
    setProblems(found);
    setSummary({ saved, failed: Object.keys(found).length });
    if (saved > 0) {
      // Saved rows now show the server's values; failed ones keep what was typed.
      setEdits((current) =>
        Object.fromEntries(Object.entries(current).filter(([id]) => found[id] !== undefined)),
      );
      await offers.reload();
    }
    setBusy(false);
  }

  return (
    <Screen
      refreshing={offers.loading && !!offers.data}
      onRefresh={() => void offers.reload()}
      footer={
        editable.length > 0 ? (
          <SaveBar>
            <Button
              label={t.catalog.quickSave}
              busy={busy}
              saved={!changed}
              onPress={() => void save()}
            />
          </SaveBar>
        ) : undefined
      }
    >
      <ScreenHeader subtitle={t.catalog.quickNote} />
      <LoadState
        loading={offers.loading && !offers.data}
        error={offers.data ? undefined : offers.error}
        onRetry={() => void offers.reload()}
      />
      {editable.map((offer) => {
        const problem = problems[offer.id];
        const stockText = edits[offer.id]?.stock ?? String(offer.availableQuantity);
        // − / + next to the stock (redesign 2026-12-22); the field stays for big changes.
        const step = (by: number) => {
          const now = Number.parseInt(stockText, 10);
          edit(offer.id, 'stock', String(Math.max(0, (Number.isFinite(now) ? now : 0) + by)));
        };
        return (
          <Card key={offer.id}>
            <Text style={text.heading} numberOfLines={2}>
              {withVariant(title(offer.productId), offer.variantLabel)}
            </Text>
            {problem ? (
              <Notice tone="error">
                {problem === 'invalid'
                  ? t.catalog.quickInvalid
                  : problem === 'conflict'
                    ? t.catalog.quickConflict
                    : errorMessage(t, 'SERVICE_UNAVAILABLE')}
              </Notice>
            ) : null}
            <View style={styles.row}>
              <View style={styles.cell}>
                <Field
                  label={t.catalog.priceDa}
                  value={edits[offer.id]?.price ?? dinarsText(offer.priceMinor)}
                  onChangeText={(value) => edit(offer.id, 'price', value)}
                  keyboardType="decimal-pad"
                  maxLength={14}
                />
              </View>
              <View style={styles.cell}>
                <Field
                  label={t.catalog.stock}
                  value={stockText}
                  onChangeText={(value) => edit(offer.id, 'stock', value)}
                  keyboardType="number-pad"
                  maxLength={7}
                />
                <View style={styles.stepper}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.catalog.stock} −1`}
                    onPress={() => step(-1)}
                    style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.catalog.stock} +1`}
                    onPress={() => step(1)}
                    style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Card>
        );
      })}
      {summary ? (
        <Notice tone={summary.failed ? 'error' : 'success'}>
          {fill(t.catalog.quickSaved, { n: summary.saved })}
          {summary.failed ? ` · ${fill(t.catalog.quickFailed, { n: summary.failed })}` : ''}
        </Notice>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  cell: { flex: 1, gap: 8 },
  stepper: { flexDirection: 'row', gap: 8 },
  stepButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 22, fontWeight: '800', color: colors.primary },
  pressed: { opacity: 0.8 },
});
