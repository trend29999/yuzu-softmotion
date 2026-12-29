import unittest
import torch
from softmotion.studio import Studio
from softmotion.model import HISTORY


class StudioTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(2)
        cls.model = Studio.load()

    @torch.inference_mode()
    def test_field(self):
        x = torch.zeros((3, HISTORY+24, 24))
        self.assertEqual(self.model(x).shape, (3, HISTORY+24, 9, 9, 3))
        self.assertEqual(self.model(x).abs().max().item(), 0)
        x[:, 0, 1] = -10
        x[1, :, 22] = 1
        x[2, :, 23] = 1
        y = self.model(x)
        for mode in (1, 2):
            self.assertGreater((y[mode] - y[0]).abs().max().item(), .001)
        self.assertEqual(y[:, HISTORY:].abs().max().item(), 0)
        self.assertEqual(sum(p.numel() for p in self.model.parameters()), 175552)

    def test_rejects_unknown_models_and_bad_inputs(self):
        with self.assertRaises(ValueError):
            Studio.load("model.safetensors")
        for x in (torch.zeros(1, 2, 22), torch.zeros(1, 0, 24),
                  torch.full((1, 1, 24), float("nan"))):
            with self.assertRaises(ValueError):
                self.model(x)
