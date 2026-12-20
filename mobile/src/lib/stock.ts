/** From this many left, clients see « Plus que N en stock » (owner, 2026-12-20). */
export const LOW_STOCK = 5;

export const isLowStock = (quantity: number) => quantity > 0 && quantity <= LOW_STOCK;

/** What clients see about stock (FR, AR, EN): never the exact quantity, only when it is low. */
export function stockWords(quantity: number): readonly [string, string, string] {
  return isLowStock(quantity)
    ? [
        `Plus que ${quantity} en stock`,
        `بقي ${quantity} فقط في المخزون`,
        `Only ${quantity} left in stock`,
      ]
    : ['En stock', 'متوفر', 'In stock'];
}
