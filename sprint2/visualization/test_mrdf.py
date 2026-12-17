import json
import unittest

import torch

from model import MRDF_CE

from .data import MODALITIES, build_clip, demo_step, encode_json, validate_clip
from .generate import TIMEBASE, VIDEO
from .mrdf import read_logits


class MRDFVisualizationTests(unittest.TestCase):
    def test_original_cpu_forward_and_visualization_export(self):
        torch.manual_seed(0)
        torch.set_num_threads(1)
        model = MRDF_CE().to("cpu").eval()
        self.assertEqual(len(model.fusion_encoder_hubert.layers), 0)
        batch, steps = 2, 5
        video = torch.randn(batch, 3, steps, 16, 16)
        audio = torch.randn(batch, 104, steps)
        padding = {
            "audio": torch.tensor([[False] * 4 + [True], [False] * 3 + [True] * 2]),
            "video": torch.tensor([[False] * 5, [False] * 4 + [True]]),
        }
        audio.masked_fill_(padding["audio"][:, None, :], 0)
        video.masked_fill_(padding["video"][:, None, :, None, None], 0)
        # This dummy batch uses the union as fusion padding. The adapter passes
        # through the caller's mask and keeps visualization timing separate.
        fusion_padding = padding["audio"] | padding["video"]
        with torch.no_grad():
            before = model(video, audio, fusion_padding)
        clip_logits, step_logits = read_logits(model, video, audio, fusion_padding)
        with torch.no_grad():
            after = model(video, audio, fusion_padding)

        for expected, actual in zip(before, after):
            torch.testing.assert_close(expected, actual, rtol=0, atol=0)
        for name, output_index in (("audio", 4), ("video", 3), ("multimodal", 0)):
            self.assertEqual(clip_logits[name].shape, (batch, 2))
            self.assertFalse(clip_logits[name].requires_grad)
            torch.testing.assert_close(clip_logits[name], before[output_index], rtol=0, atol=0)
        for name in MODALITIES:
            self.assertEqual(step_logits[name].shape, (batch, steps, 2))
            self.assertFalse(step_logits[name].requires_grad)
            self.assertTrue(torch.isfinite(step_logits[name]).all().item())
            torch.testing.assert_close(step_logits[name].mean(1), clip_logits[name], rtol=1e-5, atol=1e-6)

        for item in range(batch):
            timings = {
                name: [None if is_padding else demo_step(VIDEO, TIMEBASE, name, index)
                       for index, is_padding in enumerate(padding[name][item].tolist())]
                for name in MODALITIES
            }
            document = build_clip(
                scenario_id=f"technical-{item}", video=VIDEO, timebase=TIMEBASE,
                provenance={
                    "kind": "technical_test", "logit_source": "mrdf_ce_random_weights",
                    "dataset": {"id": "cpu-dummy", "version": "1.0.0"},
                    "generator": {"name": __name__, "version": "1.0.0", "seed": 0},
                    "fusion_transformer_layers": 0,
                },
                timings=timings,
                step_logits={name: tensor[item].tolist() for name, tensor in step_logits.items()},
                clip_logits={name: tensor[item].tolist() for name, tensor in clip_logits.items()},
            )
            restored = json.loads(encode_json(document))
            validate_clip(restored)
            self.assertEqual(restored["provenance"]["kind"], "technical_test")
            for name in MODALITIES:
                self.assertEqual(restored["modalities"][name]["valid_mask"], (~padding[name][item]).tolist())


if __name__ == "__main__":
    unittest.main()
