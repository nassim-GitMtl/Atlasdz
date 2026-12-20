/** From this many left, clients see « Stock faible », never a number (owner, 2026-12-20). */
export const LOW_STOCK = 5;

export const isLowStock = (quantity: number) => quantity > 0 && quantity <= LOW_STOCK;

/** What clients see about stock (FR, AR, EN): never the exact quantity, only when it is low. */
export function stockWords(quantity: number): readonly [string, string, string] {
  return isLowStock(quantity)
    ? ['Stock faible', 'مخزون منخفض', 'Low stock']
    : ['En stock', 'متوفر', 'In stock'];
}
