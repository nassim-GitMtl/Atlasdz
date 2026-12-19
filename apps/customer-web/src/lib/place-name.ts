/** The register writes French names in capitals: « MOSTAGANEM » reads « Mostaganem ». */
export const pretty = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(
          /(^|[\s'’-])(\p{L})/gu,
          (_, sep: string, letter: string) => sep + letter.toUpperCase(),
        )
    : name;
