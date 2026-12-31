import { POINTS, TIERS, type Tier } from "./engine/rarity";

/** The filing drawer: rarest folder at the back. The folder an answer lands in slides up. */
export function Folders({ filed, children }: { filed?: Tier; children: React.ReactNode }) {
  return (
    <div className="drawer">
      {[...TIERS].reverse().map((tier) => (
        <div key={tier} className={`folder ${tier}${filed === tier ? " filed" : ""}`}>
          <span className="tab">
            {tier} <b>{POINTS[tier]}</b>
          </span>
        </div>
      ))}
      <div className="sheet">{children}</div>
    </div>
  );
}
