"""Website: upload images + write a user story -> get a ~30 s video.

Run on a free GPU (Kaggle / Colab):  python app.py
Gradio prints a public https://....gradio.live link you can open from any browser.
"""
import gc
import json
import os
import time

import gradio as gr
import torch

import storyboard
import video

SCENES = int(os.environ.get("SCENES", 6))   # 6 scenes x ~5 s = ~30 s
MAX_IMAGES = 6
_video = {}


def write_storyboard(story):
    """Load the small LLM, plan the scenes, then free its GPU memory for the video model."""
    generate = storyboard.load_llm()
    try:
        return storyboard.plan_scenes(story, SCENES, generate)
    finally:
        del generate
        gc.collect()
        torch.cuda.empty_cache()


def video_model():
    """Load the video model once, on the first request, and keep it on the GPU."""
    if not _video:
        _video["pipes"] = video.load_video_model()
    return _video["pipes"]


def run(files, story, progress=gr.Progress()):
    if not story or not story.strip():
        raise gr.Error("Write a user story first.")
    files = files or []   # images are optional: no images -> video from the story text alone
    if len(files) > MAX_IMAGES:
        raise gr.Error(f"Upload at most {MAX_IMAGES} images.")

    progress(0, desc="Writing the storyboard")
    plan = write_storyboard(story)

    progress(0.05, desc="Loading the video model (first run downloads ~28 GB, ~10-15 min)")
    pipes = video_model()

    out_dir = os.path.join("outputs", time.strftime("%Y%m%d-%H%M%S"))
    path = video.make_story_video(
        pipes, files, plan["scenes"], out_dir,
        on_progress=lambda done, total: progress(
            0.1 + 0.85 * done / total,
            desc=f"Animating scene {done + 1} of {total}" if done < total else "Joining the clips",
        ),
    )
    board = "\n".join(f"{i + 1}. {s}" for i, s in enumerate(plan["scenes"]))
    note = "rule-based fallback" if plan["fallback"] else f"LLM, {plan['attempts']} attempt(s)"
    return path, f"Storyboard ({note}):\n{board}", json.dumps(plan["trace"], indent=2)


with gr.Blocks(title="Story to Video") as demo:
    gr.Markdown(
        "# Story to Video\nWrite a short user story and, optionally, upload 1-6 images. "
        f"An open-source LLM splits the story into {SCENES} scenes and LTX-Video makes a ~5 s clip per scene "
        "(animating your image, or from the text alone if there are no images), joined into one ~30 s video. "
        "Takes roughly 20-40 minutes on a free GPU."
    )
    with gr.Row():
        with gr.Column():
            files = gr.File(label="Images (optional, scene order)", file_count="multiple", file_types=["image"], type="filepath")
            story = gr.Textbox(
                label="User story", lines=6,
                placeholder="As a busy mum, I book a haircut on my phone in 30 seconds, "
                            "walk into a bright salon, get a fresh cut and leave smiling.",
            )
            go = gr.Button("Generate video", variant="primary")
        with gr.Column():
            out_video = gr.Video(label="Result")
            out_board = gr.Textbox(label="Storyboard", lines=8)
            with gr.Accordion("Harness trace", open=False):
                out_trace = gr.Code(language="json")
    go.click(run, [files, story], [out_video, out_board, out_trace])

if __name__ == "__main__":
    demo.queue(default_concurrency_limit=1).launch(share=True)
