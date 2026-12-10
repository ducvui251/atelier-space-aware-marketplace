import os
import sys
import tempfile
import unittest

import torch
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.art_styles import ART_MOVEMENTS  # noqa: E402
from src.style_model import DEFAULT_WEIGHTS, StyleModel, load_state, make_views  # noqa: E402


class ViewsTest(unittest.TestCase):
    def test_global_view_plus_nine_detail_crops(self):
        views = make_views(Image.new("RGB", (1600, 1200), (200, 30, 30)))
        self.assertEqual(tuple(views.shape), (10, 3, 224, 224))

    def test_crop_count_is_configurable(self):
        self.assertEqual(make_views(Image.new("RGB", (300, 500)), detail_crops=3).shape[0], 4)
        self.assertEqual(make_views(Image.new("RGB", (300, 500)), detail_crops=0).shape[0], 1)

    def test_views_are_imagenet_normalised(self):
        views = make_views(Image.new("RGB", (400, 400), (124, 116, 104)))  # about the ImageNet mean colour
        self.assertLess(views.abs().max().item(), 0.05)


class LoadingTest(unittest.TestCase):
    def test_missing_weights_fall_back_to_zero_shot(self):
        model = StyleModel(weights_path="/nonexistent/weights.safetensors")
        self.assertFalse(model.load())
        self.assertFalse(model.is_ready)

    def test_training_names_are_mapped_and_widened_to_float32(self):
        from safetensors.torch import save_file
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "w.safetensors")
            save_file({
                "features.backbone.cls_token": torch.zeros(1, 1, 4, dtype=torch.float16),
                "features.scale": torch.ones(1, 3, 1, 1, dtype=torch.float16),
                "fc.weight": torch.zeros(27, 4, dtype=torch.float16),
                "fc.log_scale": torch.tensor(1.0),
                "view_logit": torch.tensor(0.0),
            }, path)
            state = load_state(path)
        self.assertEqual(set(state), {"backbone.cls_token", "scale", "prototypes", "log_scale", "view_logit"})
        self.assertTrue(all(value.dtype == torch.float32 for value in state.values()))


@unittest.skipUnless(os.path.isfile(DEFAULT_WEIGHTS), "trained weights not present")
class TrainedModelTest(unittest.TestCase):
    def test_returns_one_probability_per_movement(self):
        model = StyleModel(detail_crops=1)
        self.assertTrue(model.load())
        probabilities = model.probabilities(Image.new("RGB", (512, 384), (40, 90, 160)))
        self.assertEqual(len(probabilities), len(ART_MOVEMENTS))
        self.assertAlmostEqual(sum(probabilities), 1.0, places=4)


if __name__ == "__main__":
    unittest.main()
