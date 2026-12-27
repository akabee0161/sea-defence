"""Checks for tools/toy_check.py（toy 型の大きさ・輪郭・余白）。"""
from __future__ import annotations

import contextlib
import io
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

import toy_check  # noqa: E402
from gridfile import parse  # noqa: E402

FIXTURES = REPO_ROOT / "tests" / "fixtures"


def problems(name: str, open_names: dict[str, str] | None = None) -> list[str]:
    return toy_check.check(parse(FIXTURES / f"{name}.txt"), open_names or {})


def run(*names: str) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        code = toy_check.main([str(FIXTURES / f"{n}.txt") for n in names])
    return code, out.getvalue()


class ToyCheckTest(unittest.TestCase):
    def test_good_grid_passes(self):
        self.assertEqual(problems("toy_ok"), [])
        self.assertEqual(run("toy_ok")[0], 0)

    def test_hole_in_outline_fails_with_its_position(self):
        found = problems("toy_hole")
        self.assertEqual(len(found), 1, found)
        self.assertIn("輪郭に穴", found[0])
        self.assertIn("(1,3)", found[0])

    def test_opaque_pixel_on_the_border_fails(self):
        found = problems("toy_edge")
        self.assertEqual(len(found), 1, found)
        self.assertIn("余白", found[0])

    def test_odd_size_fails(self):
        found = problems("toy_odd")
        self.assertEqual(len(found), 1, found)
        self.assertIn("偶数", found[0])

    def test_other_type_exits_2(self):
        self.assertEqual(run("chest")[0], 2)

    def test_bad_grid_exits_1_and_names_the_file(self):
        code, out = run("toy_ok", "toy_hole")
        self.assertEqual(code, 1)
        self.assertIn("FAIL toy_hole.txt", out)

    def test_listed_name_may_be_open(self):
        self.assertEqual(problems("toy_hole", {"toy_hole": "重ねて使う節"}), [])
        self.assertTrue(problems("toy_hole", {"other": "別の絵"}))

    def test_open_list_needs_a_reason(self):
        with self.assertRaises(toy_check.ToyCheckError):
            toy_check.valid_open_names({"fx": " "})


if __name__ == "__main__":
    unittest.main()
