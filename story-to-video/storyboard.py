"""User story -> one short video prompt per scene.

A small open-source LLM (Qwen2.5-1.5B-Instruct) writes the scene prompts. The same harness idea as
Day 1 wraps it: ask for JSON, validate, tell the model what was wrong and retry, and fall back to a
rule-based split so the pipeline never stops here.
"""
import json
import re

LLM_ID = "Qwen/Qwen2.5-1.5B-Instruct"
MAX_ATTEMPTS = 3
MAX_PROMPT_CHARS = 400

SYSTEM = (
    "You turn a short user story into prompts for an image-to-video model. "
    "Each prompt describes ONE 5-second shot: who is in it and what they look like, where it happens, "
    "the action, the camera movement and the mood, in one or two plain sentences. "
    "Repeat the same character and setting details in every scene so they stay consistent. "
    'Reply with JSON only, shaped like {"scenes": ["...", "..."]}.'
)


def split_sentences(story):
    parts = re.split(r"(?<=[.!?])\s+|\n+", story.strip())
    return [p.strip() for p in parts if p.strip()]


def fallback_scenes(story, n):
    """Rule-based plan: spread the story's sentences over n scenes."""
    sentences = split_sentences(story) or [story.strip()]
    scenes = []
    for i in range(n):
        start = i * len(sentences) // n
        end = max(start + 1, (i + 1) * len(sentences) // n)
        text = " ".join(sentences[min(start, len(sentences) - 1):end])
        scenes.append(f"{text} Cinematic shot, smooth camera movement, natural light.")
    return scenes


def parse_scenes(text, n):
    """Return a list of n scene prompts, or raise ValueError saying what is wrong."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise ValueError("reply was not a JSON object")
    try:
        data = json.loads(match.group(0))
    except json.JSONDecodeError as err:
        raise ValueError(f"invalid JSON ({err.msg})") from None
    scenes = data.get("scenes") if isinstance(data, dict) else None
    if not isinstance(scenes, list):
        raise ValueError('missing a "scenes" list')
    scenes = [s.strip() for s in scenes if isinstance(s, str) and s.strip()]
    if len(scenes) != n:
        raise ValueError(f"need exactly {n} non-empty scenes, got {len(scenes)}")
    too_long = [i + 1 for i, s in enumerate(scenes) if len(s) > MAX_PROMPT_CHARS]
    if too_long:
        raise ValueError(f"scenes {too_long} are longer than {MAX_PROMPT_CHARS} characters")
    return scenes


def plan_scenes(story, n, generate):
    """generate(messages) -> reply text. Returns {scenes, attempts, fallback, trace}."""
    messages = [
        {"role": "system", "content": SYSTEM},
        {"role": "user", "content": f"Story:\n{story.strip()}\n\nWrite exactly {n} scenes, in story order."},
    ]
    trace = []
    for attempt in range(1, MAX_ATTEMPTS + 1):
        reply = generate(messages)
        try:
            scenes = parse_scenes(reply, n)
            trace.append({"attempt": attempt, "ok": True})
            return {"scenes": scenes, "attempts": attempt, "fallback": False, "trace": trace}
        except ValueError as err:
            trace.append({"attempt": attempt, "ok": False, "error": str(err)})
            messages += [
                {"role": "assistant", "content": reply},
                {"role": "user", "content": f"That was wrong: {err}. Reply again with JSON only."},
            ]
    return {"scenes": fallback_scenes(story, n), "attempts": MAX_ATTEMPTS, "fallback": True, "trace": trace}


def load_llm():
    """Load the local LLM once and return a generate(messages) function."""
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(LLM_ID)
    model = AutoModelForCausalLM.from_pretrained(LLM_ID, torch_dtype=torch.float16, device_map="cuda")

    def generate(messages):
        prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
        with torch.no_grad():
            out = model.generate(**inputs, max_new_tokens=700, do_sample=False)
        return tokenizer.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)

    return generate
