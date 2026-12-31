import type { Mode } from "./engine/game";
import type { Tier } from "./engine/rarity";
import { MODES } from "./modes";

declare const __SITE__: string;

export interface Score {
  mode: Mode;
  /** Missing for practice games. */
  day?: number;
  points: number;
  max: number;
  verdict: Tier;
  /** Division of each answer in order, or null for a miss. */
  tiers: (Tier | null)[];
}

/** True inside a Claude artifact, whose address is private. */
const inPreview = "claude" in window || /(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname);

/** The public address, set at build time or taken from the address bar. Empty when there isn't one yet. */
const site = __SITE__ || (location.protocol === "https:" && !inPreview ? location.origin + location.pathname : "");

/** Never names an answer or a question, so it's safe to send to someone who hasn't played. */
export function shareText(s: Score): string {
  const title = `Cinefile ${s.day ? `#${s.day}` : "practice"}, ${MODES[s.mode].name}: ${s.points}/${s.max}, ${s.verdict}`;
  return [title, s.tiers.map((t) => t ?? "Missed").join(", "), site].filter(Boolean).join("\n");
}
