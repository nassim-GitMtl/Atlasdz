/**
 * What the shop reads in « Aide Atlas » when an Atlas DZ admin acts as the shop
 * (« Agir comme cette boutique », owner 2026-12-22): at the start, and the summary at the end.
 */
export interface SupportNotice {
  readonly topic: 'ACCOUNT';
  readonly subject: string;
  readonly body: string;
}

const BODY_MAX = 2000;

const algiersTime = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Algiers',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

export function supportStartNotice(endsAt: string): SupportNotice {
  const time = algiersTime(endsAt);
  return {
    topic: 'ACCOUNT',
    subject: 'L’équipe Atlas DZ intervient sur votre boutique',
    body: [
      `Un membre de l’équipe Atlas DZ agit sur votre boutique jusqu’à ${time} pour vous aider. Chaque action est enregistrée ; vous recevrez le résumé à la fin.`,
      `أحد أعضاء فريق Atlas DZ يعمل على متجرك حتى ${time} لمساعدتك. كل إجراء مسجَّل، وستتلقى الملخص في النهاية.`,
    ].join('\n\n'),
  };
}

/** `actions`: audit action codes, in order; each kind is listed once with its count. */
export function supportEndNotice(actions: readonly string[]): SupportNotice {
  const counts = new Map<string, number>();
  for (const action of actions) counts.set(action, (counts.get(action) ?? 0) + 1);
  const intro = [
    'L’intervention de l’équipe Atlas DZ sur votre boutique est terminée.',
    'انتهى تدخل فريق Atlas DZ على متجرك.',
  ].join('\n');
  let list =
    counts.size === 0
      ? 'Aucune modification enregistrée. / لم يُسجَّل أي تعديل.'
      : 'Actions enregistrées / الإجراءات المسجَّلة :\n' +
        [...counts].map(([action, n]) => `• ${action}${n > 1 ? ` × ${n}` : ''}`).join('\n');
  const room = BODY_MAX - intro.length - 2;
  if (list.length > room) list = `${list.slice(0, room - 2)}\n…`;
  return {
    topic: 'ACCOUNT',
    subject: 'Intervention de l’équipe Atlas DZ terminée',
    body: `${intro}\n\n${list}`,
  };
}
