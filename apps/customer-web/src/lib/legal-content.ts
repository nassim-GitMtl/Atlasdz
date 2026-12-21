/**
 * Legal page TEMPLATES describing how the marketplace actually operates. They must be reviewed
 * by Algerian counsel before launch; set ATLAS_LEGAL_REVIEWED=true only after that review.
 * Company facts come from ATLAS_LEGAL_* environment variables.
 */
export type LegalPage = 'mentions-legales' | 'conditions' | 'confidentialite';
export const LEGAL_PAGES: readonly LegalPage[] = [
  'mentions-legales',
  'conditions',
  'confidentialite',
];

export interface LegalFacts {
  readonly name: string;
  readonly address: string;
  readonly rc: string;
  readonly nif: string;
  readonly email: string;
  readonly phone: string;
  readonly host: string;
  readonly reviewed: boolean;
}

export function legalFacts(
  env: Readonly<Record<string, string | undefined>>,
  _locale: 'fr' | 'ar' | 'en',
): LegalFacts {
  const get = (key: string) => env[key]?.trim() || '';
  const complete = ['NAME', 'ADDRESS', 'RC', 'NIF', 'EMAIL', 'HOST'].every((key) =>
    get(`ATLAS_LEGAL_${key}`),
  );
  return {
    name: get('ATLAS_LEGAL_NAME') || 'Atlas DZ — Algérie',
    address: get('ATLAS_LEGAL_ADDRESS'),
    rc: get('ATLAS_LEGAL_RC'),
    nif: get('ATLAS_LEGAL_NIF'),
    email: get('ATLAS_LEGAL_EMAIL'),
    phone: get('ATLAS_LEGAL_PHONE'),
    host: get('ATLAS_LEGAL_HOST'),
    reviewed: complete && env['ATLAS_LEGAL_REVIEWED'] === 'true',
  };
}

type Section = { readonly heading: string; readonly paragraphs: readonly string[] };
type Content = { readonly title: string; readonly sections: readonly Section[] };

