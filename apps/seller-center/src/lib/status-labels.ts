import { lang, type Locale } from './i18n';

export type Tone = 'good' | 'wait' | 'bad' | 'action' | 'plain';

/** Status codes shown to staff as words (with a tone for the chip), never as raw codes. */
const LABELS: Record<string, readonly [string, string, string, Tone]> = {
  APPROVED: ['Validée', 'مقبول', 'Approved', 'good'],
  PENDING_REVIEW: ['En attente', 'قيد المراجعة', 'Pending review', 'wait'],
  REJECTED: ['Refusée', 'مرفوض', 'Rejected', 'plain'],
  SUSPENDED: ['Suspendue', 'موقوف', 'Suspended', 'bad'],
  PUBLISHED: ['Publié', 'منشور', 'Published', 'good'],
  HIDDEN: ['Masqué', 'مخفي', 'Hidden', 'bad'],
  DRAFT: ['Brouillon', 'مسودة', 'Draft', 'plain'],
  REMOVED: ['Retiré', 'مسحوب', 'Removed', 'bad'],
  ACTIVE: ['Actif', 'نشط', 'Active', 'good'],
  INACTIVE: ['Inactif', 'غير نشط', 'Inactive', 'plain'],
  INVITED: ['Invité', 'مدعو', 'Invited', 'wait'],
  LOCKED: ['Bloqué', 'مقفل', 'Locked', 'bad'],
  DISABLED: ['Désactivé', 'معطل', 'Disabled', 'plain'],
  CLOSED: ['Fermé', 'مغلق', 'Closed', 'bad'],
  OPEN: ['Ouverte', 'مفتوح', 'Open', 'action'],
  WAITING_CUSTOMER: ['Attend le client', 'بانتظار الزبون', 'Waiting for customer', 'wait'],
  ESCALATED: ['Escaladée', 'مُصعَّد', 'Escalated', 'bad'],
  RESOLVED: ['Résolue', 'محلول', 'Resolved', 'good'],
};

export function statusLabel(code: string, locale: Locale): { label: string; tone: Tone } {
  const entry = LABELS[code];
  if (!entry) return { label: code, tone: 'plain' };
  return { label: lang(locale, entry[0], entry[1], entry[2]), tone: entry[3] };
}
