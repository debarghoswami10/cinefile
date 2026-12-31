# Cinefile

A daily movie trivia game where the rarest right answer wins. Each mode has five new questions a day, the same for everyone, with 30 seconds each. Practice mode is unlimited.

| Mode | You get | You name |
|---|---|---|
| Cast Blast | a movie | its rarest cast member |
| Action! | an actor | their rarest movie |
| Final Cut | a director | their rarest movie |

## Run it

```
npm install
npm run dev      # play at the address it prints
npm test         # engine tests
npm run build    # static site in dist/
python -m unittest discover scripts   # data builder test
```

## Put it online

`dist/` is a plain static site with no server or keys. On Vercel, import the repo and accept the defaults. Shared scores and link previews then use your Vercel address. On any other host, set it when you build:

```
SITE_URL=https://cinefile.example.com npm run build
```

## Daily games

`public/data/schedule.json` fixes the questions for every day. Each mode has five shuffled lists, from best known to least known, and each day takes one question from each. Questions repeat after 200 days in Cast Blast, 140 in Action! and 60 in Final Cut, in new combinations.

- **Day 1 is 31 December 2026.** Change `FIRST_DAY` in `src/engine/daily.ts` before you launch if you want to start the count again.
- **A new day starts at the player's own midnight.**
- **Updating the film library doesn't change the schedule.** `npm test` checks that every scheduled question still works. To make a new schedule, run `node scripts/make-schedule.mjs --force`, which changes every day's questions.
- **Progress, streaks and results stay in the player's browser.** Clearing its data allows a second try, and all answers are in the downloaded data, so scores are for fun and not for prizes.
- **Reloading or leaving doesn't stop the clock** on an open question.

## Sharing

"Copy result" copies the mode, the score and the division of each answer, plus the game's address once it is online. It never names a question or an answer. `public/preview.png` is the picture shown under shared links.

## How rarity works

More user ratings means better known, so it scores less.

| Division | Points | Which answers |
|---|---|---|
| Cinefile | 100 | the rarest 15% |
| Wannabe | 60 | the next 25% |
| Casual | 30 | the next 30% |
| Snoozer | 10 | the rest |

**Divisions are relative to each question.** Every Christopher Nolan film is famous. With one fixed cut-off, his questions would have no Cinefile answer.

**Actors have no rating count of their own.** Each film passes its ratings to its cast, divided by billing position: the lead gets all of them, second billing gets half, and so on. An actor's total is their fame. Only the 40 top-billed cast members set the scale, so a long list of extras can't push everyone else down to Snoozer.

The shares and points are at the top of `src/engine/rarity.ts`.

## How autocorrect works

`check` in `src/engine/game.ts` decides which answer the player meant. It goes from strict to loose and stops at the first step that finds something. The comparisons are in `src/engine/match.ts`.

1. **Same words.** Case, accents, punctuation, spacing and a leading "the" don't matter, and numbers match however they are written. "oceans 8", "Ocean's 8" and "OCEANS EIGHT" are all *Ocean's Eight*. "Godfather 2" is *The Godfather Part II*.
2. **A different real film or person.** That's a wrong answer, not a typo. The exception is a film far less known than the likely answer, so "Inglorious Bastards" is not taken as the obscure 1978 film.
3. **A few typos.** One to three, depending on length, counting swapped letters as one. Numbers must agree, so *Part 2* is never a typo for *Part 3*. If the text is closer to some other famous film, it isn't corrected.
4. **Part of the answer.** A surname, or some of the title: "return of the king".

If several answers fit equally well ("kill bill"), the game asks for the full title.

`tests/autocorrect.test.ts` misspells about 27,000 real answers and types about 22,000 wrong ones:

| Typed | Corrected to the right answer |
|---|---|
| no punctuation, accents, spaces or article, or numbers written the other way | 99.98% or more |
| one typo | 99.5% |
| two typos | 99.2% |

Of the wrong answers, 2 were accepted. No misspelling was matched to a different answer.

## The data

The game reads one file, `public/data/library.json`: 47,594 films with at least 1,000 IMDb ratings, up to 2026. `scripts/build_library.py` makes it from:

| Source | Used for |
|---|---|
| IMDb, from a [ready-made table](https://github.com/ASCENDINGHeat/big-data-uas-recom-system) | films, rating counts, directors, ten top-billed actors |
| [TMDB 5000](https://github.com/harshitcodes/tmdb_movie_data_analysis) | full casts, films up to early 2017 |
| [Wikipedia film lists](https://github.com/prust/wikipedia-movie-data) | main casts, American films up to 2023 |
| `scripts/recent_casts.txt` | main casts of popular films from 2024 to 2026, from Wikipedia. Add lines to it as you like. |

```
python scripts/build_library.py snapshot --download   # rebuild what ships here
python scripts/build_library.py imdb --download       # newest official IMDb files, over 1 GB
```

**Known limits**

- Films outside those cast sources list only ten actors, so a small role can be marked wrong.
- The ready-made table has names but no ids, so two people who share a name are merged. The official files fix that.

**Before publishing, read IMDb's terms.** The data is for personal and non-commercial use, and must not be republished as an online database of movie information: https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX. The footer carries the credit they ask for.
