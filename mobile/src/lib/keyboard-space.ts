/** Vertical position on the screen, in points. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** Kept under the field being typed in, so the button after it shows too. */
const ROOM_BELOW = 76;
/** Kept above it, for its label at least in part. */
const ROOM_ABOVE = 12;

/** How much of a box the keyboard covers: a tab bar under the box is not counted twice. */
export function keyboardCover(boxBottom: number, keyboardTop: number): number {
  return Math.max(0, boxBottom - keyboardTop);
}

/** Where to scroll so the field is in view; null when it already is. */
export function scrollToField(field: Span, view: Span, offset: number): number | null {
  const spare = field.top - (view.top + ROOM_ABOVE);
  if (spare < 0) return Math.max(0, offset + spare);
  // Never so far that the top of a tall field goes out of view.
  const move = Math.min(field.bottom + ROOM_BELOW - view.bottom, spare);
  return move > 0 ? offset + move : null;
}
