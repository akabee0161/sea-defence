"""Checks for tools/compose_page.py (部品の確認ページ)."""
from __future__ import annotations

import contextlib
import io
import json
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from compose_page import main  # noqa: E402
from test_compose import BODY_MAP, PART_MAP, Workspace, grid_text  # noqa: E402


class ComposePageTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()
        root = self.ws.root
        self.ws.write("body.txt", grid_text({(10, 10): "b"}, BODY_MAP))
        self.ws.write("part.txt", grid_text({(11, 10): "h", (10, 10): "h"}, PART_MAP))
        # 組み立てた絵は (10,10)=素体の色、(11,10)=部品の色。今の絵は (11,10) だけ違う
        self.ws.write("against/down_base.txt", grid_text({(10, 10): "b", (11, 10): "b"}, "b=skin_fair_base h=tree_leaf_base"))
        self.out = root / "page.html"

    def tearDown(self):
        self.ws.close()

    def config(self, layer: dict, **top) -> Path:
        root = self.ws.root
        config = {"unit": "t", **top, "frames": {"down_base": {"body": str(root / "body.txt"), "layers": [layer]}}}
        return self.ws.write("compose/t.json", json.dumps(config))

    def run_main(self, path: Path, *extra: str) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            code = main([str(path), str(self.out), "--against", str(self.ws.root / "against"), *extra])
        return code, out.getvalue()

    def test_page_lists_the_frame_hidden_pixels_and_the_difference(self):
        path = self.config({"part": str(self.ws.root / "part.txt"), "z": "back"})
        code, _ = self.run_main(path)
        self.assertEqual(code, 0)
        page = self.out.read_text(encoding="utf-8")
        self.assertIn("down_base", page)
        self.assertIn("隠れている画素 1", page)       # 部品の (10,10) は素体の手前に出られない
        self.assertIn("今の絵と違う画素 1", page)
        self.assertIn("(11,10)", page)

    def test_parts_with_the_same_file_name_in_different_folders_are_told_apart(self):
        # 同名の部品を重ねても、奥の部品の隠れた画素を数える（ラベルがファイル名だけだと、両方とも見えている扱いになる。CodeRabbit PR 3）
        a = self.ws.write("a/p.txt", grid_text({(10, 10): "h"}, PART_MAP))
        b = self.ws.write("b/p.txt", grid_text({(10, 10): "h"}, PART_MAP))
        root = self.ws.root
        config = {"unit": "t", "frames": {"down_base": {"body": str(root / "body.txt"), "layers": [
            {"part": str(a), "z": "front"}, {"part": str(b), "z": "front"}]}}}
        path = self.ws.write("compose/same.json", json.dumps(config))
        code, _ = self.run_main(path)
        self.assertEqual(code, 0)
        # 素体（奥の部品 a の下）と a が、b に隠れる。ラベルがファイル名だけだと a は数えられず 1 件になる
        self.assertEqual(self.out.read_text(encoding="utf-8").count("隠れている画素 1"), 2)

    def test_a_current_frame_of_another_size_is_an_input_error(self):
        # 比べる絵が 48px で素体が 32px だと、画素を 32px の画像へ描くところで IndexError になった（CodeRabbit PR 3）
        self.ws.write("against/down_base.txt", grid_text({(40, 10): "b"}, "b=skin_fair_base", size=48))
        path = self.config({"part": str(self.ws.root / "part.txt"), "z": "back"})
        code, _ = self.run_main(path)
        self.assertEqual(code, 2)

    def test_a_current_frame_with_an_unmapped_character_is_an_input_error(self):
        text = grid_text({(10, 10): "b"}, "b=skin_fair_base").replace("b=skin_fair_base", "x=skin_fair_base")
        self.ws.write("against/down_base.txt", text)
        path = self.config({"part": str(self.ws.root / "part.txt"), "z": "back"})
        code, _ = self.run_main(path)
        self.assertEqual(code, 2)

    def test_open_hand_part_still_makes_the_page(self):
        part = self.ws.write("open.txt", grid_text({(10, 12): "b"}, BODY_MAP))
        path = self.config({"part": str(part), "z": "front", "hand": True})
        code, _ = self.run_main(path)
        self.assertEqual(code, 0)
        page = self.out.read_text(encoding="utf-8")
        self.assertIn("閉じていない拳 1", page)
        self.assertIn("(10,12)", page)

    def test_dirs_filter_without_a_match_is_an_error(self):
        path = self.config({"part": str(self.ws.root / "part.txt"), "z": "back"})
        code, _ = self.run_main(path, "--dirs", "up")
        self.assertEqual(code, 2)

    def test_missing_current_frame_is_shown_as_such(self):
        path = self.config({"part": str(self.ws.root / "part.txt"), "z": "back"})
        (self.ws.root / "against" / "down_base.txt").unlink()
        code, _ = self.run_main(path)
        self.assertEqual(code, 0)
        self.assertIn("今の絵なし", self.out.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
