"""Images + scene prompts -> one stitched video.

Each scene is a ~5 s clip from LTX-Video (open-source, Lightricks/LTX-Video): animated from the
scene's image if one was uploaded, otherwise generated from the scene's text alone.
6 scenes x 121 frames at 24 fps = ~30 s. ffmpeg joins the clips.
"""
import os
import subprocess

import torch
from PIL import Image, ImageOps

VIDEO_MODEL_ID = "Lightricks/LTX-Video"
WIDTH, HEIGHT = 704, 480      # both must be divisible by 32
FPS = 24
FRAMES_PER_SCENE = 121        # must be 8k + 1; 121 / 24 fps = ~5 s
STEPS = 30
NEGATIVE = "worst quality, inconsistent motion, blurry, jittery, distorted, watermark, text"


def fit_image(path):
    """Centre-crop and resize an uploaded image to the video size."""
    return ImageOps.fit(Image.open(path).convert("RGB"), (WIDTH, HEIGHT), Image.LANCZOS)


def load_video_model():
    """One LTX-Video model, two modes: image-to-video and text-to-video (same weights, loaded once).

    Free Colab has ~12 GB of normal RAM but a 15 GB GPU. The T5 text encoder alone is ~10 GB in
    float16, so keeping the model in RAM (CPU offload) crashes the machine. Instead the text encoder
    is loaded straight onto the GPU in 8-bit (~5 GB) and everything else lives on the GPU too (~10 GB total).
    """
    from diffusers import LTXImageToVideoPipeline, LTXPipeline
    from transformers import BitsAndBytesConfig, T5EncoderModel

    # T4 / P100 (free Kaggle and Colab GPUs) have no fast bfloat16, so use float16 there.
    major, _ = torch.cuda.get_device_capability()
    dtype = torch.bfloat16 if major >= 8 else torch.float16
    text_encoder = T5EncoderModel.from_pretrained(
        VIDEO_MODEL_ID, subfolder="text_encoder", torch_dtype=dtype,
        quantization_config=BitsAndBytesConfig(load_in_8bit=True), device_map={"": 0},
    )
    from_image = LTXImageToVideoPipeline.from_pretrained(VIDEO_MODEL_ID, text_encoder=text_encoder, torch_dtype=dtype)
    from_image.transformer.to("cuda")
    from_image.vae.to("cuda")
    from_image.vae.enable_tiling()                      # decodes the video in tiles to save memory
    from_text = LTXPipeline(**from_image.components)   # shares the weights, no extra memory
    return {"image": from_image, "text": from_text}


def _pipe(pipes, mode):
    return pipes[mode]


def make_clip(pipes, image, prompt, path, seed):
    """image=None -> the clip is made from the prompt alone."""
    from diffusers.utils import export_to_video

    extra = {"image": image} if image is not None else {}
    frames = _pipe(pipes, "image" if image is not None else "text")(
        **extra,
        prompt=prompt,
        negative_prompt=NEGATIVE,
        width=WIDTH,
        height=HEIGHT,
        num_frames=FRAMES_PER_SCENE,
        num_inference_steps=STEPS,
        generator=torch.Generator("cpu").manual_seed(seed),
    ).frames[0]
    export_to_video(frames, path, fps=FPS)
    return path


def stitch(clip_paths, out_path):
    list_path = out_path + ".txt"
    with open(list_path, "w") as f:
        f.writelines(f"file '{os.path.abspath(p)}'\n" for p in clip_paths)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list_path,
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_path],
        check=True,
    )
    return out_path


def make_story_video(pipes, image_paths, scenes, out_dir, on_progress=lambda done, total: None):
    """Scene i uses image i (images repeat if there are fewer images than scenes).
    With no images, every scene is made from its text prompt alone."""
    os.makedirs(out_dir, exist_ok=True)
    clips = []
    for i, prompt in enumerate(scenes):
        on_progress(i, len(scenes))
        image = fit_image(image_paths[i % len(image_paths)]) if image_paths else None
        clips.append(make_clip(pipes, image, prompt, os.path.join(out_dir, f"scene_{i + 1}.mp4"), seed=42 + i))
    on_progress(len(scenes), len(scenes))
    return stitch(clips, os.path.join(out_dir, "story.mp4"))
