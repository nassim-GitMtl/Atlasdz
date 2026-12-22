import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { fill, formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage, type Strings } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';

/** GET /api/v1/seller/team: the owner and the members (staff) of the shop. */
interface TeamMember {
  readonly userId: string;
  readonly email: string;
  readonly role: 'OWNER' | 'STAFF';
  readonly since: string;
  /** Invited, but has not finished setting up two-step sign-in yet. */
  readonly pending: boolean;
}

/** Members a shop can have besides its owner (the API refuses more). */
const MAX_MEMBERS = 10;

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const inviteFailure = (t: Strings, code: string, full: boolean) =>
  code === 'ACCOUNT_CONFLICT'
    ? t.team.exists
    : code === 'VALIDATION_FAILED'
      ? full
        ? t.team.full
        : t.team.invalid
      : errorMessage(t, code);

/** The shop's team (owner only): members handle orders, delivery and customer help. */
export default function SellerTeamScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const team = useRequest('seller-team', () =>
    session.request<{ items: TeamMember[] }>('/api/v1/seller/team'),
  );
  const items = team.data?.items ?? [];
  const full = items.filter((member) => member.role === 'STAFF').length >= MAX_MEMBERS;
  const [asking, setAsking] = useState<TeamMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The latest outcome only: an invitation notice disappears once a member is removed.
  const [done, setDone] = useState<'invited' | 'removed' | null>(null);

  async function remove(member: TeamMember) {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/team/${member.userId}/remove`, { method: 'POST' });
      setAsking(null);
      setDone('removed');
      await team.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen refreshing={team.loading && !!team.data} onRefresh={() => void team.reload()}>
      <ScreenHeader subtitle={t.team.intro} />
      <LoadState
        loading={team.loading && !team.data}
        error={team.data ? undefined : team.error}
        onRetry={() => void team.reload()}
      />
      {done === 'removed' ? <Notice tone="success">{t.team.removed}</Notice> : null}
      {items.map((member) => (
        <Card key={member.userId}>
          <Text style={text.heading} numberOfLines={1}>
            {member.email}
          </Text>
          <View style={styles.row}>
            <Badge
              label={member.role === 'OWNER' ? t.team.owner : t.team.member}
              tone={member.role === 'OWNER' ? 'good' : 'neutral'}
            />
            {member.pending ? <Badge label={t.team.pending} tone="wait" /> : null}
          </View>
          <Text style={text.muted}>
            {fill(t.team.since, { date: formatDate(member.since, locale) })}
          </Text>
          {member.role === 'STAFF' ? (
            asking?.userId === member.userId ? (
              <>
                <Notice>{fill(t.team.removeQuestion, { email: member.email })}</Notice>
                {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
                <Button
                  label={t.common.confirm}
                  variant="danger"
                  busy={busy}
                  onPress={() => void remove(member)}
                />
                <Button
                  label={t.common.cancel}
                  variant="secondary"
                  onPress={() => setAsking(null)}
                />
              </>
            ) : (
              <Button
                label={t.team.remove}
                variant="secondary"
                onPress={() => {
                  setAsking(member);
                  setFailure(null);
                  setDone(null);
                }}
              />
            )
          ) : null}
        </Card>
      ))}
      {team.data ? (
        full ? (
          <Notice tone="info">{t.team.full}</Notice>
        ) : (
          <InviteCard
            full={full}
            invited={done === 'invited'}
            onInvited={() => {
              setDone('invited');
              void team.reload();
            }}
            onEdit={() => setDone(null)}
          />
        )
      ) : null}
    </Screen>
  );
}

function InviteCard({
  full,
  invited,
  onInvited,
  onEdit,
}: {
  readonly full: boolean;
  readonly invited: boolean;
  readonly onInvited: () => void;
  readonly onEdit: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function invite() {
    setBusy(true);
    setFailure(null);
    try {
      // The invitation email is written in the owner's current language.
      await session.request('/api/v1/seller/team/invite', {
        body: { email: email.trim(), locale },
      });
      setEmail('');
      onInvited();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>{t.team.inviteTitle}</Text>
      <Text style={text.muted}>{t.team.inviteNote}</Text>
      <Field
        label={t.team.email}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          onEdit();
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        maxLength={254}
      />
      {invited ? <Notice tone="success">{t.team.invited}</Notice> : null}
      {failure ? <Notice tone="error">{inviteFailure(t, failure, full)}</Notice> : null}
      <Button
        label={t.team.invite}
        busy={busy}
        disabled={!looksLikeEmail(email)}
        why={
          locale === 'ar'
            ? 'أدخل البريد الإلكتروني للعضو.'
            : locale === 'en'
              ? 'Enter the member’s email.'
              : 'Saisissez l’e-mail du membre.'
        }
        onPress={() => void invite()}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
