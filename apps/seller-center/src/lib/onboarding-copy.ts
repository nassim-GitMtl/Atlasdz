import type { OnboardingStepKey } from '@atlas/contracts';
import type { Locale } from './i18n';

type Words = Readonly<Record<Locale, string>>;
interface StepCopy {
  readonly title: Words;
  /** Why it matters to customers, shown while the step is not done. */
  readonly why: Words;
  /** The button; absent when the shop only waits (approval). */
  readonly action?: Words;
  readonly path?: string;
}

/** Shop set-up (owner, 2026-12-11; approved layout: progress card + « Démarrage » page). */
export const onboardingSteps: Readonly<Record<OnboardingStepKey, StepCopy>> = {
  APPROVED: {
    title: {
      fr: 'Boutique validée par Atlas DZ',
      ar: 'تمت الموافقة على المتجر من Atlas DZ',
      en: 'Shop approved by Atlas DZ',
    },
    why: {
      fr: 'L’équipe valide votre boutique dès que la présentation et les informations légales sont remplies. Vous serez prévenu dans la cloche ; en attendant, préparez la livraison et vos produits.',
      ar: 'يوافق الفريق على متجرك بمجرد ملء التقديم والمعلومات القانونية. ستصلك إشعار في الجرس؛ وفي الأثناء جهّز التوصيل ومنتجاتك.',
      en: 'The team approves your shop once the presentation and legal details are filled in. You will be told in the bell; meanwhile, set up delivery and your products.',
    },
  },
  PROFILE: {
    title: {
      fr: 'Profil de la boutique',
      ar: 'ملف المتجر',
      en: 'Shop profile',
    },
    why: {
      fr: 'Un logo et une description (40 caractères ou plus, en français et en arabe) donnent confiance aux clients.',
      ar: 'الشعار والوصف (40 حرفًا أو أكثر بالفرنسية والعربية) يمنحان الزبائن الثقة.',
      en: 'A logo and a description (40+ characters in French and Arabic) give customers confidence.',
    },
    action: { fr: 'Compléter Ma boutique', ar: 'إكمال متجري', en: 'Complete My shop' },
    path: '/shop',
  },
  LEGAL: {
    title: {
      fr: 'Informations légales',
      ar: 'المعلومات القانونية',
      en: 'Legal details',
    },
    why: {
      fr: 'Numéro du registre et adresse : ils figurent sur vos bons de commande et protègent vos clients.',
      ar: 'رقم السجل والعنوان: يظهران على وصولات الطلب ويحميان زبائنك.',
      en: 'Register number and address: they appear on your order slips and protect your customers.',
    },
    action: { fr: 'Renseigner mes informations', ar: 'إدخال معلوماتي', en: 'Enter my details' },
    path: '/account',
  },
  DELIVERY: {
    title: { fr: 'Livraison', ar: 'التوصيل', en: 'Delivery' },
    why: {
      fr: 'Connectez votre compte Yalidine ou EcoTrack, ou fixez vos tarifs. Sans livraison, aucun client ne peut commander chez vous.',
      ar: 'اربط حسابك في Yalidine أو EcoTrack، أو حدّد أسعارك. بدون توصيل لا يستطيع أي زبون الطلب منك.',
      en: 'Connect your Yalidine or EcoTrack account, or set your prices. Without delivery, no customer can order from you.',
    },
    action: { fr: 'Régler la livraison', ar: 'ضبط التوصيل', en: 'Set up delivery' },
    path: '/delivery',
  },
  PRODUCTS: {
    title: {
      fr: '3 produits en vente',
      ar: '3 منتجات معروضة للبيع',
      en: '3 products on sale',
    },
    why: {
      fr: 'Une boutique avec plusieurs produits validés et en stock est plus visible et inspire confiance.',
      ar: 'المتجر الذي يعرض عدة منتجات مقبولة ومتوفرة يكون أوضح ويثير الثقة.',
      en: 'A shop with several approved products in stock is easier to find and inspires trust.',
    },
    action: { fr: 'Proposer un produit', ar: 'اقتراح منتج', en: 'Propose a product' },
    path: '/products/new',
  },
  DETAILS: {
    title: {
      fr: 'Fiches produits complètes',
      ar: 'بطاقات منتجات كاملة',
      en: 'Complete product pages',
    },
    why: {
      fr: 'Marque, modèle et une description de 80 caractères ou plus : les clients trouvent et comparent vos produits.',
      ar: 'العلامة والطراز ووصف من 80 حرفًا أو أكثر: يجد الزبائن منتجاتك ويقارنونها.',
      en: 'Brand, model and an 80+ character description: customers find and compare your products.',
    },
    action: { fr: 'Compléter', ar: 'إكمال', en: 'Complete' },
  },
};

export const onboardingCopy = {
  fr: {
    title: 'Démarrage',
    ready: 'Votre boutique est prête à {percent} %',
    count: '{done} sur {total} faites',
    next: 'Prochaine étape : {step}',
    continue: 'Continuer',
    all: 'Voir toutes les étapes',
    intro:
      'Ces étapes rendent votre boutique complète et fiable pour les clients. Elles se cochent toutes seules dès que c’est fait.',
    done: 'Fait',
    waiting: 'En attente',
    onSale: '{count} sur 3 en vente',
    toComplete: '{count} produit(s) sans marque, modèle ou description assez longue',
    finished: 'Bravo, votre boutique est complète !',
    finishedBody: 'Tout est en place. Gardez vos stocks à jour et répondez vite aux clients.',
    unavailable: 'Progression indisponible pour le moment.',
  },
  ar: {
    title: 'البداية',
    ready: 'متجرك جاهز بنسبة {percent}٪',
    count: '{done} من {total} منجزة',
    next: 'الخطوة التالية: {step}',
    continue: 'متابعة',
    all: 'عرض كل الخطوات',
    intro: 'هذه الخطوات تجعل متجرك كاملًا وموثوقًا للزبائن. تُعلَّم تلقائيًا بمجرد إنجازها.',
    done: 'منجز',
    waiting: 'قيد الانتظار',
    onSale: '{count} من 3 معروضة',
    toComplete: '{count} منتج(ات) بدون علامة أو طراز أو وصف كافٍ',
    finished: 'أحسنت، متجرك مكتمل!',
    finishedBody: 'كل شيء جاهز. حافظ على تحديث المخزون وأجب الزبائن بسرعة.',
    unavailable: 'التقدم غير متاح حاليًا.',
  },
  en: {
    title: 'Getting started',
    ready: 'Your shop is {percent}% ready',
    count: '{done} of {total} done',
    next: 'Next step: {step}',
    continue: 'Continue',
    all: 'See all steps',
    intro:
      'These steps make your shop complete and trustworthy for customers. Each one ticks itself once done.',
    done: 'Done',
    waiting: 'Waiting',
    onSale: '{count} of 3 on sale',
    toComplete: '{count} product(s) missing brand, model or a long enough description',
    finished: 'Well done, your shop is complete!',
    finishedBody:
      'Everything is in place. Keep your stock up to date and answer customers quickly.',
    unavailable: 'Progress is not available right now.',
  },
} as const;
