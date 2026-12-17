"""Compare MRDF-CE fusion configurations on CPU using random weights only."""

import argparse
from contextlib import ExitStack
from copy import deepcopy
from unittest.mock import patch

import numpy as np
import torch

from model import MRDF_CE
from model.avhubert import hubert


SEED = 0
ATOL = 1e-6


def build_model(variant):
    config_class = hubert.AVHubertConfig
    config = config_class() if variant == "corrected" else config_class
    assert config_class.encoder_layers == config.encoder_layers == 12
    assert config.sub_encoder_layers == 0
    assert config.resnet_weights is None
    print(f"config kind: {'class' if config is config_class else 'instance'}")
    print(f"deepcopy(cfg) is cfg: {deepcopy(config) is config}")
    print_config("before", config)

    if variant == "original":
        model = MRDF_CE()
    else:
        # Match the proposed change cfg=AVHubertConfig() for this construction only.
        avhubert_model = hubert.AVHubertModel

        def constructor_with_instance(**kwargs):
            assert kwargs["cfg"] is config_class
            kwargs["cfg"] = config
            return avhubert_model(**kwargs)

        with patch.object(hubert, "AVHubertModel", new=constructor_with_instance):
            model = MRDF_CE()

    print_config("after", config)
    depth = len(model.fusion_encoder_hubert.layers)
    assert config_class.encoder_layers == config.encoder_layers == depth
    assert depth == (0 if variant == "original" else 12)
    assert model.feature_extractor_audio_hubert.encoder is None
    assert model.feature_extractor_video_hubert.encoder is None
    print(f"fusion layers={depth}, audio layers=0, video layers=0")
    return model.to("cpu").eval()


def print_config(phase, config):
    config_class = hubert.AVHubertConfig
    print(
        f"{phase}: class.encoder_layers={config_class.encoder_layers}, "
        f"cfg.encoder_layers={config.encoder_layers}, "
        f"cfg.sub_encoder_layers={config.sub_encoder_layers}, "
        f"fresh_instance.encoder_layers={config_class().encoder_layers}"
    )


def align_shared_weights(corrected_model):
    # The extra layers consume RNG draws. Reuse the seeded reference's shared
    # tensors in memory so the only extra weights are in the transformer layers.
    config_class = hubert.AVHubertConfig
    with torch.random.fork_rng(devices=[]), patch.object(config_class, "encoder_layers", 12):
        torch.manual_seed(SEED)
        reference_state = MRDF_CE().state_dict()

    result = corrected_model.load_state_dict(reference_state, strict=False)
    assert not result.unexpected_keys
    assert result.missing_keys
    layer_prefixes = ("model.encoder.layers.", "fusion_encoder_hubert.layers.")
    assert all(key.startswith(layer_prefixes) for key in result.missing_keys)
    print(f"shared state entries copied: {len(reference_state)}")
    print(f"additional transformer state entries (including aliases): {len(result.missing_keys)}")


def observe(model, video, audio, mask):
    observed = {}

    def capture(name):
        def hook(_module, _inputs, output):
            observed[name] = output

        return hook

    with ExitStack() as stack:
        for name, module in (
            ("audio_features", model.feature_extractor_audio_hubert),
            ("video_features", model.feature_extractor_video_hubert),
            ("audio_projection", model.project_audio),
            ("video_projection", model.project_video),
            ("fusion", model.fusion_encoder_hubert),
        ):
            handle = module.register_forward_hook(capture(name))
            stack.callback(handle.remove)
        outputs = model(video, audio, mask)

    batch_size = video.shape[0]
    assert [tuple(output.shape) for output in outputs] == [
        (batch_size, 2), (batch_size, 768), (batch_size, 768), (batch_size, 2), (batch_size, 2),
    ]
    assert all(torch.isfinite(output).all().item() for output in outputs)
    multimodal_logits, _, _, video_logits, audio_logits = outputs
    fusion_features, _ = observed.pop("fusion")
    assert fusion_features.shape == (batch_size, video.shape[2], 768)
    observed["m_logits"] = multimodal_logits
    observed["audio_logits"] = audio_logits
    observed["video_logits"] = video_logits
    observed["fusion_position0"] = fusion_features[:, 0, :]
    return observed


def perturb_step(video, audio, modality, step):
    if modality == "audio":
        audio = audio.clone()
        audio[:, :, step] += 3.0
    else:
        video = video.clone()
        video[:, :, step] += 3.0
    return video, audio


def max_delta(first, second):
    return (first - second).abs().max().item()


def check_delta(label, delta, expected_change):
    assert (delta > ATOL) == expected_change, (
        f"{label}: expected change={expected_change}, observed max delta={delta:.6e}"
    )


