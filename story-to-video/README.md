# story-to-video

Upload a few images and write a user story, and you get back a ~30 second video. Everything runs on
open-source models, on a free cloud GPU (Kaggle or Colab). No paid APIs are used.

```
 images + user story
        |
        v
 1. Storyboard   Qwen2.5-1.5B-Instruct splits the story into 6 scene prompts
                 (harness: JSON -> validate -> repair/retry -> rule-based fallback)
        |
        v
 2. Animate      LTX-Video turns image i + scene prompt i into a ~5 s clip (121 frames, 24 fps)
        |
        v
 3. Stitch       ffmpeg joins the 6 clips -> story.mp4 (~30 s)
        |
        v
 Gradio website shows the video, the storyboard and the harness trace
```

| File | Role |
|---|---|
| [app.py](app.py) | Gradio website: images + story in, video out. `share=True` gives a public link |
| [storyboard.py](storyboard.py) | Story → scene prompts with the LLM, wrapped in the Day 1 harness pattern |
| [video.py](video.py) | LTX-Video image-to-video per scene + ffmpeg stitching |
| [test_storyboard.py](test_storyboard.py) | 5 harness tests with a fake LLM (no GPU needed) |
| [story_to_video.ipynb](story_to_video.ipynb) | Notebook to run it all on Kaggle / Colab |

## Run it (free)

1. Open [kaggle.com](https://www.kaggle.com), then go to **Create → New Notebook → File → Import Notebook**
   and upload `story_to_video.ipynb`.
2. In **Settings**, set **Accelerator** to **GPU T4 x2** and turn **Internet** on (this needs a
   phone-verified account).
3. Click **Run All**. The last cell prints a `https://….gradio.live` link. Open it, upload 1–6 images,
   write a story and click **Generate video**.

On Colab, upload the same notebook and choose **Runtime → Change runtime type → T4 GPU**.

## Limits (it's a demo)

- **Slow:** the first run downloads about 20 GB of models. After that, each 5 s clip takes a few
  minutes on a T4, so a full 30 s video takes roughly 20–40 minutes. For a quick check, run
  `SCENES=2 python app.py`.
- **Free sessions end:** Kaggle gives about 30 GPU hours a week, and the Gradio link only works
  while the notebook is running.
- **Quality:** LTX-Video animates *from* each image (small camera moves, motion of people and
  objects). It won't keep a character perfectly identical across scenes, and it can't add speech or
  music.
