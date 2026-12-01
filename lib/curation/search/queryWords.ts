const MAX_WORDS = 6;

/*
 * Accented letters and what they are searched as. The same two strings are
 * handed to Postgres' translate(), so the query and the stored names are
 * folded by exactly the same table and "royksopp" finds "Röyksopp".
 */
const FOLDS: [string, string][] = [
  ['àáâãäåāăą', 'a'],
  ['çćč', 'c'],
  ['ďđ', 'd'],
  ['èéêëēęě', 'e'],
  ['ğ', 'g'],
  ['ìíîïīı', 'i'],
  ['ł', 'l'],
  ['ñńň', 'n'],
  ['òóôõöøōő', 'o'],
  ['ř', 'r'],
  ['śšş', 's'],
  ['ť', 't'],
  ['ùúûüūůű', 'u'],
  ['ýÿ', 'y'],
  ['źżž', 'z'],
];

export const FOLD_FROM = FOLDS.map(([from]) => from).join('');
export const FOLD_TO = FOLDS.map(([from, to]) => to.repeat([...from].length)).join('');

const FOLD_MAP = new Map([...FOLD_FROM].map((ch, i) => [ch, FOLD_TO[i]]));

/** Lower-cased with accents removed. Mirrors `translate(lower(x), FOLD_FROM, FOLD_TO)` in SQL. */
export function foldAccents(text: string): string {
  return [...text.toLowerCase()].map((ch) => FOLD_MAP.get(ch) ?? ch).join('');
}

/**
 * Turns a search box value into one LIKE pattern per word.
 *
 * Each word has to match somewhere (track name or an artist name), so
 * "radiohead creep" finds the track even though neither field holds both
 * words. Patterns are folded, so compare them against folded text.
 * Wildcards typed by the user are escaped so they match literally.
 */
export function splitQueryWords(q: string): string[] {
  return foldAccents(q)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_WORDS)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);
}
