import { normalizePhone } from './format';
import type { DeliveryContact } from './types';

export const emptyContact: DeliveryContact = {
  recipientName: '',
  phone: '',
  addressLine: '',
  city: '',
};

/** Checkout asks first and last name (owner, 2026-12-20); the order keeps one delivery name. */
export function splitName(full: string): { first: string; last: string } {
  const [first = '', ...rest] = full.trim().split(/\s+/);
  return { first, last: rest.join(' ') };
}
export const joinName = (first: string, last: string) => `${first.trim()} ${last.trim()}`.trim();
/** Each part needs 2 to 59 characters. */
export const nameOk = (part: string) => part.trim().length >= 2 && part.trim().length <= 59;

/**
 * An Algerian mobile, so the shop can reach the client on WhatsApp (owner, 2026-12-20): 05, 06
 * or 07 then 8 digits, or +213 / 213 then 9 digits. Stricter than the API, which still reads
 * older orders.
 */
export const ALGERIAN_MOBILE = /^(\+?213|0)[5-7][0-9]{8}$/;

/** Fields that the API's DeliveryContactSchema would reject, and a phone that is not a mobile. */
export function contactErrors(contact: DeliveryContact): Set<keyof DeliveryContact> {
  const bad = new Set<keyof DeliveryContact>();
  const length = (value: string, min: number, max: number) =>
    value.trim().length >= min && value.trim().length <= max;
  if (!length(contact.recipientName, 2, 120)) bad.add('recipientName');
  if (!ALGERIAN_MOBILE.test(normalizePhone(contact.phone))) bad.add('phone');
  // Optional since the simple checkout (the courier calls for the exact place): checked when given.
  const address = contact.addressLine?.trim() ?? '';
  if (address !== '' && !length(address, 5, 240)) bad.add('addressLine');
  const city = contact.city?.trim() ?? '';
  if (city !== '' && !length(city, 2, 120)) bad.add('city');
  // The courier note is optional: empty is fine, otherwise 2–200 characters on one line.
  const note = contact.note?.trim() ?? '';
  if (note !== '' && (!length(note, 2, 200) || /[\r\n]/.test(note))) bad.add('note');
  return bad;
}
