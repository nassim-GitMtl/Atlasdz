/** Where a shop's free shipping applies: whole wilayas, and communes one by one. */
export interface FreePlaces {
  readonly wilayaIds: readonly string[];
  readonly communeIds: readonly string[];
}
const without = (list: readonly string[], drop: readonly string[]) =>
  list.filter((id) => !drop.includes(id));

export const wilayaState = (
  places: FreePlaces,
  wilayaId: string,
  communeIds: readonly string[],
): 'all' | 'some' | 'none' =>
  places.wilayaIds.includes(wilayaId)
    ? 'all'
    : communeIds.some((id) => places.communeIds.includes(id))
      ? 'some'
      : 'none';

/** The whole wilaya, or none of it. */
export function toggleWilaya(
  places: FreePlaces,
  wilayaId: string,
  communeIds: readonly string[],
): FreePlaces {
  const on = places.wilayaIds.includes(wilayaId);
  return {
    wilayaIds: on ? without(places.wilayaIds, [wilayaId]) : [...places.wilayaIds, wilayaId],
    communeIds: without(places.communeIds, communeIds),
  };
}

/** One commune: taken out of a whole wilaya, the others stay; the last one added makes it whole. */
export function toggleCommune(
  places: FreePlaces,
  wilayaId: string,
  communeIds: readonly string[],
  id: string,
): FreePlaces {
  const whole = places.wilayaIds.includes(wilayaId);
  const before = whole ? communeIds : communeIds.filter((c) => places.communeIds.includes(c));
  const now = before.includes(id) ? without(before, [id]) : [...before, id];
  const rest = without(places.communeIds, communeIds);
  return now.length === communeIds.length
    ? { wilayaIds: [...without(places.wilayaIds, [wilayaId]), wilayaId], communeIds: rest }
    : { wilayaIds: without(places.wilayaIds, [wilayaId]), communeIds: [...rest, ...now] };
}
