import { ask, ROUNDS, type Mode, type Question } from "./game";
import type { Library } from "./library";

/** The first daily set. Changing this renumbers every day. */
const FIRST_DAY = Date.UTC(2026, 11, 31);
const DAY = 86_400_000;

/**
 * For each mode, five lists from best known to least known subjects, already
 * shuffled. Each day takes one from each, so every set runs from easy to hard.
 * The lists are saved in a file, so everyone gets the same questions and
 * updating the film library doesn't change them.
 */
export type Schedule = Record<Mode, string[][]>;

/** Counts days on the player's own calendar, so a new set arrives at their midnight. */
export function dayNumber(now: Date): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.round((today - FIRST_DAY) / DAY) + 1);
}

export function untilTomorrow(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** "Heat (1995)" for a film, or a person's name. */
export function subjectOf(lib: Library, mode: Mode, id: number): string {
  return mode === "cast" ? `${lib.films[id].title} (${lib.films[id].year})` : lib.people[id].name;
}

/** The subjects for a day. Once the lists run out they start again in new combinations. */
export function subjectsFor(schedule: Schedule, mode: Mode, day: number): string[] {
  return schedule[mode].map((list, band) => {
    const round = Math.floor((day - 1) / list.length);
    return list[(day - 1 + round * band) % list.length];
  });
}

export function daily(lib: Library, schedule: Schedule, mode: Mode, day: number): Question[] {
  const wanted = subjectsFor(schedule, mode, day);
  const found = new Map<string, number>();
  const look = (id: number) => {
    const name = subjectOf(lib, mode, id);
    // The better known one wins if two share a name.
    const known = (i: number) => (mode === "cast" ? lib.films[i].ratings : lib.people[i].fame);
    if (wanted.includes(name) && (!found.has(name) || known(id) > known(found.get(name)!))) found.set(name, id);
  };
  if (mode === "cast") lib.films.forEach((f) => look(f.id));
  else lib.people.forEach((p) => (mode === "actor" ? p.acted : p.directed).length && look(p.id));
  const questions = wanted.flatMap((name) => (found.has(name) ? [ask(lib, mode, found.get(name)!)] : []));
  if (questions.length !== ROUNDS) throw new Error(`Daily set ${day} for ${mode} has a subject missing from the library`);
  return questions;
}
