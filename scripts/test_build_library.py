"""Run with: python -m unittest discover scripts"""
import gzip
import json
import tempfile
import unittest
from pathlib import Path

import build_library

FILES = {
    "title.basics": """tconst titleType primaryTitle originalTitle isAdult startYear endYear runtimeMinutes genres
tt1 movie "Big"_Film Grand_Film 0 1999 \\N 100 Drama
tt2 movie Tiny_Film Tiny_Film 0 2001 \\N 90 Drama
tt3 tvSeries Some_Show Some_Show 0 2005 \\N 45 Drama
tt4 movie Adult_Film Adult_Film 1 2005 \\N 45 Adult""",
    "title.ratings": """tconst averageRating numVotes
tt1 8.0 5000
tt2 6.0 10
tt3 9.0 9000
tt4 5.0 9000""",
    # ordering is deliberately out of order, and nm1 is credited twice
    "title.principals": """tconst ordering nconst category job characters
tt1 2 nm2 actress \\N ["B"]
tt1 1 nm1 actor \\N ["A"]
tt1 4 nm1 actor \\N ["A2"]
tt1 3 nm3 producer \\N \\N
tt2 1 nm1 actor \\N \\N""",
    "title.crew": """tconst directors writers
tt1 nm9,nm8 nm3
tt2 \\N \\N""",
    "name.basics": """nconst primaryName birthYear deathYear primaryProfession knownForTitles
nm1 Ann_One \\N \\N actor tt1
nm2 Bea_Two \\N \\N actress tt1
nm3 Cy_Three \\N \\N producer tt1
nm8 Dee_Eight \\N \\N director tt1
nm9 Eli_Nine \\N \\N director tt1""",
}


WIKI = [
    {"title": "Big Film", "year": 1999, "cast": ["Bea Two", "Ann ONE", "Nobody Real", "Dee Eight"]},
    {"title": "Big Film", "year": 1950, "cast": ["Bea Two", "Cy Three"]},
]


def build(d, source):
    out = d / "library.json"
    build_library.main([source, "--dir", str(d), "--out", str(out)])
    return json.loads(out.read_text(encoding="utf-8"))


class Build(unittest.TestCase):
    def test_one_person_per_spelling(self):
        for a, b in [("J.K. Simmons", "J. K. Simmons"), ("LaKeith Stanfield", "Lakeith Stanfield"), ("Zoë Kravitz", "Zoe Kravitz")]:
            self.assertEqual(build_library.key(a), build_library.key(b))

    def names(self, lib, ids):
        return [lib["people"][i] for i in ids]

    def test_official_imdb_files(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            for name, text in FILES.items():
                with gzip.open(d / f"{name}.tsv.gz", "wt", encoding="utf-8") as f:
                    f.write(text.replace(" ", "\t").replace("_", " ") + "\n")
            lib = build(d, "imdb")
        self.assertEqual(lib["meta"], {"source": "IMDb", "films": 1, "newestYear": 1999})
        title, year, ratings, cast, directors, aliases = lib["films"][0]
        self.assertEqual((title, year, ratings, aliases), ('"Big" Film', 1999, 5000, ["Grand Film"]))
        self.assertEqual(self.names(lib, cast), ["Ann One", "Bea Two"])
        self.assertEqual(self.names(lib, directors), ["Eli Nine", "Dee Eight"])

    def test_snapshot_with_deeper_cast(self):
        rows = [
            "Movie_id title year runtime genres rating votes director actors",
            "tt1 Big_Film 1999 100 Drama 8.0 5000 Dee_Eight Ann_One,_Bea_Two",
            "tt2 Tiny_Film 2001 90 Drama 6.0 10 Dee_Eight Ann_One",
        ]
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            text = "\n".join(r.replace(" ", "\t").replace("_", " ") for r in rows)
            (d / "movies.tsv").write_text(text.replace("Movie id", "Movie_id") + "\n", encoding="utf-8")
            (d / "movies-2020s.json").write_text(json.dumps(WIKI), encoding="utf-8")
            lib = build(d, "snapshot")
        self.assertEqual(lib["meta"]["films"], 1)
        # Adds the known person, skips the repeat, the unknown name and the 1950 film.
        self.assertEqual(self.names(lib, lib["films"][0][3]), ["Ann One", "Bea Two", "Dee Eight"])


if __name__ == "__main__":
    unittest.main()
