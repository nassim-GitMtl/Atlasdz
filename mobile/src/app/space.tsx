import { useState } from 'react';
import { Text } from '@/components/text';
import { Button, Field, Notice, Screen, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { fill } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { afterSignIn } from '@/lib/navigation';
import { type AppSpace, useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';

/**
 * « Changer d'espace » (owner, 2026-12-18): client, shop or Atlas DZ team without signing out.
 * The shop and the team ask for the 6-digit code unless this sign-in already gave it.
 */
export default function SpaceScreen() {
  const { t } = useI18n();
  const session = useSession();
  const [chosen, setChosen] = useState<AppSpace | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorCode> | null>(null);
  const current: AppSpace =
    session.actor === 'seller' ? 'seller_user' : session.actor === 'admin' ? 'staff' : 'customer';
  const label = (space: AppSpace) =>
    space === 'seller_user'
      ? t.login.spaceSeller
      : space === 'staff'
        ? t.login.spaceAdmin
        : t.login.spaceShop;
  // Older sign-ins do not know the account's spaces: offer all, the API refuses the others.
  const spaces = (session.spaces ?? ['customer', 'seller_user', 'staff']).filter(
    (space) => space !== current,
  );
  const options: AppSpace[] = spaces.includes('customer') ? spaces : ['customer', ...spaces];

  async function go(space: AppSpace, totp?: string) {
    setChosen(space);
    setBusy(true);
    setFailure(null);
    try {
      const result = await session.switchSpace(space, totp);
      if (result === 'code') {
        setNeedsCode(true);
        return;
      }
      afterSignIn(space === 'seller_user' ? 'seller' : space === 'staff' ? 'admin' : 'customer');
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={text.heading}>{t.login.switchTitle}</Text>
      <Text style={text.muted}>{fill(t.login.switchCurrent, { space: label(current) })}</Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {needsCode && chosen ? (
        <>
          <Text style={text.title}>{label(chosen)}</Text>
          <Field
            label={t.login.switchCode}
            value={code}
            onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoFocus
          />
          <Button
            label={t.login.switchContinue}
            busy={busy}
            disabled={code.length !== 6}
            onPress={() => void go(chosen, code)}
          />
        </>
      ) : (
        options.map((space, index) => (
          <Button
            key={space}
            label={label(space)}
            variant={index === 0 ? 'primary' : 'secondary'}
            busy={busy && chosen === space}
            disabled={busy}
            onPress={() => void go(space)}
          />
        ))
      )}
    </Screen>
  );
}
