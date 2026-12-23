const HOUR = 3_600_000;

let taken = false;
/**
 * One popup per app launch, whatever it is (owner, 2026-12-23): the first to ask gets it. What
 * a person opens by a tap (« Livrer à ») is not a popup and does not ask.
 */
export function claimPopup(): boolean {
  if (taken) return false;
  taken = true;
  return true;
}
/** Tests only: a new launch. */
export const newLaunch = () => {
  taken = false;
};

/** « Votre panier vous attend »: back after 6 hours with something in the cart, once a day. */
export const cartReminderDue = (state: {
  readonly now: number;
  readonly count: number;
  readonly lastVisit: number;
  readonly lastShown: number;
}): boolean =>
  state.count > 0 &&
  state.lastVisit > 0 &&
  state.now - state.lastVisit >= 6 * HOUR &&
  state.now - state.lastShown >= 24 * HOUR;

/** « On vous prévient si le prix baisse ? »: after a heart, again 30 days after a « Non merci ». */
export const priceAlertDue = (now: number, lastAsked: number): boolean =>
  now - lastAsked >= 30 * 24 * HOUR;
