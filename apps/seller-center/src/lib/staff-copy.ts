import type { Locale } from './i18n';

/** The administrator's staff page. */
export const staffCopy: Record<
  Locale,
  {
    title: string;
    intro: string;
    admin: string;
    staff: string;
    invited: string;
    active: string;
    since: string;
    member: string;
    role: string;
    state: string;
    sinceCol: string;
    inviteTitle: string;
    email: string;
    language: string;
    invite: string;
    inviting: string;
    linkReady: string;
    linkHelp: string;
    copy: string;
    copied: string;
    remove: string;
    removeConfirm: string;
    removed: string;
    adminOnly: string;
    conflict: string;
    full: string;
  }
> = {
  fr: {
    title: 'Équipe Atlas',
    intro:
      'Les membres de l’équipe valident les vendeurs, produits, modifications et offres, donnent le badge « Vendeur vérifié », masquent avis et questions, traitent les signalements et l’aide escaladée. Seul l’administrateur suspend des vendeurs, ferme des comptes, supprime des contenus, gère les catégories, l’équipe et le journal d’audit.',
    admin: 'Administrateur',
    staff: 'Équipe',
    invited: 'Invitation envoyée',
    active: 'Actif',
    since: 'Depuis le',
    member: 'Membre',
    role: 'Rôle',
    state: 'Statut',
    sinceCol: 'Depuis',
    inviteTitle: 'Inviter un membre',
    email: 'Adresse e-mail du membre',
    language: 'Langue',
    invite: 'Créer le lien d’invitation',
    inviting: 'Création…',
    linkReady: 'Lien d’invitation prêt',
    linkHelp:
      'Envoyez ce lien au membre (WhatsApp ou e-mail). Il est valable 7 jours et ne sert qu’une fois : le membre choisit son mot de passe, puis active une application d’authentification à la première connexion.',
    copy: 'Copier le lien',
    copied: 'Lien copié.',
    remove: 'Retirer de l’équipe',
    removeConfirm: 'Son accès s’arrête tout de suite et son compte est supprimé.',
    removed: 'Membre retiré.',
    adminOnly: 'Cette page est réservée à l’administrateur.',
    conflict: 'Un compte existe déjà avec cette adresse.',
    full: 'L’équipe compte déjà 50 membres.',
  },
  en: {
    title: 'Atlas team',
    intro:
      'Team members approve sellers, products, edits and offers, give the "Verified seller" badge, hide reviews and questions, and handle reports and escalated support. Only the administrator suspends sellers, closes accounts, deletes content, and manages categories, the team and the audit log.',
    admin: 'Administrator',
    staff: 'Team',
    invited: 'Invitation sent',
    active: 'Active',
    since: 'Since',
    member: 'Member',
    role: 'Role',
    state: 'Status',
    sinceCol: 'Since',
    inviteTitle: 'Invite a member',
    email: 'Member’s email address',
    language: 'Language',
    invite: 'Create the invitation link',
    inviting: 'Creating…',
    linkReady: 'Invitation link ready',
    linkHelp:
      'Send this link to the member (WhatsApp or email). It works once, for 7 days: the member chooses a password, then sets up an authenticator app at first sign-in.',
    copy: 'Copy the link',
    copied: 'Link copied.',
    remove: 'Remove from the team',
    removeConfirm: 'Their access ends at once and their account is deleted.',
    removed: 'Member removed.',
    adminOnly: 'This page is for the administrator only.',
    conflict: 'An account already exists with this address.',
    full: 'The team already has 50 members.',
  },
  ar: {
    title: 'فريق أطلس',
    intro:
      'يوافق أعضاء الفريق على البائعين والمنتجات والتعديلات والعروض، ويمنحون شارة «بائع موثّق»، ويخفون الآراء والأسئلة، ويعالجون البلاغات وطلبات المساعدة المحالة. المدير وحده يعلّق البائعين ويغلق الحسابات ويحذف المحتوى ويدير الفئات والفريق وسجل التدقيق.',
    admin: 'المدير',
    staff: 'الفريق',
    invited: 'تم إرسال الدعوة',
    active: 'نشط',
    since: 'منذ',
    member: 'العضو',
    role: 'الدور',
    state: 'الحالة',
    sinceCol: 'منذ',
    inviteTitle: 'دعوة عضو',
    email: 'البريد الإلكتروني للعضو',
    language: 'اللغة',
    invite: 'إنشاء رابط الدعوة',
    inviting: 'جارٍ الإنشاء…',
    linkReady: 'رابط الدعوة جاهز',
    linkHelp:
      'أرسل هذا الرابط إلى العضو (واتساب أو بريد إلكتروني). يصلح مرة واحدة لمدة 7 أيام: يختار العضو كلمة المرور، ثم يفعّل تطبيق مصادقة عند أول دخول.',
    copy: 'نسخ الرابط',
    copied: 'تم نسخ الرابط.',
    remove: 'إزالة من الفريق',
    removeConfirm: 'يتوقف وصوله فورًا ويُحذف حسابه.',
    removed: 'تمت إزالة العضو.',
    adminOnly: 'هذه الصفحة مخصصة للمدير فقط.',
    conflict: 'يوجد حساب بهذا العنوان بالفعل.',
    full: 'يضم الفريق 50 عضوًا بالفعل.',
  },
};
