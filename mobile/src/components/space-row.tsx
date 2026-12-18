import { router } from 'expo-router';
import { Card, ListRow } from '@/components/ui';
import { fill } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

/**
 * « Changer d'espace » at the top of Compte (client and shop) and Plus (admin), for accounts
 * with more than one space (or when an older sign-in does not know them).
 */
export function SpaceRow() {
  const { t } = useI18n();
  const session = useSession();
  if (session.status !== 'signedIn') return null;
  if (session.spaces !== null && session.spaces.length < 2) return null;
  const current =
    session.actor === 'seller'
      ? t.login.spaceSeller
      : session.actor === 'admin'
        ? t.login.spaceAdmin
        : t.login.spaceShop;
  return (
    <Card>
      <ListRow
        icon="swap-horizontal-outline"
        label={t.login.switchTitle}
        detail={fill(t.login.switchCurrent, { space: current })}
        onPress={() => router.push('/space')}
      />
    </Card>
  );
}