def check_valid_steps(model, variant, video, audio):
    mask = torch.zeros((video.shape[0], video.shape[2]), dtype=torch.bool)
    reference = observe(model, video, audio, mask)
    print("valid step | extractor[0] delta | fusion[0] delta | m_logits delta")
    for modality, step, extractor_changes, convolution_reaches_position0 in (
        ("audio", 2, False, True),
        ("audio", 63, False, True),
        ("audio", 64, False, False),
        ("video", 2, True, True),
        ("video", 3, False, True),
        ("video", 65, False, True),
        ("video", 66, False, False),
    ):
        changed_video, changed_audio = perturb_step(video, audio, modality, step)
        observed = observe(model, changed_video, changed_audio, mask)
        features = f"{modality}_features"
        extractor_delta = max_delta(reference[features][:, :, 0], observed[features][:, :, 0])
        fusion_delta = max_delta(reference["fusion_position0"], observed["fusion_position0"])
        logits_delta = max_delta(reference["m_logits"], observed["m_logits"])
        label = f"{modality} t={step}"
        print(f"{label} | {extractor_delta:.6e} | {fusion_delta:.6e} | {logits_delta:.6e}")
        check_delta(f"{label} extractor", extractor_delta, extractor_changes)
        reaches_position0 = convolution_reaches_position0 or variant == "corrected"
        check_delta(f"{label} fusion", fusion_delta, reaches_position0)
        check_delta(f"{label} m_logits", logits_delta, reaches_position0)


def check_padding(model, video, audio):
    # Use a separate short clip with zero padding in both modalities as the control.
    video = video[:, :, :6].contiguous().clone()
    audio = audio[:, :, :6].contiguous().clone()
    step = video.shape[2] - 1
    video[:, :, step] = 0
    audio[:, :, step] = 0
    mask = torch.zeros((video.shape[0], video.shape[2]), dtype=torch.bool)
    mask[:, step] = True

    padded = observe(model, video, audio, mask)
    unmasked = observe(model, video, audio, torch.zeros_like(mask))
    print("padding probe | audio clip delta | video clip delta | m_logits delta")
    deltas = [
        max_delta(padded[key], unmasked[key])
        for key in ("audio_logits", "video_logits", "m_logits")
    ]
    print("mask flag only | " + " | ".join(f"{delta:.6e}" for delta in deltas))
    check_delta("audio mask flag only", deltas[0], False)
    check_delta("video mask flag only", deltas[1], False)
    check_delta("fusion mask flag only", deltas[2], True)

    for modality, classifier in (("audio", model.audio_classifier), ("video", model.video_classifier)):
        logits_key = f"{modality}_logits"
        projection_key = f"{modality}_projection"
        changed_video, changed_audio = perturb_step(video, audio, modality, step)
        changed = observe(model, changed_video, changed_audio, mask)
        logits_delta = max_delta(padded[logits_key], changed[logits_key])
        fusion_delta = max_delta(padded["m_logits"], changed["m_logits"])
        projection_delta = (padded[projection_key] - changed[projection_key]).abs().amax(dim=-1)
        valid_projection_delta = projection_delta[~mask].max().item()
        changed_valid_steps = ((projection_delta > ATOL) & ~mask).nonzero(as_tuple=True)[1].tolist()
        print(f"{modality} masked value: clip delta={logits_delta:.6e}, "
              f"m_logits delta={fusion_delta:.6e}, valid projection delta={valid_projection_delta:.6e}, "
              f"changed valid steps={changed_valid_steps}")
        check_delta(f"{modality} masked value clip", logits_delta, True)
        check_delta(f"{modality} masked value fusion", fusion_delta, modality == "video")
        assert changed_valid_steps == ([step - 2, step - 1] if modality == "video" else [])

        step_logits = classifier(padded[projection_key])
        all_steps = step_logits.mean(dim=1)
        valid_steps = step_logits.masked_fill(mask.unsqueeze(-1), 0).sum(dim=1)
        valid_steps = valid_steps / (~mask).sum(dim=1, keepdim=True)
        torch.testing.assert_close(all_steps, padded[logits_key], atol=ATOL, rtol=0)
        mean_delta = max_delta(all_steps, valid_steps)
        print(f"{modality} all-step mean vs valid-only mean: delta={mean_delta:.6e}")
        check_delta(f"{modality} mean excluding padding", mean_delta, True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--variant", choices=("original", "corrected"), required=True)
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError("Run without -O so the assertions are active.")

    torch.manual_seed(SEED)
    np.random.seed(SEED)
    torch.set_num_threads(1)
    print(f"Technical test values only | {args.variant} | CPU | PyTorch {torch.__version__} | seed={SEED}")
    model = build_model(args.variant)
    if args.variant == "corrected":
        align_shared_weights(model)

    generator = torch.Generator(device="cpu").manual_seed(1)
    video = torch.randn(1, 3, 68, 16, 16, generator=generator, device="cpu")
    audio = torch.randn(1, 104, 68, generator=generator, device="cpu")
    with torch.no_grad():
        check_valid_steps(model, args.variant, video, audio)
        check_padding(model, video, audio)
    print(f"PASS: {args.variant} initialization, temporal context and padding assertions")


if __name__ == "__main__":
    main()
