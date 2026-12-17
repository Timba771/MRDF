import json
import shutil
import subprocess
import tempfile
import unittest
from copy import deepcopy
from decimal import Decimal
from pathlib import Path

from jsonschema import Draft202012Validator, ValidationError

from .data import MODALITIES, build_clip, encode_json, mean_logits, prediction, validate_clip
from .generate import DEFAULT_SEED, STEP_COUNT, VALID_STEPS, generate, write_examples


DIRECTORY = Path(__file__).parent


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


class VisualizationDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.public, cls.private = generate(DEFAULT_SEED)
        clip_schema = load_json(DIRECTORY / "clip.schema.json")
        private_schema = load_json(DIRECTORY / "reliance.schema.json")
        Draft202012Validator.check_schema(clip_schema)
        Draft202012Validator.check_schema(private_schema)
        cls.clip_validator = Draft202012Validator(clip_schema)
        cls.private_validator = Draft202012Validator(private_schema)

    def test_seed_and_checked_in_examples_are_byte_reproducible(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            write_examples(output, DEFAULT_SEED)
            for path in output.rglob("*.json"):
                self.assertEqual(path.read_bytes(), (DIRECTORY / "examples" / path.relative_to(output)).read_bytes())
            self.assertEqual(len(list(output.rglob("*.json"))), 6)
            media_path = Path("public") / self.public[0]["video"]["file_ref"]
            self.assertEqual((output / media_path).read_bytes(), (DIRECTORY / "examples" / media_path).read_bytes())
        again, private_again = generate(DEFAULT_SEED)
        self.assertEqual(encode_json(self.public), encode_json(again))
        self.assertEqual(encode_json(self.private), encode_json(private_again))
        other_seed, _ = generate(DEFAULT_SEED + 1)
        self.assertNotEqual(other_seed[0]["modalities"], self.public[0]["modalities"])

    def test_schema_shapes_and_synthetic_provenance(self):
        for clip in self.public:
            self.clip_validator.validate(clip)
            validate_clip(clip)
            self.assertEqual(clip["provenance"]["kind"], "simulated_study")
            self.assertIsNone(clip["provenance"]["fusion_transformer_layers"])
            for prediction_data in clip["clip_predictions"].values():
                self.assertEqual(len(prediction_data["logits"]), 2)
                self.assertLessEqual(0, prediction_data["fake_score"])
                self.assertLessEqual(prediction_data["fake_score"], 1)
            for stream in clip["modalities"].values():
                self.assertEqual(len(stream["steps"]), STEP_COUNT)
                self.assertTrue(all(len(step["logits"]) == 2 for step in stream["steps"]))
        self.private_validator.validate(self.private)
        leaked_label = deepcopy(self.public[0])
        leaked_label["clip_predictions"]["multimodal"]["ground_truth"] = "real"
        with self.assertRaises(ValidationError):
            self.clip_validator.validate(leaked_label)

    def test_score_class_order_and_tie(self):
        self.assertEqual(prediction([1000, -1000]), {"logits": [1000, -1000], "fake_score": 1.0, "label": "fake"})
        self.assertEqual(prediction([-1000, 1000])["fake_score"], 0.0)
        self.assertEqual(prediction([-1000, 1000])["label"], "real")
        self.assertEqual(prediction([0.0, 0.0])["label"], "fake")
        self.assertEqual(prediction([0.0, 0.0])["fake_score"], 0.5)
        self.assertAlmostEqual(prediction([2.0, 1.0])["fake_score"], 0.73105857863)
        with self.assertRaises(ValueError):
            prediction([float("nan"), 0])

    def test_crop_times_padding_and_scores(self):
        for clip in self.public:
            for modality in MODALITIES:
                stream = clip["modalities"][modality]
                self.assertEqual(sum(stream["valid_mask"]), VALID_STEPS[modality])
                for index, (valid, step) in enumerate(zip(stream["valid_mask"], stream["steps"])):
                    self.assertEqual(step["model_step_index"], index)
                    if valid:
                        source_index = 5 + index
                        self.assertEqual(step["timing"], {
                            "source_step_index": source_index, "frame_index": source_index * 5,
                            "start_ms": source_index * 200, "end_ms": (source_index + 1) * 200,
                        })
                        self.assertGreaterEqual(step["fake_score"], 0)
                        self.assertLessEqual(step["fake_score"], 1)
                    else:
                        self.assertIsNone(step["timing"])
                        self.assertIsNone(step["fake_score"])

    def test_temporal_classification_and_overlap(self):
        expected = [
            ("none", False, []),
            ("audio_only", False, [(2000, 4600, "audio_only")]),
            ("video_only", False, [(3000, 3800, "video_only")]),
            ("both", True, [(1800, 3000, "audio_only"), (3000, 4600, "both"), (4600, 5800, "video_only")]),
            ("both", False, [(1400, 2800, "audio_only"), (3600, 5000, "video_only")]),
        ]
        for clip, (summary, overlap, flagged_intervals) in zip(self.public, expected):
            result = clip["anomaly"]
            self.assertEqual(result["threshold"], 0.70)
            self.assertEqual(result["summary"], summary)
            self.assertEqual(result["has_simultaneous_anomaly"], overlap)
            self.assertEqual(
                [(row["start_ms"], row["end_ms"], row["category"]) for row in result["intervals"]
                 if row["category"] != "none"],
                flagged_intervals,
            )
            self.assertEqual(result["intervals"][-1]["available_modalities"], ["video"])

    def test_clip_logits_and_private_evaluation_join(self):
        expected = [
            ("real", "real", "real", True), ("fake", "real", "fake", True),
            ("real", "real", "real", False), ("fake", "fake", "fake", True),
            ("real", "real", "fake", False),
        ]
        references = {item["scenario_id"]: item for item in self.private["items"]}
        self.assertEqual(set(references), {clip["scenario_id"] for clip in self.public})
        for clip, (*labels, correct) in zip(self.public, expected):
            predictions = clip["clip_predictions"]
            self.assertEqual([predictions[name]["label"] for name in (*MODALITIES, "multimodal")], labels)
            for modality in MODALITIES:
                steps = clip["modalities"][modality]["steps"]
                for index in range(2):
                    expected_mean = sum(step["logits"][index] for step in steps) / STEP_COUNT
                    self.assertAlmostEqual(predictions[modality]["logits"][index], expected_mean)
            reference = references[clip["scenario_id"]]
            self.assertEqual(reference["shown_ai_label"], labels[-1])
            self.assertEqual(reference["shown_ai_label"] == reference["reference_labels"]["multimodal"], correct)
            self.assertEqual(reference["recommendation_correct"], correct)

    def test_explicit_times_overlap_gaps_inclusive_threshold_and_padded_logits(self):
        def timing(index, start_ms, end_ms):
            return {"source_step_index": index, "frame_index": None, "start_ms": start_ms, "end_ms": end_ms}

        original = self.public[0]
        rows = {"audio": [[0, 0], [1, -1]], "video": [[1, -1], [20, -20]]}
        clip_logits = {name: mean_logits(rows[name]) for name in MODALITIES}
        clip_logits["multimodal"] = [-1, 1]
        document = build_clip(
            scenario_id="explicit-test", video={**original["video"], "frame_rate": None, "frame_count": None},
            timebase={"kind": "explicit_timestamps_v1", "step_stride_frames": None,
                      "crop_start_source_step_index": {"audio": None, "video": None}},
            provenance=original["provenance"],
            timings={"audio": [timing(0, 0, 100), timing(1, 200, 300)],
                     "video": [timing(0, 50, 150), None]},
            step_logits=rows, clip_logits=clip_logits, threshold=0.5,
        )
        self.clip_validator.validate(document)
        self.assertEqual(document["clip_predictions"]["video"]["logits"], [10.5, -10.5])
        self.assertIsNone(document["modalities"]["video"]["steps"][1]["fake_score"])
        self.assertEqual(
            [(row["start_ms"], row["end_ms"], row["category"]) for row in document["anomaly"]["intervals"]],
            [(0, 50, "audio_only"), (50, 100, "both"), (100, 150, "video_only"),
             (150, 200, "unobserved"), (200, 300, "audio_only")],
        )

    def test_semantic_validator_rejects_bad_times_masks_scores_means_and_anomalies(self):
        cases = (
            (("modalities", "audio", "steps", 0, "timing", "start_ms"), 7999, "timestamp"),
            (("modalities", "audio", "steps", 0, "timing", "frame_index"), 0, "demo grid"),
            (("modalities", "audio", "valid_mask", 0), False, "mask"),
            (("modalities", "audio", "steps", 0, "fake_score"), 0.5, "score"),
            (("clip_predictions", "audio"), prediction([1, 4]), "unmasked mean"),
            (("anomaly", "summary"), "both", "classification"),
        )
        for keys, invalid, message in cases:
            with self.subTest(message=message):
                document = deepcopy(self.public[0])
                parent = document
                for key in keys[:-1]:
                    parent = parent[key]
                parent[keys[-1]] = invalid
                with self.assertRaisesRegex(ValueError, message):
                    validate_clip(document)

    @unittest.skipUnless(shutil.which("ffprobe"), "ffprobe is needed to verify the MP4 fixture")
    def test_demo_media_frame_timestamps_match_both_streams(self):
        video = self.public[0]["video"]
        media = DIRECTORY / "examples" / "public" / video["file_ref"]
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_streams", "-show_frames",
             "-show_entries", "stream=avg_frame_rate,nb_frames,duration:frame=best_effort_timestamp_time",
             "-of", "json", str(media)],
            check=True, capture_output=True, text=True,
        )
        metadata = json.loads(result.stdout)
        rate = video["frame_rate"]
        stream = metadata["streams"][0]
        self.assertEqual(stream["avg_frame_rate"], f"{rate['numerator']}/{rate['denominator']}")
        self.assertEqual(len(metadata["frames"]), video["frame_count"])
        self.assertEqual(Decimal(stream["duration"]) * 1000, video["duration_ms"])
        for modality in MODALITIES:
            for step in self.public[0]["modalities"][modality]["steps"]:
                if step["timing"] is not None:
                    timing = step["timing"]
                    timestamp = metadata["frames"][timing["frame_index"]]["best_effort_timestamp_time"]
                    self.assertEqual(Decimal(timestamp) * 1000, timing["start_ms"])


if __name__ == "__main__":
    unittest.main()
