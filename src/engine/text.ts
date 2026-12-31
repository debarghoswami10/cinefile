const WORDS = (
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen " +
  "sixteen seventeen eighteen nineteen twenty"
).split(" ");
const ROMAN = ["ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
const NUMBERS = new Map([
  ...WORDS.map((w, i) => [w, String(i + 1)] as const),
  ...ROMAN.map((r, i) => [r, String(i + 2)] as const),
]);
/** "Part", "Vol." and so on add nothing once the number is there. */
const COUNTERS = /\b(?:part|pt|vol|volume|chapter|episode|ep) (?=\d)/g;

/** Lower case, no accents or punctuation. */
export function clean(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ø/g, "o").replace(/ł/g, "l").replace(/æ/g, "ae").replace(/ß/g, "ss")
    .replace(/[&+]/g, " and ")
    .replace(/['’‘`´.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Also without a leading article. */
export const simplify = (text: string) => clean(text).replace(/^(the|a|an) (?=.)/, "");

/**
 * Also writes every number the same way, so "Ocean's Eight" equals "oceans 8" and
 * "The Godfather Part II" equals "godfather 2". A lone V or X only counts as a
 * number at the end of a title or after "part", so "V for Vendetta" is safe.
 */
export function normalize(text: string): string {
  const words = simplify(text).split(" ");
  return words
    .map((w, i) => {
      if (w === "i") return /^(part|episode|chapter|vol|volume)$/.test(words[i - 1]) ? "1" : w;
      if ((w === "v" || w === "x") && !(i > 0 && (i === words.length - 1 || /^(part|episode|chapter)$/.test(words[i - 1])))) return w;
      return NUMBERS.get(w) ?? w;
    })
    .join(" ")
    .replace(COUNTERS, "");
}

/** Edit distance where swapping two neighbouring letters counts as one mistake. */
export function distance(a: string, b: string, limit: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return Infinity;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      row[j] = d;
      if (d < least) least = d;
    }
    if (least > limit) return Infinity;
    before = prev;
    prev = row;
  }
  return prev[b.length] <= limit ? prev[b.length] : Infinity;
}

/** Longer answers earn more forgiveness. */
export const typosAllowed = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : length < 13 ? 2 : 3);

export const digits = (text: string) => text.replace(/\D+/g, " ").trim();
export const squash = (text: string) => text.replace(/ /g, "");
