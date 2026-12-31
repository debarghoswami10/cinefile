import { useEffect, useState } from "react";
import { daily, dayNumber, untilTomorrow, type Schedule } from "./engine/daily";
import { deal, MODE_IDS, ROUNDS, SECONDS, type Mode, type Question } from "./engine/game";
import { Library } from "./engine/library";
import { POINTS, verdict } from "./engine/rarity";
import { Folders } from "./Folders";
import { MODES } from "./modes";
import { Round } from "./Round";
import { shareText } from "./share";
import { best, loadDaily, loadHistory, record, saveDaily, saveResult, streak, type Filed } from "./storage";

interface Game {
  mode: Mode;
  /** Missing for practice. */
  day?: number;
  questions: Question[];
  answers: Filed[];
  /** The question on screen. Past the last one, the results are. */
  round: number;
  deadline: number;
  isBest: boolean;
}

interface Data {
  lib: Library;
  schedule: Schedule;
}

const score = (answers: Filed[]) => answers.reduce((sum, a) => sum + (a ? POINTS[a.tier] : 0), 0);
const clock = () => Date.now() + SECONDS * 1000;
const points = (n: number) => `${n} points`;

function wait(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ");
}

/** Re-renders every half minute and when the player comes back, so the countdown and the day stay right. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

async function fetchJson(path: string) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

export function App() {
  const [data, setData] = useState<Data>();
  const [failed, setFailed] = useState(false);
  const [game, setGame] = useState<Game>();
  const now = useNow();

  const load = () => {
    setFailed(false);
    Promise.all([fetchJson("./data/library.json"), fetchJson("./data/schedule.json")])
      .then(([file, schedule]) => {
        const lib = new Library(file);
        setData({ lib, schedule });
        setTimeout(() => lib.prepare(), 200);
      })
      .catch(() => setFailed(true));
  };
  useEffect(load, []);

  const playDaily = (mode: Mode) => {
    if (!data) return;
    const day = dayNumber(new Date());
    const saved = loadDaily(mode, day);
    const questions = daily(data.lib, data.schedule, mode, day);
    const round = saved.answers.length;
    const deadline = saved.deadline ?? clock();
    if (round < questions.length) saveDaily(mode, { ...saved, deadline });
    setGame({ mode, day, questions, answers: saved.answers, round, deadline, isBest: false });
  };

  const practise = (mode: Mode) => {
    if (!data) return;
    const today = daily(data.lib, data.schedule, mode, dayNumber(new Date())).map((q) => q.id);
    setGame({ mode, questions: deal(data.lib, mode, today), answers: [], round: 0, deadline: clock(), isBest: false });
  };

  const file = (answer: Filed) => {
    if (!game) return;
    const answers = [...game.answers, answer && { label: answer.label, tier: answer.tier }];
    const finished = answers.length === game.questions.length;
    if (game.day) {
      saveDaily(game.mode, { day: game.day, answers });
      if (finished) saveResult(game.mode, game.day, score(answers));
    }
    setGame({ ...game, answers, isBest: finished && !game.day && record(game.mode, score(answers)) });
  };

  const next = () => {
    if (!game) return;
    const round = game.round + 1;
    const deadline = clock();
    if (game.day && round < game.questions.length) {
      saveDaily(game.mode, { day: game.day, answers: game.answers, deadline });
    }
    setGame({ ...game, round, deadline });
  };

  const home = () => setGame(undefined);

  if (!game || !data) {
    return <Home data={data} now={now} failed={failed} onRetry={load} onDaily={playDaily} onPractise={practise} />;
  }
  if (game.round >= game.questions.length) {
    return <Result game={game} now={now} onPractise={() => practise(game.mode)} onHome={home} />;
  }
  return (
    <main className="play">
      <header>
        <button className="quiet light" onClick={home}>
          {game.day ? "Leave" : "Quit"}
        </button>
        <span>
          Question {game.round + 1} of {game.questions.length}
        </span>
        <span className="total">{points(score(game.answers))}</span>
      </header>
      <Round
        key={game.round}
        lib={data.lib}
        question={game.questions[game.round]}
        deadline={game.deadline}
        last={game.round + 1 === game.questions.length}
        onScore={file}
        onNext={next}
      />
    </main>
  );
}

function Home({ data, now, failed, onRetry, onDaily, onPractise }: {
  data?: Data;
  now: Date;
  failed: boolean;
  onRetry: () => void;
  onDaily: (mode: Mode) => void;
  onPractise: (mode: Mode) => void;
}) {
  const day = dayNumber(now);
  const run = streak(loadHistory(), day);
  const games = MODE_IDS.map((mode) => ({ mode, answers: loadDaily(mode, day).answers, open: !!loadDaily(mode, day).deadline }));
  const allDone = games.every((g) => g.answers.length === ROUNDS);
  return (
    <main className="home">
      <Folders>
        <h1 className="logo">Cinefile</h1>
        <p className="lede">
          Any right answer scores. The one nobody else would think of scores most. {ROUNDS} questions, {SECONDS}{" "}
          seconds each.
        </p>
        {failed && (
          <p className="message" role="alert">
            The film library didn't load. Check your connection.{" "}
            <button className="quiet" onClick={onRetry}>
              Try again
            </button>
          </p>
        )}
        <div className="today">
          <h2>
            Today's game, day {day}
          </h2>
          {run > 0 && <span className="streak">{run}-day streak</span>}
        </div>
        <div className="modes">
          {games.map(({ mode, answers, open }) => {
            const done = answers.length === ROUNDS;
            return (
              <button key={mode} className={done ? `done ${verdict(score(answers), ROUNDS)}` : ""} disabled={!data} onClick={() => onDaily(mode)}>
                <strong>{MODES[mode].name}</strong>
                <span>{MODES[mode].rule}</span>
                <em>
                  {done
                    ? `${points(score(answers))}. See result`
                    : answers.length || open
                      ? `Continue, question ${answers.length + 1}`
                      : "Play"}
                </em>
              </button>
            );
          })}
        </div>
        <p className="hint">
          Everyone gets the same questions, and one try. Once a question opens, its clock keeps running even if you
          leave. {allDone ? "All done today. New" : "New"} questions in {wait(untilTomorrow(now))}.
        </p>
        <div className="practice">
          <h2>Practice</h2>
          <p>Random questions, as many as you like.</p>
          <div className="actions">
            {MODE_IDS.map((mode) => (
              <button key={mode} className="button" disabled={!data} onClick={() => onPractise(mode)}>
                {MODES[mode].name}
                {best(mode) > 0 && <small> best {best(mode)}</small>}
              </button>
            ))}
          </div>
        </div>
      </Folders>
      <footer>
        <p className="author">Created By: Debargho Swami</p>
        {data ? <Credit lib={data.lib} /> : failed ? "" : "Loading the film library"}
      </footer>
    </main>
  );
}

function Credit({ lib }: { lib: Library }) {
  const { films, newestYear } = lib.meta;
  return (
    <>
      {films.toLocaleString("en")} films up to {newestYear}, ranked by number of IMDb user ratings. Information courtesy
      of IMDb (<a href="https://www.imdb.com">https://www.imdb.com</a>). Used with permission. Extra cast lists from{" "}
      <a href="https://www.themoviedb.org">TMDB</a> and{" "}
      <a href="https://en.wikipedia.org/wiki/Lists_of_American_films">Wikipedia</a> (CC BY-SA). Not endorsed by any of
      them.
    </>
  );
}

const LINES = {
  Snoozer: "You said what everyone says. Look further down the credits.",
  Casual: "You know the hits. Now go past the first page of the filmography.",
  Wannabe: "You found some good ones. The back folder is close.",
  Cinefile: "You know the films other people scroll past.",
};

function Result({ game, now, onPractise, onHome }: {
  game: Game;
  now: Date;
  onPractise: () => void;
  onHome: () => void;
}) {
  const total = score(game.answers);
  const max = game.questions.length * POINTS.Cinefile;
  const tier = verdict(total, game.questions.length);
  const run = streak(loadHistory(), dayNumber(now));
  const [copied, setCopied] = useState("");

  const copy = () => {
    const tiers = game.answers.map((a) => a?.tier ?? null);
    navigator.clipboard.writeText(shareText({ mode: game.mode, day: game.day, points: total, max, verdict: tier, tiers })).then(
      () => setCopied("Copied"),
      () => setCopied("Copying is blocked here"),
    );
  };

  return (
    <main className="play">
      <Folders filed={tier}>
        <p className="prompt">
          {MODES[game.mode].name}, {game.day ? `day ${game.day}` : "practice"}
          {game.isBest && ", new best score"}
        </p>
        <h1 className="subject">
          {tier}
          <small>
            {total} of {max}
          </small>
        </h1>
        <p>{LINES[tier]}</p>
        <ol className="recap">
          {game.questions.map((q, i) => {
            const a = game.answers[i];
            return (
              <li key={i}>
                <span>
                  {q.subject}
                  <strong>{a?.label ?? "No answer"}</strong>
                </span>
                <b className={`stamp ${a?.tier ?? "none"}`}>{a?.tier ?? "Missed"}</b>
              </li>
            );
          })}
        </ol>
        {game.day && (
          <p className="next">
            {run > 0 && `${run}-day streak. `}New questions in {wait(untilTomorrow(now))}.
          </p>
        )}
        <div className="actions">
          <button className="main" onClick={onHome}>
            {game.day ? "Back to today's games" : "Back to start"}
          </button>
          <button className="quiet" onClick={onPractise}>
            {game.day ? `Practice ${MODES[game.mode].name}` : "Practice again"}
          </button>
          <button className="quiet" onClick={copy} aria-live="polite">
            {copied || "Copy result"}
          </button>
        </div>
      </Folders>
    </main>
  );
}