/** English readers get the French text, which is the binding version (see the page note). */
export function legalContent(page: LegalPage, locale: 'fr' | 'ar' | 'en', f: LegalFacts): Content {
  const fr: Record<LegalPage, Content> = {
    'mentions-legales': {
      title: 'Mentions légales',
      sections: [
        {
          heading: 'Éditeur de la plateforme',
          paragraphs: [
            [f.name, f.address].filter(Boolean).join(', '),
            [f.rc && `Registre du commerce : ${f.rc}`, f.nif && `NIF : ${f.nif}`]
              .filter(Boolean)
              .join(' — '),
            [f.email, f.phone].filter(Boolean).join(' — '),
          ],
        },
        { heading: 'Hébergement', paragraphs: [f.host] },
        {
          heading: 'Rôle de la plateforme',
          paragraphs: [
            'Atlas DZ est une place de marché : chaque produit est vendu, préparé et livré par le vendeur indiqué sur la fiche. Atlas DZ ne détient pas de stock et n’encaisse aucun paiement.',
          ],
        },
      ],
    },
    conditions: {
      title: 'Conditions générales d’utilisation et de vente',
      sections: [
        {
          heading: '1. Objet',
          paragraphs: [
            `Les présentes conditions régissent l’utilisation de la plateforme éditée par ${f.name} et les commandes passées auprès des vendeurs qui y sont référencés.`,
          ],
        },
        {
          heading: '2. Vendeurs',
          paragraphs: [
            'Les boutiques et les offres sont soumises à la modération d’Atlas DZ. Cela ne constitue pas une garantie d’authenticité de chaque produit. Le vendeur est responsable de ses produits, de leurs prix, de leur conformité, de la préparation et de la livraison de sa commande.',
          ],
        },
        {
          heading: '3. Commande',
          paragraphs: [
            'Le client renseigne les coordonnées nécessaires à la livraison. Une commande sans e-mail est possible lorsque ce parcours est proposé. Le récapitulatif présente, pour chaque vendeur, les articles, les frais de livraison vers la commune choisie et le total à payer.',
            'Chaque vendeur accepte ou refuse sa partie de la commande dans le délai affiché. Sans réponse, elle est annulée automatiquement et aucun paiement n’est dû.',
          ],
        },
        {
          heading: '4. Paiement à la livraison',
          paragraphs: [
            'Le paiement s’effectue en espèces à la réception, auprès du vendeur ou de son transporteur. Atlas DZ ne perçoit aucune somme. Les conditions d’ouverture et de vérification du colis dépendent du vendeur et du transporteur ; renseignez-vous avant de commander.',
          ],
        },
        {
          heading: '5. Livraison et réception',
          paragraphs: [
            'Le vendeur indique le transporteur et la référence de suivi. Le client confirme la réception sur la plateforme. Des refus répétés de colis peuvent entraîner la suspension du paiement à la livraison pour le compte.',
          ],
        },
        {
          heading: '6. Réclamations, retours et remboursements',
          paragraphs: [
            'Le client peut ouvrir une demande d’aide ou de retour depuis sa commande. Le vendeur traite la demande conformément à la réglementation applicable ; Atlas DZ peut intervenir en médiation.',
          ],
        },
        {
          heading: '7. Comptes',
          paragraphs: [
            'L’utilisateur garde ses identifiants confidentiels. Atlas DZ peut suspendre un compte ou un vendeur en cas de fraude, de produit interdit ou de manquement grave.',
          ],
        },
        {
          heading: '8. Contenus publiés et charte de la communauté',
          paragraphs: [
            'Avis, questions, réponses et fiches produits doivent rester respectueux, exacts et utiles. Atlas DZ ne tolère aucun contenu insultant, haineux, discriminatoire, violent, sexuel, trompeur, ni aucune information privée d’autrui (numéro, adresse). Un compte ou un vendeur qui en publie est suspendu.',
            'Chacun peut signaler un contenu ou une boutique depuis le bouton « ⋯ », masquer les avis et questions d’une personne, et bloquer une boutique. L’équipe Atlas DZ examine les signalements sous 24 heures et retire les contenus contraires à ces règles.',
          ],
        },
        {
          heading: '9. Droit applicable',
          paragraphs: [
            'Les présentes conditions sont soumises au droit algérien, notamment à la loi n° 18-05 relative au commerce électronique.',
          ],
        },
      ],
    },
    confidentialite: {
      title: 'Politique de confidentialité',
      sections: [
        {
          heading: 'Responsable du traitement',
          paragraphs: [[f.name, f.address, f.email].filter(Boolean).join(' — ')],
        },
        {
          heading: 'Données traitées et finalités',
          paragraphs: [
            'Compte : e-mail, mot de passe (stocké sous forme chiffrée irréversible), langue, numéro de mobile si vous le confirmez.',
            'Commandes : articles, coordonnées de livraison (nom, téléphone, adresse, commune) transmises uniquement aux vendeurs concernés pour livrer.',
            'Vendeurs : photos de produits et logo que vous choisissez de téléverser (appareil photo ou galerie, uniquement à votre demande), publiés sur votre boutique.',
            'Notifications de l’application : si vous les activez, un identifiant de notification de votre téléphone, transmis au service de notifications d’Expo pour vous prévenir des changements de vos commandes ; il cesse d’être utilisé à la déconnexion et est supprimé avec le compte.',
            'Sécurité : journaux techniques et d’audit pour prévenir la fraude et protéger les comptes.',
          ],
        },
        {
          heading: 'Durées de conservation',
          paragraphs: [
            'Les données de compte sont conservées tant que le compte est actif. Les commandes sont conservées pendant la durée exigée pour les pièces commerciales. Les sauvegardes sont conservées 14 jours.',
          ],
        },
        {
          heading: 'Vos droits',
          paragraphs: [
            'Conformément à la loi n° 18-07 relative à la protection des personnes physiques dans le traitement des données à caractère personnel, vous pouvez accéder à vos données, les télécharger et supprimer votre compte depuis « Mon compte », ou nous écrire.',
          ],
        },
        {
          heading: 'Sous-traitants et hébergement',
          paragraphs: [
            `${f.host ? `Hébergement : ${f.host}. ` : ''}Envoi d’e-mails et de SMS par des prestataires techniques.`,
          ],
        },
        {
          heading: 'Historique de livraison',
          paragraphs: [
            'Pour limiter les colis refusés, une boutique qui reçoit votre commande voit le nombre de vos commandes Atlas DZ livrées, refusées ou non livrées, et annulées, retrouvées par votre compte ou votre numéro de livraison. Elle ne voit ni les autres boutiques ni les produits. Vous voyez les mêmes nombres dans Compte.',
          ],
        },
        {
          heading: 'Bons plans et rappels',
          paragraphs: [
            'Avec un compte, vous recevez par notification et e-mail les bons plans et nouveautés d’Atlas DZ, et un rappel quand votre panier attend depuis 24 heures. Chacun s’arrête en un geste dans Compte, et chaque e-mail de bons plans contient le lien pour ne plus les recevoir.',
          ],
        },
        {
          heading: 'Cookies',
          paragraphs: [
            'Un cookie technique de session, nécessaire à la connexion. Les statistiques de visite ne déposent aucun cookie et ne gardent aucune donnée personnelle.',
            'Les outils de mesure publicitaire de Meta et TikTok sont actifs par défaut. « Refuser » dans Compte › Confidentialité les arrête ; ce choix est gardé dans un cookie (atlas_ads) pendant un an et se change à tout moment.',
          ],
        },
      ],
    },
  };
  const ar: Record<LegalPage, Content> = {
    'mentions-legales': {
      title: 'الإشعارات القانونية',
      sections: [
        {
          heading: 'ناشر المنصة',
          paragraphs: [
            [f.name, f.address].filter(Boolean).join('، '),
            [f.rc && `السجل التجاري: ${f.rc}`, f.nif && `رقم التعريف الجبائي: ${f.nif}`]
              .filter(Boolean)
              .join(' — '),
            [f.email, f.phone].filter(Boolean).join(' — '),
          ],
        },
        { heading: 'الاستضافة', paragraphs: [f.host] },
        {
          heading: 'دور المنصة',
          paragraphs: [
            'أطلس دي زد سوق إلكترونية: يبيع كل منتجٍ البائعُ المذكور في صفحته ويحضّره ويوصله. لا تحتفظ أطلس دي زد بمخزون ولا تحصّل أي مبلغ.',
          ],
        },
      ],
    },
    conditions: {
      title: 'الشروط العامة للاستخدام والبيع',
      sections: [
        {
          heading: '1. الموضوع',
          paragraphs: [
            `تنظم هذه الشروط استخدام المنصة التي تنشرها ${f.name} والطلبات المقدمة لدى البائعين المسجلين فيها.`,
          ],
        },
        {
          heading: '2. البائعون',
          paragraphs: [
            'تخضع المتاجر والعروض لمراجعة أطلس دي زد، ولا تعني المراجعة ضمان أصالة كل منتج. البائع مسؤول عن منتجاته وأسعارها ومطابقتها وتحضير طلبه وتوصيله.',
          ],
        },
        {
          heading: '3. الطلب',
          paragraphs: [
            'يقدم العميل بيانات الاتصال اللازمة للتوصيل. يمكن الطلب دون بريد إلكتروني عندما يكون هذا المسار متاحًا. يعرض الملخص لكل بائع المنتجات ورسوم التوصيل إلى البلدية المختارة والمبلغ المستحق.',
            'يقبل كل بائع جزءه من الطلب أو يرفضه في المهلة المعروضة. وإلا يُلغى تلقائيًا دون أي دفع.',
          ],
        },
        {
          heading: '4. الدفع عند الاستلام',
          paragraphs: [
            'يتم الدفع نقدًا عند الاستلام للبائع أو لناقله. لا تحصّل أطلس دي زد أي مبلغ. تعتمد شروط فتح الطرد وفحصه على البائع والناقل؛ استفسر عنها قبل الطلب.',
          ],
        },
        {
          heading: '5. التوصيل والاستلام',
          paragraphs: [
            'يحدد البائع الناقل ومرجع التتبع. يؤكد العميل الاستلام على المنصة. قد يؤدي رفض الطرود المتكرر إلى تعليق الدفع عند الاستلام للحساب.',
          ],
        },
        {
          heading: '6. الشكاوى والإرجاع والاسترداد',
          paragraphs: [
            'يمكن للعميل فتح طلب مساعدة أو إرجاع من صفحة طلبه. يعالج البائع الطلب وفق التنظيم المعمول به، ويمكن لأطلس دي زد التدخل وسيطًا.',
          ],
        },
        {
          heading: '7. الحسابات',
          paragraphs: [
            'يحافظ المستخدم على سرية بيانات دخوله. يمكن لأطلس دي زد تعليق حساب أو بائع في حالة الاحتيال أو منتج ممنوع أو إخلال جسيم.',
          ],
        },
        {
          heading: '8. المحتوى المنشور وميثاق المجتمع',
          paragraphs: [
            'يجب أن تبقى التقييمات والأسئلة والإجابات وبطاقات المنتجات محترمة وصحيحة ومفيدة. لا تقبل Atlas DZ أي محتوى مسيء أو يحض على الكراهية أو تمييزي أو عنيف أو جنسي أو مضلل، ولا أي معلومة خاصة عن الغير (رقم، عنوان). يُعلَّق الحساب أو البائع الذي ينشر ذلك.',
            'يمكن لكل مستخدم الإبلاغ عن محتوى أو متجر عبر زر «⋯»، وإخفاء تقييمات وأسئلة شخص ما، وحظر متجر. يراجع فريق Atlas DZ البلاغات خلال 24 ساعة ويحذف المحتوى المخالف لهذه القواعد.',
          ],
        },
        {
          heading: '9. القانون المطبق',
          paragraphs: [
            'تخضع هذه الشروط للقانون الجزائري، لا سيما القانون رقم 18-05 المتعلق بالتجارة الإلكترونية.',
          ],
        },
      ],
    },
    confidentialite: {
      title: 'سياسة الخصوصية',
      sections: [
        {
          heading: 'المسؤول عن المعالجة',
          paragraphs: [[f.name, f.address, f.email].filter(Boolean).join(' — ')],
        },
        {
          heading: 'البيانات المعالجة وأغراضها',
          paragraphs: [
            'الحساب: البريد الإلكتروني، كلمة المرور (مخزنة بشكل مشفر لا رجعة فيه)، اللغة، رقم الجوال إذا أكدته.',
            'الطلبات: المنتجات وبيانات التوصيل (الاسم، الهاتف، العنوان، البلدية) تُرسل فقط إلى البائعين المعنيين للتوصيل.',
            'البائعون: صور المنتجات والشعار التي تختار رفعها (الكاميرا أو المعرض، بطلب منك فقط)، وتُنشر في متجرك.',
            'إشعارات التطبيق: إذا فعّلتها، معرّف إشعارات هاتفك، يُرسل إلى خدمة إشعارات Expo لإعلامك بتغيّرات طلباتك؛ ويتوقف استخدامه عند تسجيل الخروج ويُحذف مع الحساب.',
            'الأمان: سجلات تقنية وسجلات تدقيق لمنع الاحتيال وحماية الحسابات.',
          ],
        },
        {
          heading: 'مدة الحفظ',
          paragraphs: [
            'تُحفظ بيانات الحساب ما دام نشطًا. تُحفظ الطلبات طوال المدة المطلوبة للوثائق التجارية. تُحفظ النسخ الاحتياطية 14 يومًا.',
          ],
        },
        {
          heading: 'حقوقك',
          paragraphs: [
            'وفقًا للقانون رقم 18-07 المتعلق بحماية الأشخاص الطبيعيين في مجال معالجة المعطيات ذات الطابع الشخصي، يمكنك الاطلاع على بياناتك وتنزيلها وحذف حسابك من «حسابي» أو مراسلتنا.',
          ],
        },
        {
          heading: 'المتعاقدون من الباطن والاستضافة',
          paragraphs: [
            `${f.host ? `الاستضافة: ${f.host}. ` : ''}إرسال البريد الإلكتروني والرسائل القصيرة عبر مزودين تقنيين.`,
          ],
        },
        {
          heading: 'سجل التوصيل',
          paragraphs: [
            'للحد من الطرود المرفوضة، يرى المتجر الذي يستلم طلبك عدد طلباتك في أطلس دي زد المُسلَّمة والمرفوضة أو غير المُسلَّمة والملغاة، حسب حسابك أو رقم التوصيل. لا يرى المتاجر الأخرى ولا المنتجات. ترى الأعداد نفسها في حسابك.',
          ],
        },
        {
          heading: 'العروض والتذكيرات',
          paragraphs: [
            'مع الحساب تصلك بالإشعار والبريد عروض أطلس دي زد وجديده، وتذكير عندما تنتظر سلتك 24 ساعة. يمكن إيقاف كل منها بلمسة من الحساب، وكل بريد عروض يحمل رابط الإيقاف.',
          ],
        },
        {
          heading: 'ملفات تعريف الارتباط',
          paragraphs: [
            'ملف تقني للجلسة، ضروري لتسجيل الدخول. إحصاءات الزيارات لا تضع أي ملف ولا تحفظ أي بيانات شخصية.',
            'أدوات قياس الإعلانات من Meta وTikTok مفعّلة افتراضيًا. يوقفها زر «رفض» في الحساب › الخصوصية، ويُحفظ هذا الاختيار في ملف (atlas_ads) لمدة سنة ويمكن تغييره في أي وقت.',
          ],
        },
      ],
    },
  };
  const content = (locale === 'ar' ? ar : fr)[page];
  return {
    ...content,
    sections: content.sections
      .map((section) => ({ ...section, paragraphs: section.paragraphs.filter(Boolean) }))
      .filter((section) => section.paragraphs.length > 0),
  };
}

export const legalTitles = {
  fr: {
    'mentions-legales': 'Mentions légales',
    conditions: 'Conditions générales',
    confidentialite: 'Confidentialité',
  },
  en: {
    'mentions-legales': 'Legal notice',
    conditions: 'Terms and conditions',
    confidentialite: 'Privacy',
  },
  ar: {
    'mentions-legales': 'الإشعارات القانونية',
    conditions: 'الشروط العامة',
    confidentialite: 'الخصوصية',
  },
} as const;
