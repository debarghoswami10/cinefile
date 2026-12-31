import { clean, digits, distance, normalize, simplify, squash, typosAllowed } from "./text";

export type Kind = "film" | "person";

/** Every way an answer can be typed, worked out once per question. */
export interface Forms {
  full: string[];
  /** The same answers with "the" and number words left as written, for typos inside those. */
  plain: string[];
  /** Subtitles that stand alone: "The Empire Strikes Back". */
  parts: string[];
}

const GENERIC = /^((part|pt|vol|volume|chapter|episode|ep|book) \w+|\d+|movie|film|final chapter)$/;
const SMALL = new Set("the a an and of to in on for at with from".split(" "));

export function formsOf(kind: Kind, names: string[]): Forms {
  const full = new Set<string>();
  const parts = new Set<string>();
  for (const name of names) {
    full.add(normalize(name));
    if (kind === "person") {
      const plain = simplify(name).replace(/ (jr|sr|ii|iii|iv)$/, "");
      full.add(plain);
      parts.add(plain.replace(/ [a-z](?= )/g, "")); // Samuel L. Jackson
      continue;
    }
    for (const part of name.split(/: | - | – | — | or \(|\//).slice(1)) {
      if (!GENERIC.test(simplify(part)) && normalize(part).length >= 5) parts.add(normalize(part));
    }
  }
  full.delete("");
  return { full: [...full], plain: [...new Set(names.map(clean))], parts: [...parts].filter((p) => !full.has(p)) };
}

/** Forms of what the player typed. "Toy Story 1" also means "Toy Story". */
function typedForms(text: string): string[] {
  const main = normalize(text);
  return main.endsWith(" 1") ? [main, main.slice(0, -2)] : [main];
}

const same = (a: string, b: string) => a === b || squash(a) === squash(b);

/** The same title or name, give or take punctuation, spacing, accents and how numbers are written. */
export function exact(forms: Forms, text: string): boolean {
  return (
    typedForms(text).some((t) => forms.full.some((f) => same(t, f)) || forms.parts.some((p) => same(t, p))) ||
    forms.plain.some((p) => same(clean(text), p)) // "TheDeparted"
  );
}

/** How many typos apart the whole answers are, or Infinity if that is too many. */
export function typos(forms: Forms, text: string): number {
  const apart = (a: string, b: string) => distance(squash(a), squash(b), typosAllowed(squash(b).length));
  let best = Infinity;
  for (const form of [...forms.full, ...forms.parts]) {
    for (const t of typedForms(text)) {
      if (digits(t) === digits(form)) best = Math.min(best, apart(t, form)); // Part 2 is never a typo for Part 3
    }
  }
  // "sevsn" for "Seven", or "se7en": the number itself is misspelled.
  const typed = clean(text);
  const number = digits(normalize(text));
  for (const form of forms.plain) {
    const same = number === digits(normalize(form));
    if (same || (!number && !digits(form))) best = Math.min(best, apart(typed, form));
  }
  return best;
}

/** One word against another, with its own small allowance. */
const wordTypos = (a: string, b: string) =>
  a === b ? 0 : /\d/.test(a + b) || Math.min(a.length, b.length) < 5 ? Infinity : distance(a, b, Math.min(2, typosAllowed(b.length)));

/** "damon", "de niro", or "sirsha ronan": a surname, with a first name that at least starts the same. */
export function surname(forms: Forms, text: string): number {
  const typed = simplify(text).split(" ");
  let best = Infinity;
  for (const form of forms.full) {
    const name = form.split(" ");
    if (name.length < 2) continue;
    if (typed.length < name.length && form.endsWith(" " + typed.join(" "))) return 0;
    const last = wordTypos(typed[typed.length - 1], name[name.length - 1]);
    if (typed.length === 1 || (typed.length === name.length && typed[0][0] === name[0][0] && last === 0)) {
      best = Math.min(best, last + (typed.length > 1 ? 1 : 0));
    }
  }
  return best;
}

/** Part of a title, words in order: "harry potter chamber" or "return of the king". */
export function partial(forms: Forms, text: string): number {
  const content = (s: string) => s.split(" ").filter((w) => !SMALL.has(w));
  const typed = content(normalize(text));
  if (!typed.length || (typed.length === 1 && typed[0].length < 5)) return Infinity;
  let best = Infinity;
  for (const form of forms.full) {
    const words = content(form);
    let at = 0;
    let total = 0;
    for (const t of typed) {
      let d = Infinity;
      while (at < words.length && (d = wordTypos(t, words[at])) === Infinity) {
        if (typed.length === 1) break; // a single word has to be the first one
        at++;
      }
      if (d === Infinity) {
        total = Infinity;
        break;
      }
      total += d;
      at++;
    }
    best = Math.min(best, total);
  }
  return best;
}
