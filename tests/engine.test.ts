import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ask, check, deal, pool, ROUNDS, type Mode } from "../src/engine/game";
import { Library } from "../src/engine/library";
import { makeRater, TIERS, verdict } from "../src/engine/rarity";
import { distance, normalize } from "../src/engine/text";

const lib = new Library(JSON.parse(readFileSync("public/data/library.json", "utf8")));
const film = (title: string) => lib.films.find((f) => f.title === title)!.id;
const person = (name: string) =>
  lib.people.filter((p) => p.name === name).sort((a, b) => b.fame - a.fame)[0].id;
const MODES: Mode[] = ["cast", "actor", "director"];

describe("text", () => {
  it("ignores case, accents, articles, punctuation and roman numerals", () => {
    expect(normalize("The Godfather: Part II")).toBe(normalize("godfather part 2"));
    expect(normalize("Amélie")).toBe("amelie");
    expect(normalize("Fast & Furious")).toBe("fast and furious");
    expect(normalize("Ocean’s Eleven")).toBe(normalize("Oceans Eleven"));
    expect(normalize("The")).toBe("the");
    expect(normalize("Ocean's Eight")).toBe(normalize("oceans 8"));
    expect(normalize("V for Vendetta")).toBe("v for vendetta");
  });
  it("counts a swap as one mistake", () => {
    expect(distance("incpetion", "inception", 2)).toBe(1);
    expect(distance("abc", "xyz", 1)).toBe(Infinity);
  });
});

describe("rarity", () => {
  it("gives fewer ratings a higher division", () => {
    const rate = makeRater([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect([1, 3, 6, 10].map(rate)).toEqual(["Cinefile", "Wannabe", "Casual", "Snoozer"]);
  });
  it("turns points into a verdict", () => {
    expect(verdict(500, 5)).toBe("Cinefile");
    expect(verdict(0, 5)).toBe("Snoozer");
  });
});

describe.each(MODES)("%s mode", (mode) => {
  it("has a big enough pool", () => expect(pool(lib, mode).length).toBeGreaterThanOrEqual(120));
  it("offers all four divisions on every question, rarest last", () => {
    for (const id of pool(lib, mode)) {
      const q = ask(lib, mode, id);
      expect(new Set(q.answers.map((a) => a.tier)).size, q.subject).toBe(4);
      const order = q.answers.map((a) => TIERS.indexOf(a.tier));
      expect(order, q.subject).toEqual([...order].sort((a, b) => a - b));
    }
  });
  it("accepts every one of its own answers", () => {
    for (const id of pool(lib, mode)) {
      const q = ask(lib, mode, id);
      for (const a of q.answers) expect(check(lib, q, a.label).ok, `${q.subject}: ${a.label}`).toBe(true);
    }
  });
  it("deals different questions", () => {
    expect(new Set(deal(lib, mode).map((q) => q.id)).size).toBe(ROUNDS);
  });
});

describe("checking guesses", () => {
  const nolan = ask(lib, "director", person("Christopher Nolan"));
  const inception = ask(lib, "cast", film("Inception"));
  const tarantino = ask(lib, "director", person("Quentin Tarantino"));
  const label = (q: typeof nolan, text: string) => {
    const g = check(lib, q, text);
    return g.ok ? g.answer.label : g.reason;
  };

  it("ranks Nolan's least rated film as Cinefile and his biggest as Snoozer", () => {
    const g = check(lib, nolan, "following");
    expect(g.ok && g.answer.tier).toBe("Cinefile");
    const h = check(lib, nolan, "The Dark Knight");
    expect(h.ok && h.answer.tier).toBe("Snoozer");
  });
  it("accepts surnames and small typos", () => {
    expect(label(inception, "dicaprio")).toBe("Leonardo DiCaprio");
    expect(label(inception, "Leonardo Dicapiro")).toBe("Leonardo DiCaprio");
    expect(label(nolan, "intersteller")).toBe("Interstellar");
  });
  it.each(["Ocean's 8", "Oceans 8", "ocean's 8", "oceans 8", "OCEANS EIGHT", "oceans8", "ocean eight", "Ocean’s 8"])(
    "corrects %s to Ocean's Eight",
    (typed) => expect(label(ask(lib, "actor", person("Sandra Bullock")), typed)).toBe("Ocean's Eight"),
  );
  it("accepts well-known short titles", () => {
    const ford = ask(lib, "actor", person("Harrison Ford"));
    expect(label(ford, "star wars")).toBe("Star Wars: Episode IV - A New Hope");
    expect(label(ford, "empire strikes back")).toBe("Star Wars: Episode V - The Empire Strikes Back");
    expect(label(ford, "indiana jones")).toBe("ambiguous");
  });
  it("prefers a famous answer to an obscure film with nearly the same title", () => {
    expect(label(tarantino, "inglorious bastards")).toBe("Inglourious Basterds");
    expect(label(nolan, "batman")).toBe("wrong");
  });
  it("is up to date", () => {
    expect(label(nolan, "oppenheimer")).toBe("Oppenheimer");
    expect(label(ask(lib, "cast", film("Oppenheimer")), "florence pugh")).toBe("Florence Pugh");
    expect(label(ask(lib, "cast", film("Sinners")), "delroy lindo")).toBe("Delroy Lindo");
    expect(lib.meta.newestYear).toBeGreaterThanOrEqual(2025);
  });
  it("does not confuse sequels", () => {
    expect(label(tarantino, "kill bill vol 1")).toBe("Kill Bill: Vol. 1");
    expect(label(tarantino, "kill bill")).toBe("ambiguous");
    expect(label(tarantino, "kill bill vol 3")).toBe("unknown");
  });
  it("tells a wrong film from an unknown one", () => {
    expect(label(nolan, "titanic")).toBe("wrong");
    expect(label(nolan, "asdfghjk")).toBe("unknown");
    expect(label(nolan, "  ")).toBe("empty");
  });
  it("keeps short surnames strict", () => {
    expect(label(ask(lib, "cast", film("Fight Club")), "pitt")).toBe("Brad Pitt");
    expect(label(ask(lib, "cast", film("Fight Club")), "putt")).toBe("unknown");
  });
});

describe("speed", () => {
  it("checks a guess in under 5 ms on average", () => {
    const q = ask(lib, "cast", film("Inception"));
    const start = performance.now();
    for (let i = 0; i < 200; i++) check(lib, q, "Joseph Gordon Levit");
    expect((performance.now() - start) / 200).toBeLessThan(5);
  });
});
