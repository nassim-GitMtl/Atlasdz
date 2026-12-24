import { OptionChips } from '@/components/option-chips';
import { Text } from '@/components/text';
import { Field, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { MYSELF, OTHER, type ShipDraft } from '@/lib/ship';

/** « Qui livre ce colis ? » (owner, 2026-12-24): a listed company, the shop itself, or another. */
export function ShipFields({
  companies,
  draft,
  onChange,
}: {
  readonly companies: readonly string[];
  readonly draft: ShipDraft;
  readonly onChange: (draft: ShipDraft) => void;
}) {
  const { locale } = useI18n();
  return (
    <>
      <Text style={text.heading}>
        {say(locale, ['Qui livre ce colis ?', 'من يوصل هذا الطرد؟', 'Who delivers it?'])}
      </Text>
      <OptionChips
        variants={[
          ...companies.map((name) => ({ id: name, label: name })),
          {
            id: MYSELF,
            label: say(locale, ['Je livre moi-même', 'أوصل بنفسي', 'I deliver it myself']),
          },
          { id: OTHER, label: say(locale, ['Autre', 'أخرى', 'Other']) },
        ]}
        selected={draft.pick}
        onSelect={(pick) => onChange({ ...draft, pick })}
      />
      {draft.pick === OTHER ? (
        <Field
          label={say(locale, ['Nom du livreur', 'اسم الموصل', 'Carrier’s name'])}
          value={draft.other}
          onChangeText={(other) => onChange({ ...draft, other })}
          maxLength={80}
        />
      ) : null}
      {draft.pick !== '' && draft.pick !== MYSELF ? (
        <Field
          label={
            draft.pick === OTHER
              ? say(locale, [
                  'Numéro de suivi (s’il y en a un)',
                  'رقم التتبع (إن وُجد)',
                  'Tracking number (if any)',
                ])
              : say(locale, ['Numéro de suivi', 'رقم التتبع', 'Tracking number'])
          }
          hint={say(locale, [
            'Écrit sur le bordereau du colis. Le client le verra.',
            'مكتوب على وصل الطرد. سيراه الزبون.',
            'Written on the parcel slip. The customer will see it.',
          ])}
          value={draft.tracking}
          onChangeText={(tracking) => onChange({ ...draft, tracking })}
          autoCapitalize="characters"
          maxLength={80}
        />
      ) : null}
    </>
  );
}
