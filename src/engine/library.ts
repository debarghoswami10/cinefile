import type { Kind } from "./match";
import { digits, distance, normalize, simplify, squash, typosAllowed } from "./text";

/** [title, year, ratings, cast ids in billing order, director ids, other titles?] */
export type FilmRow = [string, number, number, number[], number[], string[]?];

export interface LibraryFile {
  meta: { source: string; films: number; newestYear: number };
  people: string[];
  films: FilmRow[];
}

export interface Film {
  id: number;
  title: string;
  aliases: string[];
  year: number;
  ratings: number;
  cast: number[];
  directors: number[];
}

export interface Person {
  id: number;
  name: string;
  /**
   * How well known someone is as an actor. IMDb only counts ratings on films, so
   * each film passes its ratings to its cast, divided by billing position: the
   * lead gets all of them, second billing gets half, tenth gets a tenth.
   */
  fame: number;
  acted: number[];
  directed: number[];
  /** The film that adds most to their fame. */
  knownFor?: Film;
}

export interface Known {
  name: string;
  /** Rating count, or fame for people. */
  known: number;
}

const FAMOUS = 10_000;

export class Library {
  readonly films: Film[];
  readonly people: Person[];
  readonly meta: LibraryFile["meta"];
  private byKey: Record<Kind, Map<string, Known>> = { film: new Map(), person: new Map() };
  /** Squashed spellings of the best known films and people, most famous first. */
  private famous: Partial<Record<Kind, [string, string][]>> = {};

  constructor(file: LibraryFile) {
    this.meta = file.meta;
    this.films = file.films.map(([title, year, ratings, cast, directors, aliases = []], id) => ({
      id, title, year, ratings, cast, directors, aliases,
    }));
    this.people = file.people.map((name, id) => ({ id, name, fame: 0, acted: [], directed: [] }));

    const best = new Float64Array(this.people.length);
    for (const film of this.films) {
      film.cast.forEach((id, billing) => {
        const share = film.ratings / (billing + 1);
        const person = this.people[id];
        person.fame += share;
        person.acted.push(film.id);
        if (!person.knownFor || share > best[id]) {
          best[id] = share;
          person.knownFor = film;
        }
      });
      film.directors.forEach((id) => this.people[id].directed.push(film.id));
    }
  }

  /** Builds the spelling lookups. Slow on phones, so the app calls it once the first screen is up. */
  prepare() {
    if (this.byKey.film.size) return;
    // Films come sorted by rating count, so a shared title means the better known film.
    for (const f of this.films) {
      for (const t of [f.title, ...f.aliases]) this.remember("film", t, { name: f.title, known: f.ratings });
    }
    for (const p of [...this.people].sort((a, b) => b.fame - a.fame)) {
      this.remember("person", p.name, { name: p.name, known: p.fame });
    }
  }

  private remember(kind: Kind, spelling: string, entry: Known) {
    const key = squash(normalize(spelling));
    if (!this.byKey[kind].has(key)) this.byKey[kind].set(key, entry);
  }

  /** Any film or person we hold, if the text names one exactly. */
  find(kind: Kind, text: string): Known | undefined {
    this.prepare();
    return this.byKey[kind].get(squash(normalize(text)));
  }

  /** The best known film or person within a typo or two, and how many typos. */
  nearest(kind: Kind, text: string): { name: string; typos: number } | undefined {
    const typed = squash(kind === "film" ? normalize(text) : simplify(text));
    const known = (this.famous[kind] ??= (
      kind === "film"
        ? this.films.slice(0, FAMOUS).map((f) => f.title)
        : [...this.people].sort((a, b) => b.fame - a.fame).slice(0, FAMOUS).map((p) => p.name)
    ).map((name) => [squash(kind === "film" ? normalize(name) : simplify(name)), name]));
    // Two different people can be two letters apart, so be stricter with names.
    let limit = Math.min(kind === "film" ? 2 : 1, typosAllowed(typed.length));
    let found: string | undefined;
    for (const [key, name] of known) {
      if (digits(key) !== digits(typed)) continue;
      const d = distance(typed, key, limit);
      if (d <= limit && (found === undefined || d < limit)) {
        found = name;
        limit = d;
      }
    }
    return found === undefined ? undefined : { name: found, typos: limit };
  }
}
