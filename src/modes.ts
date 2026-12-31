import type { Mode } from "./engine/game";

export const MODES: Record<Mode, { name: string; rule: string; prompt: string; placeholder: string }> = {
  cast: {
    name: "Cast Blast",
    rule: "You get a movie. Name its rarest cast member.",
    prompt: "Name the rarest cast member",
    placeholder: "Actor's name",
  },
  actor: {
    name: "Action!",
    rule: "You get an actor. Name their rarest movie.",
    prompt: "Name their rarest movie",
    placeholder: "Movie title",
  },
  director: {
    name: "Final Cut",
    rule: "You get a director. Name their rarest movie.",
    prompt: "Name the rarest movie they directed",
    placeholder: "Movie title",
  },
};
