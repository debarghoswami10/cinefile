import { useEffect, useRef, useState } from "react";
import { check, SECONDS, wasCorrected, type Answer, type Guess, type Question } from "./engine/game";
import type { Library } from "./engine/library";
import { POINTS } from "./engine/rarity";
import { Folders } from "./Folders";
import { MODES } from "./modes";

function complain(guess: Guess & { ok: false }, question: Question): string {
  switch (guess.reason) {
    case "empty":
      return "Type an answer first.";
    case "ambiguous":
      return `That fits ${guess.options} answers. Give the full ${question.kind === "film" ? "title" : "name"}.`;
    case "wrong":
      return question.mode === "cast"
        ? `${guess.name} isn't in the cast list we have. Try again.`
        : `${guess.name} isn't one of theirs. Try again.`;
    case "unknown":
      return question.kind === "film"
        ? `No match for "${guess.name}". It may be too obscure for our library, or spelled very differently.`
        : `No match for "${guess.name}". Check the spelling.`;
  }
}

interface Props {
  lib: Library;
  question: Question;
  /** When time runs out, in milliseconds since 1970. */
  deadline: number;
  last: boolean;
  onScore: (answer: Answer | null) => void;
  onNext: () => void;
}

export function Round({ lib, question, deadline, last, onScore, onNext }: Props) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [left, setLeft] = useState(() => Math.min(SECONDS, Math.max(0, (deadline - Date.now()) / 1000)));
  // undefined while playing, null when the player ran out of time or passed
  const [answer, setAnswer] = useState<Answer | null | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const typed = useRef("");
  const done = answer !== undefined;
  const mode = MODES[question.mode];

  const finish = (result: Answer | null) => {
    setAnswer(result);
    setMessage("");
    onScore(result);
  };

  useEffect(() => {
    if (done) {
      next.current?.focus();
      return;
    }
    input.current?.focus();
    const timer = setInterval(() => {
      const remaining = Math.min(SECONDS, (deadline - Date.now()) / 1000);
      if (remaining > 0) return setLeft(remaining);
      clearInterval(timer);
      setLeft(0);
      // Whatever is in the box when time runs out still counts.
      const guess = check(lib, question, typed.current);
      finish(guess.ok ? guess.answer : null);
    }, 100);
    return () => clearInterval(timer);
  }, [done]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const guess = check(lib, question, text);
    if (guess.ok) return finish(guess.answer);
    setMessage(complain(guess, question));
    input.current?.select();
  };

  return (
    <Folders filed={answer?.tier}>
      <p className="prompt">{mode.prompt}</p>
      <h1 className={question.subject.length > 26 ? "subject long" : "subject"}>
        {question.subject}
        {question.year && <small>{question.year}</small>}
      </h1>

      {!done ? (
        <form onSubmit={submit}>
          <div className={left <= 10 ? "clock low" : "clock"} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
            <i style={{ width: `${(left / SECONDS) * 100}%` }} />
            <b>{Math.ceil(left)}</b>
          </div>
          <div className="entry">
            <input
              id="answer"
              ref={input}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                typed.current = e.target.value;
              }}
              placeholder={mode.placeholder}
              aria-label={mode.placeholder}
              aria-describedby="message"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            <button className="main">File it</button>
          </div>
          <p id="message" className="message" aria-live="polite">
            {message}
          </p>
          <button type="button" className="quiet" onClick={() => finish(null)}>
            Pass
          </button>
        </form>
      ) : (
        <Reveal question={question} answer={answer} typed={text} timedOut={left === 0}>
          <button ref={next} className="main" onClick={onNext}>
            {last ? "See your score" : "Next question"}
          </button>
        </Reveal>
      )}
    </Folders>
  );
}

function Reveal({ question, answer, typed, timedOut, children }: {
  question: Question;
  answer: Answer | null;
  typed: string;
  timedOut: boolean;
  children: React.ReactNode;
}) {
  const { answers } = question;
  const rarest = answers.slice(-3).reverse();
  const place = answer ? answers.length - answers.indexOf(answer) : 0;
  return (
    <div className="reveal">
      <div aria-live="polite">
        {answer ? (
          <>
            <p className={`stamp ${answer.tier}`}>
              {answer.tier} <b>+{POINTS[answer.tier]}</b>
            </p>
            {wasCorrected(typed, answer) && (
              <p className="corrected">
                <s>{typed.trim()}</s> corrected to <b>{answer.label}</b>
              </p>
            )}
            <p>
              <strong>{answer.label}</strong> is number {place} of {answers.length} answers,
              counting from the rarest. {answer.detail}.
            </p>
          </>
        ) : (
          <>
            <p className="stamp none">
              {timedOut ? "Time's up" : "Passed"} <b>+0</b>
            </p>
            <p>There were {answers.length} answers in the library.</p>
          </>
        )}
      </div>
      <div className="strip" aria-hidden="true">
        {answers.map((a, i) => (
          <i key={i} className={a === answer ? `${a.tier} you` : a.tier} />
        ))}
      </div>
      <p className="ends" aria-hidden="true">
        <span>Everyone says it</span>
        <span>Nobody says it</span>
      </p>
      <h2>Rarest answers</h2>
      <ol>
        {rarest.map((a, i) => (
          <li key={i}>
            <strong>{a.label}</strong>
            <span>{a.detail}</span>
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
