'use server';
import { OrderConfirmationAnswerSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { answerConfirmation } from '@/lib/confirmation-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { localizedHref, resolveLocale } from '@/lib/i18n';

/** Records the buyer's answer, then shows the link's page again (with the answer). */
export async function answerConfirmationAction(form: FormData): Promise<void> {
  const h = await headers();
  const ref = String(form.get('ref') ?? '');
  const locale = resolveLocale(form.get('lang'));
  const answer = OrderConfirmationAnswerSchema.safeParse(form.get('answer'));
  if (customerTrustedOrigin(process.env, h.get('origin'), h.get('host')) && answer.success) {
    await answerConfirmation(ref, answer.data).catch(() => null);
  }
  redirect(localizedHref(`/c/${encodeURIComponent(ref)}`, locale));
}
