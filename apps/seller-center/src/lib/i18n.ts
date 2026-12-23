export type Locale = 'fr' | 'ar' | 'en';
export type SearchParams = Record<string, string | string[] | undefined>;
export function localeFrom(value: unknown): Locale {
  const candidate: unknown = Array.isArray(value) ? value[0] : value;
  return candidate === 'ar' || candidate === 'en' ? candidate : 'fr';
}
export const locales: readonly Locale[] = ['fr', 'ar', 'en'];
export const languageNames: Readonly<Record<Locale, string>> = {
  fr: 'Français',
  ar: 'العربية',
  en: 'English',
};
/** Catalogue texts exist in French and Arabic; English screens read French. */
export const contentLocale = (locale: Locale): 'fr' | 'ar' => (locale === 'ar' ? 'ar' : 'fr');
/** One short text per language, for strings used in a single place. */
/** A catalogue text in the reader's language: English when given, otherwise French. */
export function localized<
  T extends { fr: string; ar: string; en?: string | undefined } | undefined,
>(value: T, locale: Locale): T extends undefined ? string | undefined : string {
  if (value === undefined) return undefined as never;
  return (locale === 'en' ? (value.en ?? value.fr) : value[contentLocale(locale)]) as never;
}
export const lang = (locale: Locale, fr: string, ar: string, en: string): string =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;
export const intlLocale = (locale: Locale): string =>
  locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ';
