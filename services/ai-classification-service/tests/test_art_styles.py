import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.art_styles import ART_MOVEMENTS, rank_movements  # noqa: E402


class RankMovementsTest(unittest.TestCase):
    def test_has_the_27_wikiart_styles_once_each(self):
        self.assertEqual(len({name for name, _ in ART_MOVEMENTS}), 27)

    def test_returns_the_best_three_in_order(self):
        names = [name for name, _ in ART_MOVEMENTS]
        scores = [0.0] * len(names)
        scores[names.index("Impressionism")], scores[names.index("Baroque")], scores[names.index("Cubism")] = 0.6, 0.3, 0.1
        self.assertEqual([item["style"] for item in rank_movements(scores)], ["Impressionism", "Baroque", "Cubism"])

    def test_rejects_scores_that_do_not_match_the_labels(self):
        with self.assertRaises(ValueError):
            rank_movements([1.0])


if __name__ == "__main__":
    unittest.main()
