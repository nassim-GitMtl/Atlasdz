import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { OnboardingSteps } from '@/components/onboarding';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getOnboarding } from '@/lib/api';
import { href, localeFrom, type SearchParams } from '@/lib/i18n';
import { onboardingCopy } from '@/lib/onboarding-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** « Démarrage »: the shop's set-up steps and progress (owner, 2026-12-11). */
export default async function Start({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const t = onboardingCopy[locale];
  const result = await getOnboarding(token)
    .then((onboarding) => ({ onboarding, error: undefined }))
    .catch((error: unknown) => ({ onboarding: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/start" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
      </div>
      {result.onboarding ? (
        <OnboardingSteps onboarding={result.onboarding} locale={locale} />
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/start" />
      )}
    </Shell>
  );
}
