#!/usr/bin/env python3
"""Build public/data/library.json, the only data file the game reads.

    python scripts/build_library.py snapshot --download   # what ships in this repo
    python scripts/build_library.py imdb --download       # latest official IMDb files, over 1 GB

Films, rating counts, directors and the ten top-billed actors come from IMDb.
"snapshot" reads them from a ready-made table on GitHub; "imdb" reads the
official files. Both then add deeper casts from two other sources:

    TMDB 5000 dataset      full casts, films up to early 2017
    Wikipedia film lists   main casts, American films up to 2023, plus popular
                           ones up to 2026 in scripts/recent_casts.txt

Only the Python standard library is used.

Output:
    meta    where the data came from and how fresh it is
    people  [name, ...]
    films   [[title, year, ratings, [cast ids in billing order], [director ids], [other titles]?], ...]
"""
import argparse
import csv
import gzip
import json
import re
import sys
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = "https://raw.githubusercontent.com/"
DEEP_CAST = {
    "tmdb_5000_movies.csv": RAW + "harshitcodes/tmdb_movie_data_analysis/master/tmdb-5000-movie-dataset/tmdb_5000_movies.csv",
    "tmdb_5000_credits.csv": RAW + "harshitcodes/tmdb_movie_data_analysis/master/tmdb-5000-movie-dataset/tmdb_5000_credits.csv",
    "movies-2010s.json": RAW + "prust/wikipedia-movie-data/master/movies-2010s.json",
    "movies-2020s.json": RAW + "prust/wikipedia-movie-data/master/movies-2020s.json",
}
SNAPSHOT = {"movies.tsv": RAW + "ASCENDINGHeat/big-data-uas-recom-system/main/data/movies.tsv"}
IMDB = {
    name: "https://datasets.imdbws.com/" + name
    for name in (
        "title.basics.tsv.gz",
        "title.ratings.tsv.gz",
        "title.principals.tsv.gz",
        "title.crew.tsv.gz",
        "name.basics.tsv.gz",
    )
}

WELL_KNOWN = 2500  # films, by rating count, whose full casts are always kept

# Names that are out of date in the older sources.
RENAMED = {"Ellen Page": "Elliot Page"}


