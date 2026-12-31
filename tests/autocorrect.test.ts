import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ask, check, pool, type Mode, type Question } from "../src/engine/game";
import { Library } from "../src/engine/library";

/**
 * Misspells real answers in the ways people do, and counts how often the game
 * still finds the right one. Then types famous wrong answers and counts how
 * often one slips through. Seeded, so every run measures the same thing.
 */
const lib = new Library(JSON.parse(readFileSync("public/data/library.json", "utf8")));

let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (n: number) => Math.floor(random() * n);
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const NUMBER: Record<string, string> = {
  two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", eleven: "11", twelve: "12", thirteen: "13",
  "2": "two", "3": "three", "4": "four", "5": "five", "8": "eight", II: "2", III: "3", IV: "4",
};

function typo(text: string): string {
  const spots = [...text].flatMap((c, i) => (/\p{L}/u.test(c) && i > 0 ? [i] : []));
  if (!spots.length) return text;
  const i = spots[pick(spots.length)];
  const kind = pick(4);
  if (kind === 0) return text.slice(0, i) + text.slice(i + 1);
  if (kind === 1) return text.slice(0, i) + LETTERS[pick(26)] + text.slice(i + 1);
  if (kind === 2) return text.slice(0, i) + text[i] + text.slice(i);
  return i + 1 < text.length ? text.slice(0, i) + text[i + 1] + text[i] + text.slice(i + 2) : text.slice(0, i);
}

const MISTAKES: Record<string, (text: string) => string> = {
  "no punctuation": (t) => t.replace(/[^\p{L}\p{N} ]/gu, "").toLowerCase(),
  "no accents": (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  "no spaces": (t) => t.replace(/ /g, ""),
  "no leading article": (t) => t.replace(/^(The|A|An) (?=.)/, ""),
  "numbers swapped": (t) => t.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}]+/gu, (w) => NUMBER[w] ?? NUMBER[w.toLowerCase()] ?? w),
  "one typo": typo,
  "two typos": (t) => (t.length >= 10 ? typo(typo(t)) : typo(t)),
};

const questions: Question[] = (["cast", "actor", "director"] as Mode[]).flatMap((m) =>
  pool(lib, m).filter((_, i) => i % 5 === 0).map((id) => ask(lib, m, id)),
);

describe("finds the answer the player meant", () => {
  it.each(Object.keys(MISTAKES))("%s", (name) => {
    let right = 0, other = 0, rejected = 0;
    for (const q of questions) {
      for (const a of q.answers) {
        const typed = MISTAKES[name](a.label);
        if (typed === a.label && name !== "no spaces") continue;
        const g = check(lib, q, typed);
        if (!g.ok) rejected++;
        else if (g.answer.label === a.label) right++;
        else other++;
      }
    }
    const total = right + other + rejected;
    console.log(`${name}: ${total} tries, ${((100 * right) / total).toFixed(2)}% right, ${other} matched another answer, ${rejected} rejected`);
    expect(right / total).toBeGreaterThan(name === "two typos" ? 0.93 : 0.97);
    expect(other / total).toBeLessThan(0.005);
  }, 120_000);
});

describe("doesn't accept famous wrong answers", () => {
  const famous = {
    film: lib.films.slice(0, 2000).map((f) => f.title),
    person: [...lib.people].sort((a, b) => b.fame - a.fame).slice(0, 2000).map((p) => p.name),
  };
  it.each([["spelled right", (t: string) => t], ["with one typo", typo]] as const)("%s", (name, change) => {
    let total = 0;
    const slipped: string[] = [];
    for (const q of questions) {
      const valid = new Set(q.answers.map((a) => a.label));
      for (let i = 0; i < 60; i++) {
        const wrong = famous[q.kind][pick(2000)];
        if (valid.has(wrong)) continue;
        total++;
        const g = check(lib, q, change(wrong));
        if (g.ok) slipped.push(`${change === typo ? "~" : ""}${wrong} -> ${g.answer.label} (${q.subject})`);
      }
    }
    console.log(`wrong answers ${name}: ${total} tries, ${slipped.length} accepted`, slipped.slice(0, 12));
    expect(slipped.length / total).toBeLessThan(0.002);
  }, 120_000);
});
