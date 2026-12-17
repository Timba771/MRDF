"""Build and check the public, per-clip visualization contract."""

import json
import math
from copy import deepcopy


SCHEMA_VERSION = "1.0.0"
MODALITIES = ("audio", "video")
CLASS_ORDER = ("fake", "real")
THRESHOLD = 0.70
LOGIT_TOLERANCE = 1e-6


def prediction(logits):
    logits = list(logits)
    if len(logits) != 2 or any(type(value) not in (int, float) or not math.isfinite(value) for value in logits):
        raise ValueError("Expected two finite logits in [fake, real] order")
    fake, real = logits
    difference = fake - real
    if difference >= 0:
        score = 1 / (1 + math.exp(-difference))
    else:
        exponential = math.exp(difference)
        score = exponential / (1 + exponential)
    return {"logits": logits, "fake_score": score, "label": "fake" if fake >= real else "real"}


def mean_logits(rows):
    return [math.fsum(row[class_index] / len(rows) for row in rows) for class_index in range(2)]


def demo_step(video, timebase, modality, model_step_index):
    source_step = timebase["crop_start_source_step_index"][modality] + model_step_index
    stride = timebase["step_stride_frames"]
    frame = source_step * stride
    rate = video["frame_rate"]
    numerator_ms = 1000 * rate["denominator"]
    return {
        "source_step_index": source_step,
        "frame_index": frame,
        "start_ms": frame * numerator_ms // rate["numerator"],
        "end_ms": min(video["duration_ms"], (frame + stride) * numerator_ms // rate["numerator"]),
    }


def category(active):
    return {
        (False, False): "none", (True, False): "audio_only",
        (False, True): "video_only", (True, True): "both",
    }[(bool(active.get("audio")), bool(active.get("video")))]


def anomalies(streams, threshold):
    events = {}
    flagged = {}
    for modality in MODALITIES:
        flagged[modality] = False
        for step in streams[modality]["steps"]:
            timing = step["timing"]
            if timing is None:
                continue
            above_threshold = step["fake_score"] >= threshold
            flagged[modality] |= above_threshold
            events.setdefault(timing["end_ms"], {}).setdefault(modality, None)
            events.setdefault(timing["start_ms"], {})[modality] = above_threshold

    active = {}
    intervals = []
    boundaries = sorted(events)
    for start_ms, end_ms in zip(boundaries, boundaries[1:]):
        for modality, state in events[start_ms].items():
            if state is None:
                active.pop(modality, None)
            else:
                active[modality] = state
        interval = {
            "start_ms": start_ms, "end_ms": end_ms,
            "available_modalities": [modality for modality in MODALITIES if modality in active],
            "category": category(active) if active else "unobserved",
        }
        if (intervals and intervals[-1]["category"] == interval["category"]
                and intervals[-1]["available_modalities"] == interval["available_modalities"]):
            intervals[-1]["end_ms"] = end_ms
        else:
            intervals.append(interval)

    return {
        "threshold": threshold,
        "summary": category(flagged),
        "has_simultaneous_anomaly": any(interval["category"] == "both" for interval in intervals),
        "intervals": intervals,
    }


def build_clip(*, scenario_id, video, timebase, provenance, timings, step_logits, clip_logits,
               threshold=THRESHOLD):
    """Use one batch item. Each timing row is supplied explicitly or is None for padding."""
    streams = {}
    for modality in MODALITIES:
        if len(timings[modality]) != len(step_logits[modality]):
            raise ValueError(f"{modality}: timing and logit counts differ")
        steps = []
        for index, (timing, logits) in enumerate(zip(timings[modality], step_logits[modality])):
            result = prediction(logits)
            steps.append({
                "model_step_index": index, "timing": dict(timing) if timing is not None else None,
                "logits": result["logits"],
                "fake_score": result["fake_score"] if timing is not None else None,
            })
        streams[modality] = {
            "valid_mask": [step["timing"] is not None for step in steps], "steps": steps,
        }

    document = {
        "schema_version": SCHEMA_VERSION,
        "scenario_id": scenario_id,
        "video": deepcopy(video),
        "timebase": deepcopy(timebase),
        "provenance": deepcopy(provenance),
        "class_order": list(CLASS_ORDER),
        "modalities": streams,
        "clip_predictions": {name: prediction(clip_logits[name]) for name in (*MODALITIES, "multimodal")},
        "anomaly": anomalies(streams, threshold),
    }
    validate_clip(document)
    return document


def validate_clip(document):
    """Check relationships that JSON Schema cannot express after structural validation."""
    if document["schema_version"] != SCHEMA_VERSION or document["class_order"] != list(CLASS_ORDER):
        raise ValueError("Unsupported schema version or class order")
    video, timebase = document["video"], document["timebase"]
    is_demo = timebase["kind"] == "demo_cfr_grid_v1"
    if is_demo and (not video["frame_rate"] or not timebase["step_stride_frames"]):
        raise ValueError("The demo grid needs a frame rate and frame stride")
    streams = document["modalities"]
    audio_count = len(streams["audio"]["steps"])
    if audio_count == 0 or len(streams["video"]["steps"]) != audio_count:
        raise ValueError("Both modalities must have the same nonzero tensor length")

    clip = document["clip_predictions"]
    for name in (*MODALITIES, "multimodal"):
        if clip[name] != prediction(clip[name]["logits"]):
            raise ValueError(f"{name}: incorrect clip score or label")

    for modality in MODALITIES:
        stream = streams[modality]
        steps = stream["steps"]
        if stream["valid_mask"] != [step["timing"] is not None for step in steps]:
            raise ValueError(f"{modality}: mask does not match timing")

        previous_end = 0
        previous_source_index = -1
        previous_frame_index = -1
        for index, step in enumerate(steps):
            timing = step["timing"]
            expected = prediction(step["logits"])["fake_score"] if timing is not None else None
            if step["model_step_index"] != index or step["fake_score"] != expected:
                raise ValueError(f"{modality}: wrong step index or score")
            if timing is None:
                prediction(step["logits"])
                continue
            start_ms, end_ms = timing["start_ms"], timing["end_ms"]
            source_index, frame_index = timing["source_step_index"], timing["frame_index"]
            if not previous_end <= start_ms < end_ms <= video["duration_ms"]:
                raise ValueError(f"{modality}: overlapping or out-of-range timestamp")
            if source_index <= previous_source_index:
                raise ValueError(f"{modality}: source indices are not increasing")
            if frame_index is not None:
                if (frame_index <= previous_frame_index
                        or (video["frame_count"] is not None and frame_index >= video["frame_count"])):
                    raise ValueError(f"{modality}: invalid frame index")
                previous_frame_index = frame_index
            if is_demo and timing != demo_step(video, timebase, modality, index):
                raise ValueError(f"{modality}: timestamp does not match the demo grid")
            previous_end, previous_source_index = end_ms, source_index

        expected_logits = mean_logits([step["logits"] for step in steps])
        if not all(math.isclose(value, expected, abs_tol=LOGIT_TOLERANCE, rel_tol=1e-5)
                   for value, expected in zip(clip[modality]["logits"], expected_logits)):
            raise ValueError(f"{modality}: clip logits differ from the unmasked mean")

    anomaly = document["anomaly"]
    if not 0 <= anomaly["threshold"] <= 1 or anomaly != anomalies(streams, anomaly["threshold"]):
        raise ValueError("Anomaly threshold, classification or timeline is inconsistent")


def encode_json(document):
    return json.dumps(document, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
