import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { KeyboardRoom } from '@/components/keyboard-room';
import { Text } from '@/components/text';
import { Button, Field, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { fill } from '@/lib/format';
import { useHidden, type ContentKind, type ContentReason } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/strings';
import { colors, radius } from '@/lib/theme';

/** Items reported on this phone since the app opened: their note thanks the customer. */
const justReported = new Set<string>();

const REASONS: readonly ContentReason[] = ['OFFENSIVE', 'FAKE', 'PRIVATE_INFO', 'SCAM', 'OTHER'];

function Dots() {
  return <Ionicons name="ellipsis-horizontal" size={20} color={colors.ink} />;
}

/** A bottom sheet (Modal) with a grab handle. */
function Sheet({
  open,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="×" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

/** The report form: a reason, optional details, then the 24 h promise. */
function ReportForm({
  kind,
  targetId,
  onDone,
}: {
  readonly kind: ContentKind;
  readonly targetId: string;
  readonly onDone: () => void;
}) {
  const { t } = useI18n();
  const m = t.moderation;
  const hidden = useHidden();
  const [reason, setReason] = useState<ContentReason>('OFFENSIVE');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <View style={styles.body}>
        <Notice tone="success">{m.thanks}</Notice>
        <Button label="OK" onPress={onDone} />
      </View>
    );
  return (
    <View style={styles.body}>
      <Text style={text.muted}>{m.whatsWrong}</Text>
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {REASONS.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: reason === value }}
            onPress={() => setReason(value)}
            style={[styles.reason, reason === value && styles.reasonOn]}
          >
            <View style={[styles.radio, reason === value && styles.radioOn]} />
            <Text style={styles.reasonText}>{m[value]}</Text>
          </Pressable>
        ))}
      </View>
      <Field
        label={m.details}
        placeholder={m.detailsPlaceholder}
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={500}
      />
      <Text style={styles.note}>{m.promise}</Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={m.send}
        busy={busy}
        onPress={() => {
          setBusy(true);
          setFailure(null);
          // Once sent, the item is hidden (with this sheet): its note takes over the thanks.
          justReported.add(targetId);
          hidden
            .report(kind, targetId, reason, details.trim() || undefined)
            .then(() => setSent(true))
            .catch((error: unknown) => {
              justReported.delete(targetId);
              setFailure(errorCode(error));
            })
            .finally(() => setBusy(false));
        }}
      />
    </View>
  );
}

