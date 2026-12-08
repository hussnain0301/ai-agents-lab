"""Harness tests with a fake LLM (no GPU, no downloads):  python -m unittest test_storyboard"""
import json
import unittest

import storyboard

STORY = "A woman books a haircut on her phone. She walks into a bright salon. She leaves smiling."


def fake_llm(*replies):
    calls = []

    def generate(messages):
        calls.append(messages)
        return replies[min(len(calls) - 1, len(replies) - 1)]

    return generate, calls


class StoryboardTest(unittest.TestCase):
    def test_valid_reply_first_time(self):
        gen, calls = fake_llm(json.dumps({"scenes": ["a", "b", "c"]}))
        plan = storyboard.plan_scenes(STORY, 3, gen)
        self.assertEqual(plan["scenes"], ["a", "b", "c"])
        self.assertEqual((plan["attempts"], plan["fallback"]), (1, False))

    def test_repairs_wrong_scene_count(self):
        gen, calls = fake_llm('{"scenes": ["a"]}', 'Sure! {"scenes": ["a", "b", "c"]}')
        plan = storyboard.plan_scenes(STORY, 3, gen)
        self.assertEqual(plan["attempts"], 2)
        self.assertIn("need exactly 3", calls[1][-1]["content"])

    def test_falls_back_after_three_bad_replies(self):
        gen, _ = fake_llm("not json at all")
        plan = storyboard.plan_scenes(STORY, 6, gen)
        self.assertTrue(plan["fallback"])
        self.assertEqual(len(plan["scenes"]), 6)
        self.assertEqual(len(plan["trace"]), storyboard.MAX_ATTEMPTS)

    def test_fallback_keeps_story_order(self):
        scenes = storyboard.fallback_scenes(STORY, 3)
        self.assertIn("books a haircut", scenes[0])
        self.assertIn("leaves smiling", scenes[2])

    def test_rejects_too_long_scene(self):
        with self.assertRaises(ValueError):
            storyboard.parse_scenes(json.dumps({"scenes": ["x" * 500]}), 1)


if __name__ == "__main__":
    unittest.main()
