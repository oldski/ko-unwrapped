const MAX_WORDS = 6;

/**
 * Turns a search box value into one ILIKE pattern per word.
 *
 * Each word has to match somewhere (track name or an artist name), so
 * "radiohead creep" finds the track even though neither field holds both
 * words. Wildcards typed by the user are escaped so they match literally.
 */
export function splitQueryWords(q: string): string[] {
  return q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_WORDS)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);
}
