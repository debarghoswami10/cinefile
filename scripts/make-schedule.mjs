/**
 * Writes public/data/schedule.json, which fixes the daily questions.
 *
 *     node scripts/make-schedule.mjs
 *
 * Running it again would change questions people have already played, so it
 * refuses to replace the file unless you pass --force.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const OUT = "public/data/schedule.json";
if (existsSync(OUT) && !process.argv.includes("--force")) {
  console.error(`${OUT} already exists. Pass --force to replace it and change every daily set.`);
  process.exit(1);
}

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { Library } = await vite.ssrLoadModule("/src/engine/library.ts");
const { pool, MODE_IDS, ROUNDS } = await vite.ssrLoadModule("/src/engine/game.ts");
const { subjectOf } = await vite.ssrLoadModule("/src/engine/daily.ts");
const lib = new Library(JSON.parse(readFileSync("public/data/library.json", "utf8")));

const shuffle = (list) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

const schedule = {};
for (const mode of MODE_IDS) {
  const names = [...new Set(pool(lib, mode).map((id) => subjectOf(lib, mode, id)))];
  const size = Math.floor(names.length / ROUNDS);
  schedule[mode] = Array.from({ length: ROUNDS }, (_, b) => shuffle(names.slice(b * size, (b + 1) * size)));
  console.log(`${mode}: ${size} days before a question repeats`);
}
writeFileSync(OUT, JSON.stringify(schedule));
await vite.close();
