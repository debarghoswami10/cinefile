import type { Mode } from "./engine/game";
import type { Tier } from "./engine/rarity";

/** What is kept of an answer: enough to show the results again. Null is a miss. */
export type Filed = { label: string; tier: Tier } | null;

export interface DailyGame {
  day: number;
  answers: Filed[];
  /** When the open question runs out, so reloading the page can't reset its clock. */
  deadline?: number;
}

/** Points for each finished daily game: mode, then day. */
export type History = Partial<Record<Mode, Record<number, number>>>;

// Browser storage can be blocked. The game then remembers only until the page closes.
const memory = new Map<string, unknown>();

function read<T>(key: string, otherwise: T): T {
  try {
    const saved = localStorage.getItem(`cinefile.${key}`);
    if (saved !== null) return JSON.parse(saved) as T;
  } catch {
    /* blocked or damaged */
  }
  return memory.has(key) ? (memory.get(key) as T) : otherwise;
}

function write(key: string, value: unknown) {
  memory.set(key, value);
  try {
    localStorage.setItem(`cinefile.${key}`, JSON.stringify(value));
  } catch {
    /* kept in memory only */
  }
}

/** The saved game for this day, or a fresh one. */
export function loadDaily(mode: Mode, day: number): DailyGame {
  const saved = read<DailyGame | null>(`daily.${mode}`, null);
  return saved?.day === day && Array.isArray(saved.answers) ? saved : { day, answers: [] };
}

export const saveDaily = (mode: Mode, game: DailyGame) => write(`daily.${mode}`, game);

export const loadHistory = () => read<History>("history", {});

export function saveResult(mode: Mode, day: number, points: number) {
  const history = loadHistory();
  write("history", { ...history, [mode]: { ...history[mode], [day]: points } });
}

/** Days in a row with at least one finished daily mode. Today only counts once played, but doesn't break it. */
export function streak(history: History, today: number): number {
  const played = new Set(Object.values(history).flatMap((days) => Object.keys(days ?? {}).map(Number)));
  let day = played.has(today) ? today : today - 1;
  let count = 0;
  while (played.has(day)) {
    count++;
    day--;
  }
  return count;
}

export const best = (mode: Mode) => read<number>(`best.${mode}`, 0);

/** Saves a practice score if it's a record, and says whether it was. */
export function record(mode: Mode, points: number): boolean {
  if (points <= best(mode)) return false;
  write(`best.${mode}`, points);
  return true;
}
