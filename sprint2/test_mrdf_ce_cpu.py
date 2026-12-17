"""Run from the repository root with python -m sprint2.test_mrdf_ce_cpu."""

import random
from contextlib import ExitStack
from itertools import chain

import numpy as np
import torch

from model import MRDF_CE


def check_tensor(name, tensor, expected_shape, dtype=torch.float32):
    shape = list(tensor.shape)
    print(f"{name}: {shape} ({tensor.dtype}, {tensor.device})")
    assert shape == expected_shape, f"{name}: expected {expected_shape}, got {shape}"
    assert tensor.dtype == dtype, f"{name}: expected {dtype}, got {tensor.dtype}"
    assert tensor.device.type == "cpu", f"{name}: expected CPU"
    assert not tensor.requires_grad, f"{name}: unexpectedly requires gradients"
    assert torch.isfinite(tensor).all().item(), f"{name}: contains non-finite values"


def main():
    if not __debug__:
        raise RuntimeError("Run without -O so the tensor assertions are active.")

    seed = 0
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.set_num_threads(1)

    device = torch.device("cpu")
    model = MRDF_CE().to(device).eval()
    assert all(not module.training for module in model.modules())
    assert all(
        tensor.device == device for tensor in chain(model.parameters(), model.buffers())
    )
    print(f"PyTorch {torch.__version__}, device={device}, seed={seed}, eval={not model.training}")
    print(f"fusion_encoder_hubert.layers: {len(model.fusion_encoder_hubert.layers)}")

    batch_size, steps = 2, 4
    video_shape = [batch_size, 3, steps, 100, 100]
    audio_shape = [batch_size, 104, steps]
    video = torch.randn(video_shape, dtype=torch.float32, device=device)
    audio = torch.randn(audio_shape, dtype=torch.float32, device=device)
    padding_mask = torch.zeros(batch_size, steps, dtype=torch.bool, device=device)
    padding_mask[1, -1] = True
    video[1, :, -1] = 0
    audio[1, :, -1] = 0

    check_tensor("video", video, video_shape)
    check_tensor("audio", audio, audio_shape)
    check_tensor("padding_mask", padding_mask, [batch_size, steps], dtype=torch.bool)
    print(f"padding_mask values: {padding_mask.tolist()}")

    projected = {}

    def capture_projection(modality):
        def hook(_module, _inputs, output):
            projected[modality] = output

        return hook

    with torch.no_grad():
        # Capture both projections during the normal forward without replacing their outputs.
        with ExitStack() as hooks:
            for modality, projection in (("audio", model.project_audio), ("video", model.project_video)):
                handle = projection.register_forward_hook(capture_projection(modality))
                hooks.callback(handle.remove)
            outputs = model(video, audio, padding_mask)

        output_shapes = (
            ("m_logits", [batch_size, 2]),
            ("v_cross_embeds", [batch_size, 768]),
            ("a_cross_embeds", [batch_size, 768]),
            ("v_embeds", [batch_size, 2]),
            ("a_embeds", [batch_size, 2]),
        )
        assert isinstance(outputs, tuple) and len(outputs) == len(output_shapes)
        for tensor, (name, shape) in zip(outputs, output_shapes):
            check_tensor(name, tensor, shape)

        assert projected.keys() == {"audio", "video"}
        for modality, classifier, clip_logits in (
            ("audio", model.audio_classifier, outputs[4]),
            ("video", model.video_classifier, outputs[3]),
        ):
            sequence = projected[modality]
            check_tensor(f"project_{modality}", sequence, [batch_size, steps, 768])
            step_logits = classifier(sequence)
            check_tensor(f"{modality}_classifier(sequence)", step_logits, [batch_size, steps, 2])
            # The linear head commutes with the forward's unmasked temporal mean.
            torch.testing.assert_close(step_logits.mean(dim=1), clip_logits, rtol=1e-5, atol=1e-6)
            print(f"{modality}: mean of step logits matches clip logits")

    print("PASS: CPU forward and both sequence classifier checks")


if __name__ == "__main__":
    main()