export function href(path: string, locale: Locale): string {
  return `${path}?lang=${locale}`;
}
export function money(value: number, locale: Locale): string {
  return (
    new Intl.NumberFormat(intlLocale(locale), {
      style: 'currency',
      currency: 'DZD',
      // Whole dinars, or both centime digits (4 750,50 DA), as in the shop and the app.
      minimumFractionDigits: value % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
      .format(value / 100)
      // The narrow space Intl uses between thousands is nearly invisible in Manrope.
      .replace(/\u202f/g, '\u00a0')
  );
}
export const copy = {
  fr: {
    editOffer: 'Modifier le prix et le stock',
    saveOffer: 'Enregistrer les modifications',
    updatedOffer: 'Offre mise à jour. Les commandes déjà passées conservent leurs conditions.',
    editHelp:
      'Indiquez uniquement le stock encore disponible à la vente, hors quantités réservées aux commandes. Ces réservations ne sont pas modifiées. Les prix et délais des commandes existantes restent inchangés. Aucun changement de statut de modération.',
    reloadOffer: 'Recharger les valeurs actuelles avant de modifier',
    offerLocked: 'Cette offre est refusée ou suspendue. Les modifications sont désactivées.',
    workspace: 'Espace vendeur',
    moderation: 'Modération',
    offers: 'Mes offres',
    signOut: 'Se déconnecter',
    signingOut: 'Déconnexion…',
    logoutFailure:
      'Le serveur n’a pas confirmé la déconnexion. Réessayez pour révoquer votre session.',
    language: 'العربية',
    skip: 'Aller au contenu',
    responsibility: 'Vos produits. Votre préparation. Votre livraison.',
    responsibilityBody:
      'Atlas DZ rapproche vos offres des clients. Vous gardez la main sur votre stock et l’expédition.',
    offerTitle: 'Vos offres, au même endroit.',
    offerBody: 'Gérez ce que les clients découvrent dans votre boutique.',
    newOffer: 'Ajouter une offre',
    total: 'Offres au total',
    live: 'En ligne',
    pending: 'À vérifier',
    stock: 'Stock disponible',
    empty: 'Votre première offre commence ici.',
    emptyBody:
      'Choisissez un produit du catalogue et indiquez votre prix, votre stock et vos conditions de livraison.',
    product: 'Produit',
    price: 'Prix (DZD)',
    quantity: 'Quantité disponible',
    handling: 'Préparation (jours)',
    delivery: 'Ancien tarif indicatif (DZD)',
    status: 'Statut',
    units: 'unités',
    days: 'j',
    free: 'Gratuite',
    createTitle: 'Une nouvelle offre pour votre boutique.',
    createBody: 'Ajoutez une offre (prix, stock, option) à l’un de vos produits.',
    selectProduct: 'Choisir un produit',
    priceHelp: 'Prix unitaire en dinars, jusqu’à deux décimales.',
    quantityHelp: 'Votre stock disponible, de 0 à 1 000 000.',
    handlingHelp: 'Temps avant expédition, de 0 à 30 jours.',
    preorder: 'Précommande',
    preorderLabel: 'Article en précommande (pas encore en stock, par exemple importé)',
    preorderHelp:
      'Les acheteurs voient le délai estimé et l’acceptent avant de commander. Le stock devient le nombre de précommandes acceptées.',
    preorderMin: 'Délai estimé : au plus tôt (jours)',
    preorderMax: 'Délai estimé : au plus tard (jours)',
    preorderOrigin: 'Provenance (facultatif)',
    preorderOriginExample: 'Turquie, Chine, France…',
    preorderDeposit: 'Acompte demandé (% du prix)',
    preorderDepositHelp:
      'Le client le voit avant de précommander. Vous l’encaissez vous-même (BaridiMob, CCP…) puis acceptez ; Atlas DZ ne reçoit pas d’argent. Le reste se paie à la livraison.',
    deliveryHelp:
      'Champ historique, ignoré au devis. Configurez les tarifs par destination dans Livraison et paiement à réception.',
    submit: 'Envoyer pour validation',
    submitting: 'Envoi en cours…',
    submitted: 'Votre offre a été envoyée pour validation.',
    back: 'Retour aux offres',
    review: 'Offres à examiner',
    reviewBody: 'Vérifiez le prix, le stock et les conditions avant la publication.',
    approve: 'Approuver l’offre',
    approving: 'Publication…',
    approved: 'L’offre est approuvée et visible dans le catalogue.',
    noReview: 'Aucune offre en attente.',
    seller: 'Vendeur',
    offerId: 'Référence de l’offre',
    loggedOutTitle: 'Vendez sur Atlas DZ.',
    loggedOutBody:
      'Ouvrez votre boutique, publiez vos produits et gérez vos commandes au même endroit. Vous préparez les colis et choisissez vos conditions de livraison.',
    localLink: 'Ouvrir la session de test locale',
    localTitle: 'Comptes de test locaux',
    localBody:
      'Ces comptes synthétiques servent uniquement à vérifier les parcours sur cet ordinateur. Ils ne créent pas de compte réel.',
    sellerLogin: 'Continuer comme vendeur de test',
    adminLogin: 'Continuer comme administrateur de test',
    localBadge: 'LOCAL · Données synthétiques',
    errorTitle: 'L’espace est momentanément indisponible.',
    retry: 'Réessayer',
    reconnect: 'Revenir à la connexion',
    accessTitle: 'Connexion ou autorisation requise.',
    accessBody: 'Votre session a expiré ou ce compte ne peut pas accéder à cet espace.',
    invalid:
      'Vérifiez le produit, le prix, le stock et les conditions. Utilisez des montants positifs et au maximum deux décimales.',
    forbidden: 'Ce compte n’a pas l’autorisation nécessaire.',
    variantRequired: 'Choisissez l’option (taille, couleur, modèle) que cette offre vend.',
    promoTooSmall:
      'Promotion refusée : le prix promo doit être au moins 5 % sous le prix de référence (votre prix, ou le prix d’avant une hausse des 30 derniers jours).',
    planLimit:
      'Formule Gratuite : limite d’offres atteinte. Passez à Pro (Abonnement et factures) pour en ajouter.',
    selectVariant: 'Choisir l’option',
    variantHelp:
      'Une offre par option : créez-en une autre pour chaque taille ou couleur que vous vendez.',
    variantSold: 'Option vendue :',
    variantsLocked:
      'Ce produit est déjà vendu sans options : proposez un nouveau produit pour la version avec tailles ou couleurs.',
    brandModel: 'Indiquez la marque et le modèle (cochez « Sans marque / fait main » si besoin).',
    descriptionShort:
      'Donnez un nom et une description d’au moins 40 caractères, ou cochez « Aidez-moi ».',
    photoRequired: 'Au moins une photo du produit est nécessaire (2 au plus) avant la validation.',
    photoInvalid: 'Photo refusée : choisissez une image JPEG, PNG ou WebP de 5 Mo au plus.',
    unauthorized: 'Votre session a expiré. Reconnectez-vous pour continuer.',
    conflict:
      'Cette offre existe déjà ou son statut a changé. Actualisez la liste avant de réessayer.',
    unavailable: 'Le service ne répond pas. Réessayez dans quelques instants.',
    csrf: 'La demande n’a pas pu être vérifiée. Rechargez cette page et réessayez.',
    localDisabled: 'Les comptes de test sont désactivés sur cet environnement.',
    PENDING_REVIEW: 'En cours de validation',
    APPROVED: 'En ligne',
    REJECTED: 'Refusée',
    SUSPENDED: 'Suspendue',
    PAUSED: 'Masquée',
    WITHDRAWN: 'Supprimée',
  },
  en: {
    editOffer: 'Edit price and stock',
    saveOffer: 'Save changes',
    updatedOffer: 'Offer updated. Orders already placed keep their terms.',
    editHelp:
      'Enter only the stock still available for sale, excluding quantities reserved for orders. Those reservations are not changed. Prices and times of existing orders stay the same. No change to moderation status.',
    reloadOffer: 'Reload the current values before editing',
    offerLocked: 'This offer is refused or suspended. Editing is disabled.',
    workspace: 'Seller Center',
    moderation: 'Moderation',
    offers: 'My offers',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    logoutFailure: 'The server did not confirm sign-out. Try again to revoke your session.',
    language: 'English',
    skip: 'Skip to content',
    responsibility: 'Your products. Your preparation. Your delivery.',
    responsibilityBody:
      'Atlas DZ brings your offers to customers. You stay in control of your stock and shipping.',
    offerTitle: 'Your offers, in one place.',
    offerBody: 'Manage what customers find in your shop.',
    newOffer: 'Add an offer',
    total: 'Offers in total',
    live: 'Live',
    pending: 'To review',
    stock: 'Available stock',
    empty: 'Your first offer starts here.',
    emptyBody: 'Choose a catalogue product and enter your price, stock and delivery terms.',
    product: 'Product',
    price: 'Price (DZD)',
    quantity: 'Available quantity',
    handling: 'Preparation (days)',
    delivery: 'Old indicative rate (DZD)',
    status: 'Status',
    units: 'units',
    days: 'd',
    free: 'Free',
    createTitle: 'A new offer for your shop.',
    createBody: 'Add an offer (price, stock, option) to one of your products.',
    selectProduct: 'Choose a product',
    priceHelp: 'Unit price in dinars, up to two decimals.',
    quantityHelp: 'Your available stock, from 0 to 1,000,000.',
    handlingHelp: 'Time before shipping, from 0 to 30 days.',
    preorder: 'Pre-order',
    preorderLabel: 'Pre-order item (not in stock yet, for example imported)',
    preorderHelp:
      'Buyers see the estimated time and accept it before ordering. Stock becomes the number of pre-orders accepted.',
    preorderMin: 'Estimated time: earliest (days)',
    preorderMax: 'Estimated time: latest (days)',
    preorderOrigin: 'Ships from (optional)',
    preorderOriginExample: 'Turkey, China, France…',
    preorderDeposit: 'Deposit asked (% of the price)',
    preorderDepositHelp:
      'The client sees it before pre-ordering. You collect it yourself (BaridiMob, CCP…) then accept; Atlas DZ receives no money. The rest is paid on delivery.',
    deliveryHelp:
      'Legacy field, ignored in quotes. Set rates per destination under Delivery and cash on delivery.',
    submit: 'Send for review',
    submitting: 'Sending…',
    submitted: 'Your offer was sent for review.',
    back: 'Back to offers',
    review: 'Offers to review',
    reviewBody: 'Check price, stock and terms before publishing.',
    approve: 'Approve the offer',
    approving: 'Publishing…',
    approved: 'The offer is approved and visible in the catalogue.',
    noReview: 'No offers waiting.',
    seller: 'Seller',
    offerId: 'Offer reference',
    loggedOutTitle: 'Sell on Atlas DZ.',
    loggedOutBody:
      'Open your shop, publish products and manage orders in one place. You prepare parcels and set your delivery terms.',
    localLink: 'Open the local test session',
    localTitle: 'Local test accounts',
    localBody:
      'These synthetic accounts only check the journeys on this computer. They do not create a real account.',
    sellerLogin: 'Continue as the test seller',
    adminLogin: 'Continue as the test administrator',
    localBadge: 'LOCAL · Synthetic data',
    errorTitle: 'The workspace is briefly unavailable.',
    retry: 'Try again',
    reconnect: 'Back to sign-in',
    accessTitle: 'Sign-in or permission required.',
    accessBody: 'Your session expired or this account cannot access this area.',
    invalid:
      'Check the product, price, stock and terms. Use positive amounts with at most two decimals.',
    forbidden: 'This account does not have the required permission.',
    variantRequired: 'Choose the option (size, colour, style) this offer sells.',
    promoTooSmall:
      'Sale refused: the sale price must be at least 5 % below the reference price (your price, or the price before a raise in the last 30 days).',
    planLimit: 'Free plan: offer limit reached. Switch to Pro (Plan and bills) to add more.',
    selectVariant: 'Choose the option',
    variantHelp: 'One offer per option: create another for each size or colour you sell.',
    variantSold: 'Option sold:',
    variantsLocked:
      'This product is already sold without options: propose a new product for the version with sizes or colours.',
    brandModel: 'Enter the brand and model (tick “No brand / handmade” if needed).',
    descriptionShort: 'Give a name and a description of at least 40 characters, or tick “Help me”.',
    photoRequired: 'At least one product photo is needed (2 at most) before approval.',
    photoInvalid: 'Photo refused: choose a JPEG, PNG or WebP image of at most 5 MB.',
    unauthorized: 'Your session expired. Sign in again to continue.',
    conflict:
      'This offer already exists or its status changed. Refresh the list before trying again.',
    unavailable: 'The service is not responding. Try again in a moment.',
    csrf: 'The request could not be verified. Reload this page and try again.',
    localDisabled: 'Test accounts are disabled in this environment.',
    PENDING_REVIEW: 'Under review',
    APPROVED: 'Live',
    REJECTED: 'Refused',
    SUSPENDED: 'Suspended',
    PAUSED: 'Hidden',
    WITHDRAWN: 'Deleted',
  },
  ar: {
    editOffer: 'تعديل السعر والمخزون',
    saveOffer: 'حفظ التعديلات',
    updatedOffer: 'تم تحديث العرض. تحتفظ الطلبات السابقة بشروطها.',
    editHelp:
      'أدخل فقط المخزون المتاح للبيع دون الكميات المحجوزة للطلبات. لن تتغير الحجوزات ولا أسعار ومهل الطلبات السابقة ولا حالة المراجعة.',
    reloadOffer: 'إعادة تحميل القيم الحالية قبل التعديل',
    offerLocked: 'هذا العرض مرفوض أو موقوف. التعديل غير متاح.',
    workspace: 'مساحة البائع',
    moderation: 'مراجعة العروض',
    offers: 'عروضي',
    signOut: 'تسجيل الخروج',
    signingOut: 'جارٍ تسجيل الخروج…',
    logoutFailure: 'لم يؤكد الخادم إنهاء الجلسة. حاول مجدداً لإلغائها.',
    language: 'Français',
    skip: 'الانتقال إلى المحتوى',
    responsibility: 'منتجاتك. تحضيرك. توصيلك.',
    responsibilityBody: 'يربط Atlas DZ عروضك بالعملاء. أنت تدير المخزون وشحن الطلبات.',
    offerTitle: 'عروضك، في مكان واحد.',
    offerBody: 'أدر ما يكتشفه العملاء في متجرك.',
    newOffer: 'إضافة عرض',
    total: 'إجمالي العروض',
    live: 'منشورة',
    pending: 'للمراجعة',
    stock: 'المخزون المتوفر',
    empty: 'عرضك الأول يبدأ هنا.',
    emptyBody: 'اختر منتجاً من الكتالوج وحدد السعر والمخزون وشروط التوصيل.',
    product: 'المنتج',
    price: 'السعر (دج)',
    quantity: 'الكمية المتوفرة',
    handling: 'مدة التحضير (أيام)',
    delivery: 'التعريفة الإرشادية القديمة (دج)',
    status: 'الحالة',
    units: 'وحدات',
    days: 'يوم',
    free: 'مجاني',
    createTitle: 'عرض جديد لمتجرك.',
    createBody: 'أضف عرضًا (السعر، المخزون، الخيار) إلى أحد منتجاتك.',
    selectProduct: 'اختر منتجاً',
    priceHelp: 'سعر الوحدة بالدينار، مع منزلتين عشريتين كحد أقصى.',
    quantityHelp: 'المخزون المتوفر من 0 إلى 1 000 000.',
    handlingHelp: 'المدة قبل الشحن من 0 إلى 30 يوماً.',
    preorder: 'طلب مسبق',
    preorderLabel: 'منتج بالطلب المسبق (غير متوفر بعد، مثلاً مستورد)',
    preorderHelp:
      'يرى المشترون المدة المتوقعة ويوافقون عليها قبل الطلب. يصبح المخزون عدد الطلبات المسبقة المقبولة.',
    preorderMin: 'المدة المتوقعة: على الأقل (أيام)',
    preorderMax: 'المدة المتوقعة: على الأكثر (أيام)',
    preorderOrigin: 'المصدر (اختياري)',
    preorderOriginExample: 'تركيا، الصين، فرنسا…',
    preorderDeposit: 'العربون المطلوب (٪ من السعر)',
    preorderDepositHelp:
      'يراه الزبون قبل الطلب المسبق. تستلمه بنفسك (BaridiMob، CCP…) ثم تقبل؛ لا تتلقى Atlas DZ أي مال. يُدفع الباقي عند الاستلام.',
    deliveryHelp:
      'حقل قديم لا يُستخدم في عرض السعر. اضبط التعريفة حسب الوجهة في التوصيل والدفع عند الاستلام.',
    submit: 'إرسال للمراجعة',
    submitting: 'جارٍ الإرسال…',
    submitted: 'تم إرسال عرضك للمراجعة.',
    back: 'العودة إلى العروض',
    review: 'عروض تنتظر المراجعة',
    reviewBody: 'تحقق من السعر والمخزون والشروط قبل النشر.',
    approve: 'الموافقة على العرض',
    approving: 'جارٍ النشر…',
    approved: 'تمت الموافقة على العرض وهو ظاهر في الكتالوج.',
    noReview: 'لا توجد عروض تنتظر المراجعة.',
    seller: 'البائع',
    offerId: 'مرجع العرض',
    loggedOutTitle: 'بِع على أطلس دي زد.',
    loggedOutBody:
      'افتح متجرك وانشر منتجاتك وتابع طلباتك من مكان واحد. أنت تحضّر الطرود وتحدد شروط التوصيل.',
    localLink: 'فتح جلسة الاختبار المحلية',
    localTitle: 'حسابات اختبار محلية',
    localBody: 'هذه حسابات تجريبية للتحقق من المسارات على هذا الجهاز فقط. لا تنشئ حساباً حقيقياً.',
    sellerLogin: 'المتابعة كبائع تجريبي',
    adminLogin: 'المتابعة كمسؤول تجريبي',
    localBadge: 'محلي · بيانات تجريبية',
    errorTitle: 'المساحة غير متاحة مؤقتاً.',
    retry: 'إعادة المحاولة',
    reconnect: 'العودة إلى تسجيل الدخول',
    accessTitle: 'يلزم تسجيل الدخول أو الحصول على صلاحية.',
    accessBody: 'انتهت جلستك أو لا يمكن لهذا الحساب الوصول إلى هذه المساحة.',
    invalid:
      'تحقق من المنتج والسعر والمخزون والشروط. استخدم مبالغ موجبة بمنزلتين عشريتين كحد أقصى.',
    forbidden: 'هذا الحساب لا يملك الصلاحية المطلوبة.',
    variantRequired: 'اختر الخيار (المقاس، اللون، الطراز) الذي يبيعه هذا العرض.',
    promoTooSmall:
      'تخفيض مرفوض: يجب أن يكون السعر المخفض أقل بـ 5٪ على الأقل من السعر المرجعي (سعرك، أو السعر قبل رفعه خلال آخر 30 يوماً).',
    planLimit:
      'الباقة المجانية: بلغت الحد الأقصى للعروض. انتقل إلى Pro (الاشتراك والفواتير) لإضافة المزيد.',
    selectVariant: 'اختر الخيار',
    variantHelp: 'عرض واحد لكل خيار: أنشئ عرضًا آخر لكل مقاس أو لون تبيعه.',
    variantSold: 'الخيار المعروض:',
    variantsLocked:
      'هذا المنتج يُباع بالفعل دون خيارات: اقترح منتجًا جديدًا للنسخة ذات المقاسات أو الألوان.',
    brandModel: 'أدخل العلامة والطراز (اختر « بدون علامة / صنع يدوي » عند الحاجة).',
    descriptionShort: 'أدخل اسمًا ووصفًا من 40 حرفًا على الأقل، أو اختر «ساعدني».',
    photoRequired: 'يلزم وجود صورة واحدة على الأقل للمنتج (صورتان كحد أقصى) قبل الموافقة.',
    photoInvalid: 'الصورة مرفوضة: اختر صورة JPEG أو PNG أو WebP لا تتجاوز 5 ميغابايت.',
    unauthorized: 'انتهت جلستك. سجل الدخول من جديد للمتابعة.',
    conflict: 'هذا العرض موجود بالفعل أو تغيرت حالته. حدّث القائمة قبل المحاولة مجدداً.',
    unavailable: 'الخدمة لا تستجيب. يرجى المحاولة بعد قليل.',
    csrf: 'تعذر التحقق من الطلب. أعد تحميل الصفحة وحاول مجدداً.',
    localDisabled: 'حسابات الاختبار غير مفعلة في هذه البيئة.',
    PENDING_REVIEW: 'قيد المراجعة',
    APPROVED: 'منشور',
    REJECTED: 'مرفوض',
    SUSPENDED: 'معلق',
    PAUSED: 'مخفي',
    WITHDRAWN: 'محذوف',
  },
} as const;

/** A product title with the option sold, if any: "T-shirt — M". */
export const withVariant = (title: string, label?: string | null) =>
  label ? `${title} — ${label}` : title;
/** « … — Pack de 3 » for a pack bought (owner, 2026-12-21); unchanged for single pieces. */
export const withPack = (title: string, packSize: number | null | undefined, locale: Locale) =>
  packSize && packSize > 1
    ? `${title} — ${locale === 'ar' ? `حزمة من ${packSize}` : locale === 'en' ? `Pack of ${packSize}` : `Pack de ${packSize}`}`
    : title;