/** Confirms blocking a shop; optionally reports it too. */
export function BlockShopDialog({
  sellerId,
  name,
  open,
  onClose,
}: {
  readonly sellerId: string;
  readonly name: string;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const m = t.moderation;
  const hidden = useHidden();
  const [alsoReport, setAlsoReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={styles.body}>
        <Text style={text.heading}>{fill(m.blockTitle, { name })}</Text>
        {[m.blockOne, m.blockTwo, m.blockThree].map((line) => (
          <Text key={line} style={text.body}>
            • {line}
          </Text>
        ))}
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: alsoReport }}
          onPress={() => setAlsoReport(!alsoReport)}
          style={styles.check}
        >
          <View style={[styles.box, alsoReport && styles.boxOn]} />
          <Text style={styles.reasonText}>{m.alsoReport}</Text>
        </Pressable>
        {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
        <Button
          label={m.block}
          variant="danger"
          busy={busy}
          onPress={() => {
            setBusy(true);
            setFailure(null);
            const report = alsoReport
              ? hidden.report('SELLER', sellerId, 'SCAM')
              : Promise.resolve();
            report
              .then(() => hidden.block('SELLER', sellerId))
              .then(onClose)
              .catch((error: unknown) => setFailure(errorCode(error)))
              .finally(() => setBusy(false));
          }}
        />
        <Button label={m.cancel} variant="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/**
 * "⋯" on a review, a question or a seller's answer: report it, hide its author (anonymous) or,
 * for an answer, block the shop. Signed-out visitors are sent to sign in.
 */
export function ContentMenu({
  kind,
  targetId,
  seller,
}: {
  readonly kind: 'REVIEW' | 'QUESTION' | 'ANSWER';
  readonly targetId: string;
  readonly seller?: { readonly id: string; readonly name: string };
}) {
  const { t } = useI18n();
  const m = t.moderation;
  const hidden = useHidden();
  const [step, setStep] = useState<'closed' | 'menu' | 'report' | 'block'>('closed');
  const [busy, setBusy] = useState(false);
  const close = () => setStep('closed');
  const reportLabel =
    kind === 'REVIEW' ? m.reportReview : kind === 'QUESTION' ? m.reportQuestion : m.reportAnswer;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.more}
        hitSlop={4}
        onPress={() => (hidden.enabled ? setStep('menu') : router.push('/login'))}
        style={styles.more}
      >
        <Dots />
      </Pressable>
      <Sheet open={step === 'menu' || step === 'report'} onClose={close}>
        {step === 'report' ? (
          <ReportForm kind={kind} targetId={targetId} onDone={close} />
        ) : (
          <View style={styles.body}>
            <Option label={reportLabel} onPress={() => setStep('report')} />
            {kind === 'ANSWER' && seller ? (
              <Option label={m.blockShop} onPress={() => setStep('block')} />
            ) : (
              <Option
                label={kind === 'REVIEW' ? m.hideReviewAuthor : m.hideQuestionAuthor}
                hint={m.hideHint}
                busy={busy}
                onPress={() => {
                  setBusy(true);
                  hidden
                    .block(kind === 'REVIEW' ? 'REVIEW_AUTHOR' : 'QUESTION_AUTHOR', targetId)
                    .then(close)
                    .catch(close)
                    .finally(() => setBusy(false));
                }}
              />
            )}
            <Button label={m.cancel} variant="secondary" onPress={close} />
          </View>
        )}
      </Sheet>
      {seller ? (
        <BlockShopDialog
          sellerId={seller.id}
          name={seller.name}
          open={step === 'block'}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function Option({
  label,
  hint,
  busy = false,
  onPress,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly busy?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={onPress}
      style={styles.option}
    >
      <Text style={styles.optionText}>{label}</Text>
      {hint ? <Text style={text.muted}>{hint}</Text> : null}
    </Pressable>
  );
}

/** Stands in for something the customer reported; "Show" reveals it for this view. */
export function HiddenNote({ id, onShow }: { readonly id: string; readonly onShow: () => void }) {
  const { t } = useI18n();
  const fresh = justReported.has(id);
  return (
    <View
      style={styles.hiddenNote}
      accessibilityLiveRegion={fresh ? 'polite' : 'none'}
      accessibilityRole={fresh ? 'alert' : undefined}
    >
      <Text style={[text.muted, styles.flex]}>
        {fresh ? t.moderation.thanks : t.moderation.hiddenItem}
      </Text>
      <Pressable accessibilityRole="button" onPress={onShow} style={styles.showButton}>
        <Text style={styles.showText}>{t.moderation.show}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 28, 36, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingBottom: 28,
    maxHeight: '88%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginVertical: 10,
  },
  body: { gap: 12 },
  more: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: { minHeight: 52, justifyContent: 'center', gap: 2, paddingHorizontal: 4 },
  optionText: { fontSize: 16, fontWeight: '600', color: colors.ink },
  reasons: { gap: 8 },
  reason: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
  },
  reasonOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.soft },
  reasonText: { fontSize: 15, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  radioOn: { borderColor: colors.primary, borderWidth: 6 },
  check: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: colors.border },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  note: { fontSize: 13, lineHeight: 19, color: colors.muted },
  hiddenNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.card,
  },
  flex: { flex: 1 },
  showButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  showText: { fontWeight: '700', color: colors.primary },
});
