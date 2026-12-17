"""Read visualization tensors from the normal MRDF-CE forward in eval mode."""

from contextlib import ExitStack

import torch


def read_logits(model, video, audio, fusion_padding_mask):
    """Return the clip and step logits as tensors, with the original five-output forward intact."""
    if model.training:
        raise ValueError("Set MRDF-CE to eval mode before extracting visualization tensors")
    projected = {}

    def capture(modality):
        def hook(_module, _inputs, output):
            projected[modality] = output

        return hook

    with torch.no_grad():
        with ExitStack() as stack:
            for name, projection in (("audio", model.project_audio), ("video", model.project_video)):
                handle = projection.register_forward_hook(capture(name))
                stack.callback(handle.remove)
            multimodal, _, _, video_clip, audio_clip = model(video, audio, fusion_padding_mask)

        step_logits = {
            "audio": model.audio_classifier(projected["audio"]),
            "video": model.video_classifier(projected["video"]),
        }

    return {"multimodal": multimodal, "audio": audio_clip, "video": video_clip}, step_logits
