import os
import sys
import unittest
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.detector import AiImageDetector, ai_probability_from_scores  # noqa: E402


class LabelMappingTest(unittest.TestCase):
    def test_uses_the_ai_label_directly(self):
        self.assertAlmostEqual(ai_probability_from_scores([{"label": "artificial", "score": 0.93}, {"label": "human", "score": 0.07}]), 0.93)

    def test_falls_back_to_one_minus_the_human_label(self):
        self.assertAlmostEqual(ai_probability_from_scores([{"label": "Real", "score": 0.9}]), 0.1)

    def test_is_case_insensitive_and_clamped(self):
        self.assertEqual(ai_probability_from_scores([{"label": "AI", "score": 1.4}]), 1.0)

    def test_unknown_labels_fail_loudly(self):
        with self.assertRaises(ValueError):
            ai_probability_from_scores([{"label": "cat", "score": 0.5}])


class DetectorTest(unittest.TestCase):
    def test_community_forensics_uses_its_own_loader(self):
        with patch("src.detector.load_community_forensics", return_value=lambda image: 0.87) as load:
            detector = AiImageDetector(model_name="OwensLab/commfor-model-384")
            detector.load_model()
            self.assertEqual(detector.detect(Image.new("RGB", (4, 4))), {
                "aiProbability": 0.87, "label": "ai", "model": "OwensLab/commfor-model-384"
            })
            load.assert_called_once_with("OwensLab/commfor-model-384")

    def make(self, scores):
        calls = []

        def factory(task, model):
            calls.append((task, model))
            return lambda image, top_k=None: scores

        detector = AiImageDetector(model_name="test/model", pipeline_factory=factory)
        return detector, calls

    def test_refuses_to_detect_before_loading(self):
        detector, _ = self.make([])
        with self.assertRaises(RuntimeError):
            detector.detect(Image.new("RGB", (4, 4)))

    def test_detects_and_reports_the_model(self):
        detector, calls = self.make([{"label": "artificial", "score": 0.81}, {"label": "human", "score": 0.19}])
        detector.load_model()
        result = detector.detect(Image.new("RGB", (4, 4)))
        self.assertEqual(calls, [("image-classification", "test/model")])
        self.assertEqual(result, {"aiProbability": 0.81, "label": "ai", "model": "test/model"})

    def test_labels_a_low_score_human(self):
        detector, _ = self.make([{"label": "artificial", "score": 0.2}, {"label": "human", "score": 0.8}])
        detector.load_model()
        self.assertEqual(detector.detect(Image.new("RGB", (4, 4)))["label"], "human")


if __name__ == "__main__":
    unittest.main()
