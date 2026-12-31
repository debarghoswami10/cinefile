import type { Library, Person } from "./library";
import { makeRater, type Tier } from "./rarity";
import { exact, formsOf, partial, surname, typos, type Forms, type Kind } from "./match";
import { normalize } from "./text";

export type Mode = "cast" | "actor" | "director";

export const MODE_IDS: Mode[] = ["cast", "actor", "director"];

export const ROUNDS = 5;
export const SECONDS = 30;

export interface Answer {
  label: string;
  detail: string;
  /** Rating count, or fame for people. Lower is rarer. */
  known: number;
  tier: Tier;
  forms: Forms;
}

export interface Question {
  mode: Mode;
  id: number;
  subject: string;
  year?: number;
  kind: Kind;
  /** Best known first, rarest last. */
  answers: Answer[];
}

export type Guess =
  | { ok: true; answer: Answer }
  | { ok: false; reason: "empty" | "wrong" | "unknown"; name: string }
  | { ok: false; reason: "ambiguous"; options: number };

/** Only the top-billed cast sets the scale, so a long list of extras can't make every speaking part a Snoozer. */
const BILLED = 40;

const FAR_BETTER_KNOWN = 10;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function ask(lib: Library, mode: Mode, id: number): Question {
  if (mode === "cast") {
    const film = lib.films[id];
    const cast = film.cast.map((p) => lib.people[p]);
    const rate = makeRater(cast.slice(0, BILLED).map((p) => p.fame));
    return {
      mode, id, subject: film.title, year: film.year, kind: "person",
      answers: cast
        .map((p) => ({
          label: p.name,
          detail: p.knownFor && p.knownFor !== film ? `Best known here for ${p.knownFor.title}` : p.acted.length === 1 ? "Their only film here" : "Their best known film here",
          known: p.fame,
          tier: rate(p.fame),
          forms: formsOf("person", [p.name]),
        }))
        .sort((a, b) => b.known - a.known),
    };
  }
  const person = lib.people[id];
  const films = (mode === "actor" ? person.acted : person.directed).map((f) => lib.films[f]);
  const rate = makeRater(films.map((f) => f.ratings));
  return {
    mode, id, subject: person.name, kind: "film",
    answers: films
      .map((f) => ({
        label: f.title,
        detail: `${f.year}, ${compact.format(f.ratings)} ratings`,
        known: f.ratings,
        tier: rate(f.ratings),
        forms: formsOf("film", [f.title, ...f.aliases]),
      }))
      .sort((a, b) => b.known - a.known),
  };
}

/** Subjects famous enough to be fair, with enough answers to fill four divisions. */
export function pool(lib: Library, mode: Mode): number[] {
  const top = <T extends { id: number }>(items: T[], score: (t: T) => number, size: number) =>
    items.sort((a, b) => score(b) - score(a)).slice(0, size).map((t) => t.id);

  if (mode === "cast") {
    return top(lib.films.filter((f) => f.cast.length >= 9), (f) => f.ratings, 1000);
  }
  if (mode === "actor") {
    return top(lib.people.filter((p) => p.acted.length >= 10), (p) => p.fame, 700);
  }
  const total = (p: Person) => p.directed.reduce((sum, f) => sum + lib.films[f].ratings, 0);
  return top(lib.people.filter((p) => p.directed.length >= 6), total, 300);
}

/** Random questions for practice, leaving out the ones in today's daily set. */
export function deal(lib: Library, mode: Mode, skip: number[] = [], random: () => number = Math.random): Question[] {
  const ids = pool(lib, mode).filter((id) => !skip.includes(id));
  for (let i = 0; i < Math.min(ROUNDS, ids.length); i++) {
    const j = i + Math.floor(random() * (ids.length - i));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, ROUNDS).map((id) => ask(lib, mode, id));
}

/**
 * Works out which answer the player meant, from strictest to loosest:
 *
 *   1. the same words, however they are punctuated, spaced or numbered
 *   2. a different real film or person: wrong, unless it is a film far less known
 *      than an answer that the next steps would accept
 *   3. a few typos away from one answer
 *   4. part of one answer: a surname, or some of the title
 *
 * The first step that finds something decides. If several answers are equally
 * close, the player has to say which.
 */
export function check(lib: Library, question: Question, text: string): Guess {
  if (!normalize(text)) return { ok: false, reason: "empty", name: "" };
  const { answers, kind } = question;

  const hits = answers.filter((a) => exact(a.forms, text));
  // Two films with one title: give the player the rarer one.
  if (hits.length) return { ok: true, answer: hits[hits.length - 1] };

  const real = lib.find(kind, text);
  // "Inglorious Bastards" is an obscure 1978 film, but the player means the famous one.
  // Names get no such benefit: Don Johnson is not Dwayne Johnson.
  const candidates = !real
    ? answers
    : kind === "film"
      ? answers.filter((a) => a.known >= real.known * FAR_BETTER_KNOWN)
      : [];

  const near = real ? undefined : lib.nearest(kind, text);
  for (const measure of [typos, kind === "person" ? surname : partial]) {
    let best = Infinity;
    let close: Answer[] = [];
    for (const a of candidates) {
      const d = measure(a.forms, text);
      if (d === Infinity || d > best) continue;
      if (d < best) close = [];
      best = d;
      close.push(a);
    }
    // Closer to another famous film or person than to any answer: that's what they meant.
    // On a tie, a near miss goes to the player, but part of a title doesn't.
    if (near && close.length && !close.some((a) => a.label === near.name)) {
      if (measure === typos ? near.typos < best : near.typos <= best) break;
    }
    if (close.length === 1) return { ok: true, answer: close[0] };
    if (close.length > 1) return { ok: false, reason: "ambiguous", options: close.length };
  }

  if (real) return { ok: false, reason: "wrong", name: real.name };
  return near ? { ok: false, reason: "wrong", name: near.name } : { ok: false, reason: "unknown", name: text.trim() };
}

/** True when the player typed something other than the answer's own spelling. */
export const wasCorrected = (typed: string, answer: Answer) =>
  typed.trim().toLowerCase() !== answer.label.toLowerCase();
