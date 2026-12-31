import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { daily, dayNumber, subjectsFor, untilTomorrow, type Schedule } from "../src/engine/daily";
import { deal, MODE_IDS, ROUNDS } from "../src/engine/game";
import { Library } from "../src/engine/library";
import { streak } from "../src/storage";

const lib = new Library(JSON.parse(readFileSync("public/data/library.json", "utf8")));
const schedule: Schedule = JSON.parse(readFileSync("public/data/schedule.json", "utf8"));

describe("the day", () => {
  it("changes at the player's midnight", () => {
    expect(dayNumber(new Date(2026, 11, 31, 0, 0))).toBe(1);
    expect(dayNumber(new Date(2026, 11, 31, 23, 59, 59))).toBe(1);
    expect(dayNumber(new Date(2027, 0, 1, 0, 0))).toBe(2);
    expect(dayNumber(new Date(2027, 11, 31, 12))).toBe(366);
  });
  it("never goes below 1, even with a wrong clock", () => expect(dayNumber(new Date(2020, 0, 1))).toBe(1));
  it("goes up by one every day for two years, clock changes included", () => {
    for (let i = 0; i < 730; i++) expect(dayNumber(new Date(2026, 11, 31 + i, 3))).toBe(i + 1);
  });
  it("counts down to midnight", () => expect(untilTomorrow(new Date(2027, 5, 1, 22, 30))).toBe(90 * 60_000));
});

describe.each(MODE_IDS)("daily %s", (mode) => {
  const cycle = schedule[mode][0].length;
  it("has a playable question for every slot in the schedule", () => {
    for (let day = 1; day <= cycle; day++) {
      for (const q of daily(lib, schedule, mode, day)) {
        expect(new Set(q.answers.map((a) => a.tier)).size, q.subject).toBe(4);
      }
    }
  }, 120_000);
  it("doesn't repeat a question within a cycle", () => {
    const all = Array.from({ length: cycle }, (_, i) => subjectsFor(schedule, mode, i + 1)).flat();
    expect(new Set(all).size).toBe(cycle * ROUNDS);
  });
  it("makes new combinations in the next cycle", () => {
    expect(subjectsFor(schedule, mode, cycle + 1)).not.toEqual(subjectsFor(schedule, mode, 1));
  });
  it("keeps today's questions out of practice", () => {
    const today = daily(lib, schedule, mode, 1).map((q) => q.id);
    for (let i = 0; i < 100; i++) expect(deal(lib, mode, today).some((q) => today.includes(q.id))).toBe(false);
  });
});

describe("streak", () => {
  it("counts days with any mode finished", () => expect(streak({ cast: { 3: 10, 5: 0 }, actor: { 4: 60 } }, 5)).toBe(3));
  it("survives until today is over", () => expect(streak({ cast: { 3: 10, 4: 10 } }, 5)).toBe(2));
  it("ends after a missed day", () => expect(streak({ cast: { 2: 10, 3: 10 } }, 5)).toBe(0));
  it("starts at zero", () => expect(streak({}, 5)).toBe(0));
});
