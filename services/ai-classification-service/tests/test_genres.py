import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.genres import GENRES, rank_genres  # noqa: E402


class RankGenresTest(unittest.TestCase):
    def test_returns_the_best_three_in_order(self):
        names = [name for name, _ in GENRES]
        scores = [0.0] * len(names)
        scores[names.index("Portrait")], scores[names.index("Landscape")], scores[names.index("Nude")] = 0.6, 0.3, 0.1
        self.assertEqual([item["genre"] for item in rank_genres(scores)], ["Portrait", "Landscape", "Nude"])

    def test_rejects_scores_that_do_not_match_the_labels(self):
        with self.assertRaises(ValueError):
            rank_genres([1.0])


if __name__ == "__main__":
    unittest.main()
