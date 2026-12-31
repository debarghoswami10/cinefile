export const TIERS = ["Snoozer", "Casual", "Wannabe", "Cinefile"] as const;
export type Tier = (typeof TIERS)[number];

export const POINTS: Record<Tier, number> = { Snoozer: 10, Casual: 30, Wannabe: 60, Cinefile: 100 };

/**
 * Share of a question's answers that are at least this obscure.
 * The rarest 15% are Cinefile, the next 25% Wannabe, the next 30% Casual.
 */
const REACH: [Tier, number][] = [["Cinefile", 0.15], ["Wannabe", 0.4], ["Casual", 0.7]];

/**
 * Divisions are relative to the question. A fixed cut-off would leave some
 * questions with no Cinefile answer: every Christopher Nolan film is famous,
 * but one of them is still his least rated.
 */
export function makeRater(known: number[]): (value: number) => Tier {
  const sorted = [...known].sort((a, b) => a - b);
  const cuts = REACH.map(([tier, share], i) => {
    const count = Math.max(i + 1, Math.round(share * sorted.length));
    return [tier, sorted[Math.min(count, sorted.length) - 1]] as const;
  });
  return (value) => cuts.find(([, cut]) => value <= cut)?.[0] ?? "Snoozer";
}

/** Overall verdict for a finished game. */
export function verdict(points: number, rounds: number): Tier {
  const average = points / rounds;
  return average >= 75 ? "Cinefile" : average >= 45 ? "Wannabe" : average >= 20 ? "Casual" : "Snoozer";
}
