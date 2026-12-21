import Link from 'next/link';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

const content = {
  fr: {
    title: 'Aide et retours',
    intro:
      'Les réponses pour préparer votre achat ou retrouver une commande sur Atlas DZ — Algérie.',
    account: 'Suivre une commande ou ouvrir une demande',
    accountBody:
      'Connectez-vous pour retrouver vos commandes et vos échanges privés avec les boutiques.',
    signIn: 'Accéder à mes commandes',
    browse: 'Continuer mes achats',
    questions: [
      [
        'Comment payer ?',
        'Vous payez en espèces à la réception, au vendeur ou à son livreur. Le récapitulatif indique le montant de chaque vendeur avant la confirmation.',
      ],
      [
        'Quels sont les frais et délais de livraison ?',
        'Choisissez votre commune pour voir les boutiques qui vous livrent et leurs tarifs. Chaque vendeur facture sa livraison. Le délai de préparation et le délai de transport sont distincts ; les estimations disponibles s’affichent avant la confirmation.',
      ],
      [
        'Comment suivre ma commande ?',
        'Ouvrez « Mes commandes » pour consulter les étapes et écrire à la boutique. Si vous avez commandé sans e-mail, conservez le lien privé de suivi affiché après la commande.',
      ],
      [
        'Comment annuler ou demander un retour ?',
        'Depuis la commande, utilisez l’action d’annulation lorsqu’elle est disponible, ou « Demander un retour » pour expliquer le problème à la boutique. Les articles en stock peuvent être annulés avant l’acceptation ; pour les imports, avant l’étape « Acheté ». Les conditions de retour doivent être vérifiées auprès du vendeur avant l’achat.',
      ],
      [
        'Comment contacter une boutique avant de commander ?',
        'Utilisez « Poser une question » sur le produit ou la messagerie de la boutique. Connectez-vous pour conserver les réponses au même endroit.',
      ],
    ],
    terms: 'Conditions de vente',
    privacy: 'Confidentialité',
  },
  en: {
    title: 'Help and returns',
    intro: 'Answers to help you shop and follow an order on Atlas DZ — Algeria.',
    account: 'Follow an order or request help',
    accountBody: 'Sign in to see your orders and private conversations with shops.',
    signIn: 'Open my orders',
    browse: 'Continue shopping',
    questions: [
      [
        'How do I pay?',
        'Pay cash on delivery to the seller or their courier. Your order summary shows the amount payable to each seller before you confirm.',
      ],
      [
        'What are the delivery fees and times?',
        'Choose your commune to see the shops that deliver there and their fees. Each seller charges for their delivery. Preparation and transit times are separate; available estimates appear before confirmation.',
      ],
      [
        'How do I track an order?',
        'Open My orders to see its progress and message the shop. If you ordered without email, keep the private tracking link shown after your order.',
      ],
      [
        'How do I cancel or request a return?',
        'Open the order and use its cancellation action when available, or Request a return to explain the issue to the shop. In-stock orders can be cancelled before acceptance; imports can be cancelled before the Bought stage. Check the seller’s return conditions before buying.',
      ],
      [
        'How do I contact a shop before ordering?',
        'Use Ask a question on the product or the shop’s messages. Sign in to keep replies together.',
      ],
    ],
    terms: 'Sales terms',
    privacy: 'Privacy',
  },
  ar: {
    title: 'المساعدة والإرجاع',
    intro: 'إجابات تساعدك على الشراء ومتابعة طلبك على أطلس دي زد — الجزائر.',
    account: 'متابعة طلب أو طلب المساعدة',
    accountBody: 'سجّل الدخول للاطلاع على طلباتك ومحادثاتك الخاصة مع المتاجر.',
    signIn: 'الانتقال إلى طلباتي',
    browse: 'متابعة التسوق',
    questions: [
      [
        'كيف أدفع؟',
        'تدفع نقدًا عند الاستلام للبائع أو شركة التوصيل التابعة له. يعرض ملخص الطلب المبلغ المستحق لكل بائع قبل التأكيد.',
      ],
      [
        'ما تكاليف التوصيل ومدته؟',
        'اختر بلديتك لعرض المتاجر التي توصل إليها وأسعارها. يحسب كل بائع توصيله بشكل منفصل. مدة التحضير تختلف عن مدة النقل، وتظهر التقديرات المتاحة قبل التأكيد.',
      ],
      [
        'كيف أتابع طلبي؟',
        'افتح «طلباتي» للاطلاع على المراحل ومراسلة المتجر. إذا طلبت دون بريد إلكتروني، احتفظ برابط المتابعة الخاص الذي يظهر بعد تسجيل الطلب.',
      ],
      [
        'كيف ألغي الطلب أو أطلب الإرجاع؟',
        'افتح الطلب واستخدم الإلغاء عندما يكون متاحًا، أو «طلب الإرجاع» لشرح المشكلة للمتجر. يمكن إلغاء طلبات المنتجات المتوفرة قبل القبول، وطلبات الاستيراد قبل مرحلة «تم الشراء». تحقق من شروط الإرجاع لدى البائع قبل الشراء.',
      ],
      [
        'كيف أتواصل مع متجر قبل الطلب؟',
        'استخدم «اطرح سؤالًا» في صفحة المنتج أو مراسلات المتجر. سجّل الدخول لحفظ الردود في مكان واحد.',
      ],
    ],
    terms: 'شروط البيع',
    privacy: 'الخصوصية',
  },
} as const;

export function PublicHelp({ locale }: { readonly locale: Locale }) {
  const t = content[locale];
  return (
    <section className="page-container public-help">
      <header>
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </header>
      <div className="public-help__layout">
        <div className="public-help__questions">
          {t.questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
        <aside className="public-help__account">
          <h2>{t.account}</h2>
          <p>{t.accountBody}</p>
          <Link
            className="button button--primary"
            href={localizedHref('/login', locale, { next: '/support' })}
          >
            {t.signIn}
          </Link>
          <Link href={localizedHref('/search', locale)}>{t.browse}</Link>
          <nav aria-label={lang(locale, 'Informations', 'معلومات', 'Information')}>
            <Link href={localizedHref('/legal/conditions', locale)}>{t.terms}</Link>
            <Link href={localizedHref('/legal/confidentialite', locale)}>{t.privacy}</Link>
          </nav>
        </aside>
      </div>
    </section>
  );
}
