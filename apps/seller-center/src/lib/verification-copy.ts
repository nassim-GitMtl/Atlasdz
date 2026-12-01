/** Verified seller badge (staff check of the register document and NIF), Seller Center side. */

export type VerificationState = 'none' | 'current' | 'outdated';

/** Whether the badge shows: a check exists and the declared identity still matches it. */
export function verificationState(
  verification: { readonly current: boolean } | null | undefined,
): VerificationState {
  if (!verification) return 'none';
  return verification.current ? 'current' : 'outdated';
}

export const verificationCopy = {
  fr: {
    title: 'Vérification RC + NIF',
    none: 'Pas encore vérifié : la boutique n’affiche pas le badge « Vérifié ».',
    current: 'Vérifié le {date} par {who}. La boutique et ses offres affichent le badge.',
    outdated:
      'Vérifié le {date}, mais le vendeur a changé son nom, son immatriculation ou son NIF depuis : le badge est masqué jusqu’à un nouveau contrôle.',
    legalMissing:
      'Informations légales incomplètes : le vendeur doit les compléter avant toute vérification.',
    declared: 'Déclaré par le vendeur',
    checkRegister:
      'J’ai vu l’extrait du registre (RC, carte d’artisan ou d’auto-entrepreneur) et il correspond au numéro et au nom déclarés.',
    checkTaxId: 'J’ai vu le document du NIF et il correspond au numéro déclaré.',
    verify: 'Enregistrer la vérification',
    reverify: 'Enregistrer un nouveau contrôle',
    reason: 'Motif du retrait (journal d’audit)',
    remove: 'Retirer le badge',
    staff: 'un membre du personnel',
  },
  en: {
    title: 'Register + NIF check',
    none: 'Not verified yet: the shop does not show the “Verified” badge.',
    current: 'Verified on {date} by {who}. The shop and its offers show the badge.',
    outdated:
      'Verified on {date}, but the seller has since changed its name, registration or NIF: the badge is hidden until a new check.',
    legalMissing: 'Legal information incomplete: the seller must complete it before any check.',
    declared: 'Declared by the seller',
    checkRegister:
      'I saw the register extract (commerce register, craftsman or auto-entrepreneur card) and it matches the declared number and name.',
    checkTaxId: 'I saw the tax ID (NIF) document and it matches the declared number.',
    verify: 'Record the check',
    reverify: 'Record a new check',
    reason: 'Reason for removal (audit log)',
    remove: 'Remove the badge',
    staff: 'a staff member',
  },
  ar: {
    title: 'التحقق من السجل ورقم التعريف الجبائي',
    none: 'لم يتم التحقق بعد: لا يظهر شعار «موثّق» على المتجر.',
    current: 'تم التحقق في {date} من طرف {who}. يظهر الشعار على المتجر وعروضه.',
    outdated:
      'تم التحقق في {date}، لكن البائع غيّر اسمه أو رقم تسجيله أو رقم التعريف الجبائي منذ ذلك: الشعار مخفي حتى تحقق جديد.',
    legalMissing: 'المعلومات القانونية ناقصة: على البائع إكمالها قبل أي تحقق.',
    declared: 'ما صرّح به البائع',
    checkRegister:
      'اطلعت على مستخرج السجل (السجل التجاري أو بطاقة الحرفي أو المقاول الذاتي) وهو مطابق للرقم والاسم المصرّح بهما.',
    checkTaxId: 'اطلعت على وثيقة رقم التعريف الجبائي وهي مطابقة للرقم المصرّح به.',
    verify: 'تسجيل التحقق',
    reverify: 'تسجيل تحقق جديد',
    reason: 'سبب السحب (سجل التدقيق)',
    remove: 'سحب الشعار',
    staff: 'أحد الموظفين',
  },
} as const;