def key(text):
    """Same key for "LaKeith Stanfield" and "Lakeith Stanfield", or "Amélie" and "Amelie"."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = " ".join(re.sub(r"[^\w]+", " ", re.sub(r"['’.]", "", text)).split())
    return re.sub(r"\b(\w) (?=\w\b)", r"\1", text)  # "J. K. Simmons" is "J.K. Simmons"


NUMBERS = {
    w: str(i)
    for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve thirteen".split(), 1)
} | {r: str(i) for i, r in enumerate("ii iii iv v vi vii viii ix x".split(), 2)}


def title_key(title):
    """Also matches "Ocean's Eight" with "Ocean's 8", and "Rocky II" with "Rocky 2"."""
    return " ".join(NUMBERS.get(w, w) for w in key(title).split() if w not in ("the", "a", "an")) or key(title)


def read_tsv(path):
    """IMDb files are tab separated with no quoting, and use \\N for null."""
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE)


def film(title, year, ratings, cast=(), directors=()):
    return {
        "title": title, "year": int(year), "ratings": int(ratings),
        "cast": list(cast), "directors": list(directors), "aliases": [],
    }


def from_snapshot(folder, floor):
    """This table has names but no ids, so two people who share a name are merged."""
    names, films = {}, []

    def people(text):
        out = []
        for name in filter(None, text.split(", ")):
            names.setdefault(key(name), name)
            out.append(key(name))
        return out

    for r in read_tsv(folder / "movies.tsv"):
        if int(r["votes"]) >= floor:
            films.append(film(r["title"], r["year"], r["votes"], people(r["actors"]), people(r["director"])))
    return films, names


def from_imdb(folder, floor):
    ratings = {
        r["tconst"]: r["numVotes"]
        for r in read_tsv(folder / "title.ratings.tsv.gz")
        if int(r["numVotes"]) >= floor
    }
    films = {}
    for r in read_tsv(folder / "title.basics.tsv.gz"):
        t = r["tconst"]
        if t in ratings and r["titleType"] == "movie" and r["isAdult"] == "0" and r["startYear"] != "\\N":
            films[t] = film(r["primaryTitle"], r["startYear"], ratings[t])
            films[t]["aliases"].append(r["originalTitle"])

    billing = defaultdict(list)
    for r in read_tsv(folder / "title.principals.tsv.gz"):
        if r["tconst"] in films and r["category"] in ("actor", "actress"):
            billing[r["tconst"]].append((int(r["ordering"]), r["nconst"]))
    for t, rows in billing.items():
        films[t]["cast"] = [person for _, person in sorted(rows)]
    for r in read_tsv(folder / "title.crew.tsv.gz"):
        if r["tconst"] in films and r["directors"] != "\\N":
            films[r["tconst"]]["directors"] = r["directors"].split(",")

    wanted = {p for f in films.values() for p in f["cast"] + f["directors"]}
    names = {
        r["nconst"]: r["primaryName"]
        for r in read_tsv(folder / "name.basics.tsv.gz")
        if r["nconst"] in wanted
    }
    return list(films.values()), names


def read_deep_casts(folder):
    """Yields (title, other title, year, cast, directors, trusted) from the extra sources present."""
    csv.field_size_limit(2**31 - 1)
    if (folder / "tmdb_5000_movies.csv").exists():
        with open(folder / "tmdb_5000_movies.csv", encoding="utf-8", newline="") as f:
            info = {r["id"]: r for r in csv.DictReader(f)}
        with open(folder / "tmdb_5000_credits.csv", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                m = info[r["movie_id"]]
                if m["release_date"]:
                    cast = [p["name"].strip() for p in sorted(json.loads(r["cast"]), key=lambda p: p["order"])]
                    directors = [p["name"].strip() for p in json.loads(r["crew"]) if p["job"] == "Director"]
                    yield m["title"], m["original_title"], int(m["release_date"][:4]), cast, directors, True
    for path in sorted(folder.glob("movies-20?0s.json")):
        for m in json.loads(path.read_text(encoding="utf-8")):
            yield m["title"], m["title"], m["year"], m["cast"], [], False
    recent = folder / "recent_casts.txt"
    recent = recent if recent.exists() else Path(__file__).with_name("recent_casts.txt")
    for line in recent.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            year, title, cast = line.split(" | ")
            yield title, title, int(year), cast.split(", "), [], True


def deepen(films, names, folder):
    """Add cast members the main source leaves out. Returns how many films gained some, and what matched nothing."""
    by_name = {}
    fame = defaultdict(int)
    for f in films:
        for p in f["cast"]:
            fame[p] += f["ratings"]
    for p in sorted(names, key=lambda p: -fame[p]):  # a shared name means the better known person
        by_name.setdefault(key(names[p]), p)

    by_title, by_director, by_year = defaultdict(list), defaultdict(list), defaultdict(list)
    for f in films:
        by_year[f["year"]].append(f)
        by_title[title_key(f["title"])].append(f)
        for d in f["directors"]:
            if d in names:
                by_director[key(names[d])].append(f)

    changed, unmatched = 0, []
    for title, other, year, cast, directors, trusted in read_deep_casts(folder):
        near = lambda f: abs(f["year"] - year) <= 1
        cast_keys = {key(RENAMED.get(n, n)) for n in cast}
        shared = lambda f: len(cast_keys & {key(names[p]) for p in f["cast"] if p in names})
        # Same title and nearly the same year, and at least one actor in common.
        found = [f for t in {title_key(title), title_key(other)} for f in by_title[t] if near(f) and shared(f)]
        if not found:
            # "Star Wars" against "Star Wars: Episode IV - A New Hope": same director and cast.
            found = [f for d in directors for f in by_director[key(d)] if near(f) and shared(f) >= 3]
        if not found:
            # "F1" against "F1: The Movie": same year, same start, two actors in common.
            start = title_key(title) + " "
            found = [f for f in by_year[year] if title_key(f["title"]).startswith(start) and shared(f) >= 2]
        if not found:
            unmatched.append(f"{title} ({year})")
            continue
        f = max(found, key=shared)
        f["aliases"] += [title, other]
        have = {key(names[p]) for p in f["cast"] if p in names}
        before = len(f["cast"])
        for name in cast:
            name = RENAMED.get(name, name)
            k = key(name)
            if not k or k in have:
                continue
            if k not in by_name:
                if not trusted:  # Wikipedia tables hold stray text, so only keep names seen elsewhere
                    continue
                by_name[k] = k
                names[k] = name
            have.add(k)
            f["cast"].append(by_name[k])
        changed += len(f["cast"]) > before
    return changed, unmatched


def pack(films, names, source):
    """Replace long ids with array positions so the browser downloads less."""
    index, people = {}, []
    films = sorted(films, key=lambda f: (-f["ratings"], f["title"]))
    # Someone with a single credit in a little-known film can never be an answer.
    credits = Counter(p for f in films for p in {*f["cast"], *f["directors"]})
    seen = {p for f in films[:WELL_KNOWN] for p in f["cast"] + f["directors"]}

    def ids(keys):
        out = []
        for k in dict.fromkeys(keys):  # one entry per person, order kept
            if not names.get(k) or (credits[k] < 2 and k not in seen):
                continue
            if k not in index:
                index[k] = len(people)
                people.append(names[k])
            out.append(index[k])
        return out

    rows = []
    for f in films:
        row = [f["title"], f["year"], f["ratings"], ids(f["cast"]), ids(f["directors"])]
        aliases = {key(a): a for a in f["aliases"] if key(a) and key(a) != key(f["title"])}
        if aliases:
            row.append(list(aliases.values()))
        rows.append(row)
    meta = {"source": source, "films": len(rows), "newestYear": max(r[1] for r in rows)}
    return {"meta": meta, "people": people, "films": rows}


def download(files, folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in files.items():
        if not (folder / name).exists():
            print("Downloading", name, file=sys.stderr)
            part = folder / (name + ".part")
            urllib.request.urlretrieve(url, part)
            part.rename(folder / name)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", choices=["snapshot", "imdb"])
    ap.add_argument("--dir", type=Path, default=ROOT / "sources", help="folder for the source files")
    ap.add_argument("--download", action="store_true", help="fetch the source files that are missing")
    ap.add_argument("--min-ratings", type=int, default=1000, help="skip films with fewer ratings")
    ap.add_argument("--out", type=Path, default=ROOT / "public" / "data" / "library.json")
    a = ap.parse_args(argv)

    if a.download:
        download({"snapshot": SNAPSHOT, "imdb": IMDB}[a.source] | DEEP_CAST, a.dir)
    films, names = {"snapshot": from_snapshot, "imdb": from_imdb}[a.source](a.dir, a.min_ratings)
    deepened, unmatched = deepen(films, names, a.dir)
    library = pack(films, names, "IMDb")
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(library, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{library['meta']} {len(library['people'])} people, {deepened} films with deeper casts, "
          f"{a.out.stat().st_size / 1e6:.1f} MB")
    recent = [u for u in unmatched if u[-5:-1] >= "2024"]
    if recent:
        print("No match for recent films:", ", ".join(recent))


if __name__ == "__main__":
    main()
