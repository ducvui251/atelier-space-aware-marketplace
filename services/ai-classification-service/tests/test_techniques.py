import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.techniques import TECHNIQUES, rank_techniques  # noqa: E402


class RankTechniquesTest(unittest.TestCase):
    def test_returns_the_best_three_in_order(self):
        names = [name for name, _ in TECHNIQUES]
        scores = [0.0] * len(names)
        scores[names.index("Watercolor")], scores[names.index("Print")], scores[names.index("Drawing")] = 0.6, 0.3, 0.1
        self.assertEqual([item["technique"] for item in rank_techniques(scores)], ["Watercolor", "Print", "Drawing"])

    def test_rejects_scores_that_do_not_match_the_labels(self):
        with self.assertRaises(ValueError):
            rank_techniques([1.0])


if __name__ == "__main__":
    unittest.main()
