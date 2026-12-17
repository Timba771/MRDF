"""Generate synthetic visualization fixtures and a separate evaluation file."""

import argparse
import random
import shutil
from pathlib import Path

from .data import MODALITIES, SCHEMA_VERSION, build_clip, demo_step, encode_json, mean_logits


GENERATOR_VERSION = "1.0.0"
DATASET = {"id": "mrdf-demo-scenarios", "version": "1.0.0"}
DEFAULT_SEED = 2602
EXAMPLE_DIR = Path(__file__).parent / "examples"
STEP_COUNT = 28
VALID_STEPS = {"audio": 25, "video": 26}
VIDEO = {
    "id": "demo-timing-fixture",
    "file_ref": "media/demo-timing.mp4",
    "duration_ms": 8000,
    "frame_rate": {"numerator": 25, "denominator": 1},
    "frame_count": 200,
}
TIMEBASE = {
    "kind": "demo_cfr_grid_v1",
    "crop_start_source_step_index": {"audio": 5, "video": 5},
    "step_stride_frames": 5,
}

# Windows are half-open in model-step indices. The fusion margin is chosen
# independently of both auxiliary predictions. Reference labels are private.
SCENARIOS = (
    ("demo-01", (), (), -1.6, ("real", "real")),
    ("demo-02", ((5, 18),), (), 1.8, ("fake", "real")),
    ("demo-03", (), ((10, 14),), -1.4, ("real", "fake")),
    ("demo-04", ((4, 18),), ((10, 24),), 2.0, ("fake", "fake")),
    ("demo-05", ((2, 9),), ((13, 20),), 1.3, ("real", "real")),
)


def logits_from_margin(margin, offset):
    return [round(offset + margin / 2, 6), round(offset - margin / 2, 6)]


def stream_logits(rng, windows, valid_count):
    logits = []
    for step in range(valid_count):
        flagged = any(start <= step < end for start, end in windows)
        margin = (2.6 if flagged else -1.3) + rng.uniform(-0.2, 0.2)
        logits.append(logits_from_margin(margin, rng.uniform(-0.35, 0.35)))
    # These are retained in the unmasked mean, like MRDF's auxiliary outputs.
    return logits + [[0.0, 0.0] for _ in range(STEP_COUNT - valid_count)]


def generate(seed):
    rng = random.Random(seed)
    provenance = {
        "kind": "simulated_study",
        "logit_source": "simulation",
        "dataset": dict(DATASET),
        "generator": {"name": "sprint2.visualization.generate", "version": GENERATOR_VERSION, "seed": seed},
        "fusion_transformer_layers": None,
    }
    public = []
    references = []
    for scenario_id, audio_windows, video_windows, fusion_margin, (audio_truth, video_truth) in SCENARIOS:
        step_logits = {
            "audio": stream_logits(rng, audio_windows, VALID_STEPS["audio"]),
            "video": stream_logits(rng, video_windows, VALID_STEPS["video"]),
        }
        timings = {
            modality: [demo_step(VIDEO, TIMEBASE, modality, index) if index < VALID_STEPS[modality] else None
                       for index in range(STEP_COUNT)]
            for modality in MODALITIES
        }
        clip_logits = {name: mean_logits(step_logits[name]) for name in MODALITIES}
        clip_logits["multimodal"] = logits_from_margin(fusion_margin, rng.uniform(-0.35, 0.35))
        document = build_clip(
            scenario_id=scenario_id, video=VIDEO, timebase=TIMEBASE, provenance=provenance,
            timings=timings, step_logits=step_logits, clip_logits=clip_logits,
        )
        public.append(document)

        multimodal_truth = "fake" if "fake" in (audio_truth, video_truth) else "real"
        shown_label = document["clip_predictions"]["multimodal"]["label"]
        references.append({
            "scenario_id": scenario_id,
            "reference_labels": {"audio": audio_truth, "video": video_truth, "multimodal": multimodal_truth},
            "shown_ai_label": shown_label,
            "recommendation_correct": shown_label == multimodal_truth,
        })

    private = {
        "schema_version": SCHEMA_VERSION,
        "kind": "simulated_study",
        "reference_basis": "synthetic_assignment",
        "dataset": provenance["dataset"],
        "generator": provenance["generator"],
        "items": references,
    }
    return public, private


def write_examples(output_dir, seed):
    public, private = generate(seed)
    public_dir = output_dir / "public"
    private_dir = output_dir / "private"
    media_ref = VIDEO["file_ref"]
    source_media = EXAMPLE_DIR / "public" / media_ref
    output_media = public_dir / media_ref
    if source_media.resolve() != output_media.resolve():
        output_media.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source_media, output_media)
    public_dir.mkdir(parents=True, exist_ok=True)
    private_dir.mkdir(parents=True, exist_ok=True)
    for document in public:
        filename = document["scenario_id"] + ".json"
        (public_dir / filename).write_text(encode_json(document), encoding="utf-8")
    (private_dir / "reliance.json").write_text(encode_json(private), encoding="utf-8")
    return len(public)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--output-dir", type=Path, default=EXAMPLE_DIR)
    args = parser.parse_args()
    count = write_examples(args.output_dir, args.seed)
    print(f"Wrote {count} simulated scenarios and one private evaluation file to {args.output_dir}")


if __name__ == "__main__":
    main()
