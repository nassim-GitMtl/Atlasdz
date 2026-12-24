import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { KeyboardRoom } from '@/components/keyboard-room';
import { Text, TextInput } from '@/components/text';
import { Button } from '@/components/ui';
import { toggleCommune, toggleWilaya, wilayaState, type FreePlaces } from '@/lib/free-places';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors, gap, radius } from '@/lib/theme';

export interface WilayaPlaces {
  readonly id: string;
  readonly label: string;
  readonly communes: readonly { readonly id: string; readonly label: string }[];
}

/** « Où c'est gratuit » (owner, 2026-12-24): whole wilayas or some of their communes. */
export function FreePlacesPicker({
  open,
  wilayas,
  places,
  onChange,
  onClose,
}: {
  readonly open: boolean;
  readonly wilayas: readonly WilayaPlaces[];
  readonly places: FreePlaces;
  readonly onChange: (places: FreePlaces) => void;
  readonly onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const has = (label: string) => label.toLocaleLowerCase().includes(needle);
  const list = needle
    ? wilayas.filter((w) => has(w.label) || w.communes.some((c) => has(c.label)))
    : wilayas;
  const box = (state: 'all' | 'some' | 'none') => (
    <Ionicons
      name={state === 'all' ? 'checkbox' : state === 'some' ? 'remove-circle' : 'square-outline'}
      size={26}
      color={state === 'none' ? colors.muted : colors.primary}
    />
  );
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom style={styles.page}>
        <SafeAreaView style={styles.page}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {say(locale, ['Où c’est gratuit', 'أين التوصيل مجاني', 'Where it is free'])}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={onClose}
              hitSlop={12}
            >
              <Ionicons name="close" size={28} color={colors.ink} />
            </Pressable>
          </View>
          <TextInput
            accessibilityLabel={say(locale, [
              'Chercher une wilaya ou une commune',
              'ابحث عن ولاية أو بلدية',
              'Search a wilaya or a commune',
            ])}
            placeholder={say(locale, [
              'Chercher une wilaya ou une commune',
              'ابحث عن ولاية أو بلدية',
              'Search a wilaya or a commune',
            ])}
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            style={styles.search}
          />
          <FlatList
            data={list}
            extraData={[places, shown, needle]}
            keyExtractor={(wilaya) => wilaya.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            renderItem={({ item }) => {
              const ids = item.communes.map((commune) => commune.id);
              const state = wilayaState(places, item.id, ids);
              const chosen = ids.filter((id) => places.communeIds.includes(id)).length;
              const found = needle && !has(item.label);
              const expanded = shown === item.id || !!found;
              return (
                <View style={styles.block}>
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={item.label}
                      accessibilityState={{ checked: state === 'some' ? 'mixed' : state === 'all' }}
                      aria-checked={state === 'some' ? 'mixed' : state === 'all'}
                      onPress={() => onChange(toggleWilaya(places, item.id, ids))}
                      style={styles.name}
                    >
                      {box(state)}
                      <Text style={styles.nameText}>{item.label}</Text>
                    </Pressable>
                    {ids.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${say(locale, ['Communes', 'البلديات', 'Communes'])}, ${item.label}`}
                        accessibilityState={{ expanded }}
                        onPress={() => setShown(expanded ? null : item.id)}
                        style={styles.more}
                      >
                        <Text style={styles.moreText}>
                          {state === 'some'
                            ? `${chosen} / ${ids.length}`
                            : say(locale, ['Communes', 'البلديات', 'Communes'])}
                        </Text>
                        <Ionicons
                          name={expanded ? 'chevron-up' : 'chevron-down'}
                          size={18}
                          color={colors.primary}
                        />
                      </Pressable>
                    ) : null}
                  </View>
                  {expanded
                    ? item.communes
                        .filter((commune) => !found || has(commune.label))
                        .map((commune) => {
                          const on = state === 'all' || places.communeIds.includes(commune.id);
                          return (
                            <Pressable
                              key={commune.id}
                              accessibilityRole="checkbox"
                              accessibilityLabel={commune.label}
                              accessibilityState={{ checked: on }}
                              aria-checked={on}
                              onPress={() =>
                                onChange(toggleCommune(places, item.id, ids, commune.id))
                              }
                              style={styles.commune}
                            >
                              {box(on ? 'all' : 'none')}
                              <Text style={styles.communeText}>{commune.label}</Text>
                            </Pressable>
                          );
                        })
                    : null}
                </View>
              );
            }}
          />
          <View style={styles.footer}>
            <Button label={say(locale, ['Valider', 'تأكيد', 'Done'])} onPress={onClose} />
          </View>
        </SafeAreaView>
      </KeyboardRoom>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gap,
    paddingVertical: 12,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  search: {
    minHeight: 50,
    marginHorizontal: gap,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.card,
  },
  list: { gap: 8, paddingHorizontal: gap, paddingBottom: 16 },
  block: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 2,
    backgroundColor: colors.card,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  nameText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.ink },
  more: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
  },
  moreText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  commune: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingStart: 28,
    paddingEnd: 12,
    borderTopWidth: 1,
    borderTopColor: colors.page,
  },
  communeText: { flex: 1, fontSize: 15, color: colors.ink },
  footer: {
    padding: gap,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
});
