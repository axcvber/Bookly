// Letters that do not split into a base letter and an accent.
const special: Record<string, string> = {
  æ: 'ae',
  ø: 'o',
  å: 'a',
  œ: 'oe',
  ß: 'ss',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  đ: 'd',
};

/** The business name as part of a web address: "Frisør & Søn" → "frisor-son". */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[æøåœßðþłđ]/g, (letter) => special[letter] ?? '')
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)
    .replace(/^-+|-+$/g, '');
  // Names without any Latin letters or digits. The owner can change it later.
  return slug || 'business';
}
