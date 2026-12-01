/**
 * Verified seller badge: staff checked the seller's register document and NIF against its
 * declared identity (migration 000056). The texts say what was checked and what it does not
 * mean; nothing is shown without a recorded check.
 */
type Locale = 'fr' | 'ar' | 'en';

export const verifiedLabel = (locale: Locale) =>
  locale === 'ar' ? 'بائع موثّق' : locale === 'en' ? 'Verified seller' : 'Vendeur vérifié';

/** What the badge means; with the check date on the store page. */
export function verifiedMeaning(locale: Locale, date: string | null): string {
  if (locale === 'ar')
    return `تحققت أطلس DZ من وثيقة التسجيل (السجل التجاري أو بطاقة الحرفي أو المقاول الذاتي) ورقم التعريف الجبائي لهذا البائع${date ? ` في ${date}` : ''}. يخص هذا التحقق هوية البائع فقط: لا يضمن المنتجات ولا التوصيل.`;
  if (locale === 'en')
    return `Atlas DZ checked this seller’s registration document (commerce register, craftsman or auto-entrepreneur card) and tax ID (NIF)${date ? ` on ${date}` : ''}. The check covers the seller’s identity only: it does not guarantee the products or the delivery.`;
  return `Atlas DZ a contrôlé le document d’immatriculation (registre du commerce, carte d’artisan ou d’auto-entrepreneur) et le NIF de ce vendeur${date ? ` le ${date}` : ''}. Ce contrôle porte sur l’identité du vendeur : il ne garantit ni les produits ni la livraison.`;
}
