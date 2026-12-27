"""Checks for tools/unit_picker.py (部品の組み合わせを選ぶページ)."""
from __future__ import annotations

import contextlib
import io
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

from unit_picker import (  # noqa: E402
    ALPHABET,
    PickerError,
    build_data,
    combinations,
    load_picker,
    main,
    write_html,
)

DIRS = ("down", "up", "left", "right")
BODY_MAP = "o=contour b=skin_fair_base"
PART_MAP = "o=contour h=clothes_blue_base"


def grid_text(pixels: dict[tuple[int, int], str], maps: str, size: int = 32) -> str:
    rows = [["."] * size for _ in range(size)]
    for (x, y), ch in pixels.items():
        rows[y][x] = ch
    header = f"# type: unit\n# size: {size}x{size}\n# light: upper-left\n# bg: transparent\n"
    return header + f"# map: {maps}\n" + "\n".join("".join(r) for r in rows) + "\n"


class Workspace:
    """A throwaway forge root: a body and parts for every direction, and a picker config."""

    def __init__(self, size: int = 32) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        for d in DIRS:
            self.write(f"body_{d}.txt", grid_text({(10, 10): "b"}, BODY_MAP, size))
            # 頭の案 H1 は (11,10)、H2 は (12,10)。体の画素 (10,10) にも1画素重ねる
            self.write(f"head1_{d}.txt", grid_text({(11, 10): "h", (10, 10): "h"}, PART_MAP, size))
            self.write(f"head2_{d}.txt", grid_text({(12, 10): "h"}, PART_MAP, size))
            self.write(f"knife_{d}.txt", grid_text({(10, 10): "o", (5, 5): "o"}, "o=contour", size))

    def write(self, rel: str, text: str) -> Path:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def config(self, **overrides) -> Path:
        data = {
            "unit": "roran",
            "title": "ロランの組み合わせ",
            "body": "body_{dir}.txt",
            "elements": {
                "head": {"label": "頭", "variants": {
                    "H1": {"label": "丸い", "layers": [{"part": "head1_{dir}.txt", "z": "front"}]},
                    "H2": {"label": "高い", "layers": [{"part": "head2_{dir}.txt"}]},
                }},
                "weapon": {"label": "短剣", "variants": {
                    "D1": {"label": "4px", "layers": [{"part": "knife_{dir}.txt", "z": {"left": "back"}}]},
                    "D2": {"label": "なし", "layers": []},
                    "D3": {"label": "5px", "layers": [{"part": "knife_{dir}.txt", "z": "back"}]},
                }},
            },
            "refs": {"ロラン": "body_{dir}.txt"},
        }
        data.update(overrides)
        return self.write("picker.json", json.dumps(data, ensure_ascii=False))

    def close(self) -> None:
        self._tmp.cleanup()


def pixel(data: dict, key: str, x: int, y: int) -> str | None:
    ch = data["frames"][key][y * 32 + x]
    return None if ch == "." else data["colours"][ALPHABET.index(ch)]


class LoadPickerTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()

    def tearDown(self):
        self.ws.close()

    def test_reads_elements_in_order_with_defaults(self):
        picker = load_picker(self.ws.config(), root=self.ws.root)
        self.assertEqual(list(picker.elements), ["head", "weapon"])
        self.assertEqual(picker.directions, list(DIRS))
        self.assertEqual(picker.default, {"head": "H1", "weapon": "D1"})
        layer = picker.elements["head"].variants["H2"].layers_by_dir["down"][0]
        self.assertEqual(layer.z_for("left"), "front")

    def test_z_can_differ_by_direction(self):
        picker = load_picker(self.ws.config(), root=self.ws.root)
        layer = picker.elements["weapon"].variants["D1"].layers_by_dir["down"][0]
        self.assertEqual((layer.z_for("left"), layer.z_for("down")), ("back", "front"))

    def test_unknown_z_is_an_error(self):
        cfg = self.ws.config(elements={"head": {"label": "頭", "variants": {
            "H1": {"label": "x", "layers": [{"part": "head1_{dir}.txt", "z": "middle"}]}}}})
        with self.assertRaisesRegex(PickerError, "middle"):
            load_picker(cfg, root=self.ws.root)

    def test_unknown_key_is_an_error(self):
        cfg = self.ws.config(elemnts={})
        with self.assertRaisesRegex(PickerError, "elemnts"):
            load_picker(cfg, root=self.ws.root)

    def test_default_must_name_a_variant(self):
        cfg = self.ws.config(default={"head": "H9"})
        with self.assertRaisesRegex(PickerError, "H9"):
            load_picker(cfg, root=self.ws.root)

    def test_matrix_must_name_elements(self):
        cfg = self.ws.config(matrix={"rows": "head", "cols": "hair"})
        with self.assertRaisesRegex(PickerError, "hair"):
            load_picker(cfg, root=self.ws.root)

    def test_matrix_needs_both_rows_and_cols(self):
        cfg = self.ws.config(matrix={"rows": "head"})
        with self.assertRaisesRegex(PickerError, "cols"):
            load_picker(cfg, root=self.ws.root)

    def test_matrix_rows_and_cols_must_differ(self):
        cfg = self.ws.config(matrix={"rows": "head", "cols": "head"})
        with self.assertRaisesRegex(PickerError, "head"):
            load_picker(cfg, root=self.ws.root)

    def test_variant_ids_must_be_unique_across_elements(self):
        cfg = self.ws.config(elements={
            "head": {"label": "頭", "variants": {"A": {"label": "x", "layers": []}}},
            "weapon": {"label": "短剣", "variants": {"A": {"label": "y", "layers": []}}}})
        with self.assertRaisesRegex(PickerError, "'A'"):
            load_picker(cfg, root=self.ws.root)


class CombinationsTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()

    def tearDown(self):
        self.ws.close()

    def test_every_combination_once(self):
        picks = combinations(load_picker(self.ws.config(), root=self.ws.root))
        self.assertEqual(len(picks), 6)
        self.assertIn({"head": "H2", "weapon": "D3"}, picks)

    def test_too_many_combinations_is_an_error(self):
        variants = {f"V{i}": {"label": str(i), "layers": []} for i in range(30)}
        cfg = self.ws.config(elements={
            "a": {"label": "a", "variants": variants},
            "b": {"label": "b", "variants": {f"W{i}": {"label": str(i), "layers": []} for i in range(30)}}})
        with self.assertRaisesRegex(PickerError, "900"):
            combinations(load_picker(cfg, root=self.ws.root))


class BuildDataTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()
        self.data = build_data(load_picker(self.ws.config(), root=self.ws.root))

    def tearDown(self):
        self.ws.close()

    def test_front_part_paints_over_the_body(self):
        self.assertEqual(pixel(self.data, "H1-D2|down", 10, 10), "#4a5588")  # clothes_blue_base
        self.assertEqual(pixel(self.data, "H1-D2|down", 11, 10), "#4a5588")

    def test_back_part_is_hidden_by_the_body(self):
        self.assertEqual(pixel(self.data, "H2-D3|down", 10, 10), "#f0c49a")  # skin_fair_base
        self.assertEqual(pixel(self.data, "H2-D3|down", 5, 5), "#1a1228")    # contour, where the body is clear

    def test_z_by_direction_is_used(self):
        self.assertEqual(pixel(self.data, "H2-D1|down", 10, 10), "#1a1228")  # front in down
        self.assertEqual(pixel(self.data, "H2-D1|left", 10, 10), "#f0c49a")  # back in left

    def test_every_combination_and_direction_has_a_frame(self):
        self.assertEqual(len(self.data["frames"]), 6 * 4)
        self.assertTrue(all(len(f) == 32 * 32 for f in self.data["frames"].values()))

    def test_parts_are_also_shown_alone(self):
        self.assertEqual(pixel({"frames": self.data["parts"], "colours": self.data["colours"]},
                               "H1|down", 11, 10), "#4a5588")
        self.assertIsNone(pixel({"frames": self.data["parts"], "colours": self.data["colours"]},
                                "H2|down", 10, 10))

    def test_refs_are_rendered_per_direction(self):
        self.assertIn("ロラン|up", self.data["refs"])

    def test_letter_clash_names_the_combination(self):
        self.ws.write("knife_down.txt", grid_text({(5, 5): "b"}, "b=clothes_blue_base"))
        with self.assertRaisesRegex(PickerError, r"H1-D1.*down"):
            build_data(load_picker(self.ws.config(), root=self.ws.root))


class Size48Test(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace(48)
        self.addCleanup(self.ws.close)

    def test_48_size(self):
        data = build_data(load_picker(self.ws.config(), root=self.ws.root))
        self.assertEqual(data["size"], [48, 48])
        self.assertTrue(all(len(f) == 48 * 48 for f in data["frames"].values()))

    def test_a_ref_of_another_size_stops(self):
        for d in DIRS:
            self.ws.write(f"roran_{d}.txt", grid_text({(10, 10): "b"}, BODY_MAP, 32))
        with self.assertRaisesRegex(PickerError, "大きさ"):
            build_data(load_picker(self.ws.config(refs={"ロラン": "roran_{dir}.txt"}), root=self.ws.root))


class WriteHtmlTest(unittest.TestCase):
    def test_page_embeds_the_data(self):
        ws = Workspace()
        try:
            out = write_html(load_picker(ws.config(title="ロラン </script> の組み合わせ"), root=ws.root),
                             ws.root / "build" / "roran.html")
            text = out.read_text(encoding="utf-8")
            self.assertNotIn("__DATA__", text)
            self.assertNotIn("</script> の", text)
            self.assertIn('"H1-D2|down"', text)
        finally:
            ws.close()


class EmbeddedDataEscapeTest(unittest.TestCase):
    def test_an_html_comment_opener_in_a_label_does_not_reach_the_page_raw(self):
        # <!--<script> は HTML パーサーを二重エスケープ状態にして </script> を飲み込む（CodeRabbit PR 3）
        ws = Workspace()
        try:
            out = write_html(load_picker(ws.config(elements={
                "head": {"label": "<!--<script>", "variants": {"H1": {"label": "なし", "layers": []}}},
                "weapon": {"label": "剣", "variants": {"D1": {"label": "なし", "layers": []}}}}), root=ws.root),
                             ws.root / "build" / "roran.html")
            text = out.read_text(encoding="utf-8")
            self.assertNotIn("<!--<script>", text)
        finally:
            ws.close()


class MainTest(unittest.TestCase):
    def run_main(self, argv: list[str]) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_writes_the_page(self):
        ws = Workspace()
        try:
            target = ws.root / "out.html"
            code, out, _ = self.run_main([str(ws.config()), "--root", str(ws.root), "--out", str(target)])
            self.assertEqual(code, 0)
            self.assertTrue(target.exists())
            self.assertIn("6", out)
        finally:
            ws.close()

    def test_missing_config_exits_two(self):
        code, _, err = self.run_main(["/nonexistent/picker.json", "--out", "/tmp/x.html"])
        self.assertEqual(code, 2)
        self.assertIn("error", err)


class PartsAloneTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()

    def tearDown(self):
        self.ws.close()

    def two_part_config(self, ear_map: str) -> Path:
        for d in DIRS:
            self.ws.write(f"hood_{d}.txt", grid_text({(11, 10): "h"}, "h=clothes_blue_base"))
            self.ws.write(f"ear_{d}.txt", grid_text({(12, 10): "h"}, ear_map))
        return self.ws.config(elements={
            "head": {"label": "頭", "variants": {"H1": {"label": "頭巾と耳", "layers": [
                {"part": "hood_{dir}.txt"}, {"part": "ear_{dir}.txt", "z": "back"}]}}},
            "weapon": {"label": "短剣", "variants": {"D2": {"label": "なし", "layers": []}}}})

    def test_two_parts_in_one_variant_are_drawn_together(self):
        data = build_data(load_picker(self.two_part_config("h=clothes_blue_base"), root=self.ws.root))
        alone = {"frames": data["parts"], "colours": data["colours"]}
        self.assertEqual(pixel(alone, "H1|down", 11, 10), "#4a5588")  # clothes_blue_base
        self.assertEqual(pixel(alone, "H1|down", 12, 10), "#4a5588")

    def test_parts_alone_apply_z_like_the_finished_frame(self):
        # 部品だけの絵も z（back は奥）を守る。指定順に上書きすると、奥の部品が手前に出る（CodeRabbit PR 3）
        for d in DIRS:
            self.ws.write(f"hood_{d}.txt", grid_text({(11, 10): "h"}, "h=clothes_blue_base"))
            self.ws.write(f"ear_{d}.txt", grid_text({(11, 10): "o"}, "o=contour"))
        config = self.ws.config(elements={
            "head": {"label": "頭", "variants": {"H1": {"label": "頭巾と耳", "layers": [
                {"part": "hood_{dir}.txt"}, {"part": "ear_{dir}.txt", "z": "back"}]}}},
            "weapon": {"label": "短剣", "variants": {"D2": {"label": "なし", "layers": []}}}})
        data = build_data(load_picker(config, root=self.ws.root))
        alone = {"frames": data["parts"], "colours": data["colours"]}
        self.assertEqual(pixel(alone, "H1|down", 11, 10), "#4a5588")  # 手前の頭巾

    def test_digit_only_names_stop_because_the_page_would_reorder_them(self):
        # JS のオブジェクトは数字だけのキーを数値順に並べるので、Python の記号と食い違う（CodeRabbit PR 3）
        config = self.ws.config(elements={
            "head": {"label": "頭", "variants": {"2": {"label": "b", "layers": []}, "1": {"label": "a", "layers": []}}},
            "weapon": {"label": "剣", "variants": {"D1": {"label": "d", "layers": []}}}})
        with self.assertRaisesRegex(PickerError, "数字だけ"):
            load_picker(config, root=self.ws.root)

    def test_two_combinations_with_the_same_code_stop_the_page(self):
        # (A, B-C) と (A-B, C) はどちらも A-B-C になり、ページが別の選択に同じ画像と記号を出す（CodeRabbit PR 3）
        config = self.ws.config(elements={
            "head": {"label": "頭", "variants": {"A": {"label": "a", "layers": []}, "A-B": {"label": "ab", "layers": []}}},
            "weapon": {"label": "剣", "variants": {"B-C": {"label": "bc", "layers": []}, "C": {"label": "c", "layers": []}}}})
        with self.assertRaisesRegex(PickerError, "A-B-C"):
            build_data(load_picker(config, root=self.ws.root))

    def test_two_parts_giving_one_letter_two_colours_stop_the_page(self):
        # 部品だけの絵は文字で重ねるので、同じ文字に別の色があると後の部品の色になる。
        # その前に組み合わせの組み立て（compose_frame）が止めることを固定しておく
        with self.assertRaisesRegex(PickerError, r"H1-D2 の down.*'h'"):
            build_data(load_picker(self.two_part_config("h=skin_fair_base"), root=self.ws.root))


class KeepTest(unittest.TestCase):
    """拳の部品の keep（compose.py と同じ。拳の輪郭を、握る柄の上には描かない）。"""

    def setUp(self):
        self.ws = Workspace()
        for d in DIRS:
            self.ws.write(f"sword_{d}.txt", grid_text({(10, 10): "j"}, "j=blade_base"))
            self.ws.write(f"fist_{d}.txt", grid_text({(10, 10): "o", (11, 10): "o"}, "o=contour"))

    def tearDown(self):
        self.ws.close()

    def config(self, fist_layer: dict) -> Path:
        return self.ws.config(elements={
            "head": {"label": "頭", "variants": {"H1": {"label": "なし", "layers": []}}},
            "weapon": {"label": "剣", "variants": {"D1": {"label": "剣と拳", "layers": [
                {"part": "sword_{dir}.txt"}, dict(part="fist_{dir}.txt", **fist_layer)]}}}})

    def test_keep_shows_the_blade_under_the_fist_outline(self):
        data = build_data(load_picker(self.config({"keep": ["blade"]}), root=self.ws.root))
        self.assertEqual(pixel(data, "H1-D1|down", 10, 10), "#9fa8b4")  # blade_base（輪郭に隠れない）
        self.assertEqual(pixel(data, "H1-D1|down", 11, 10), "#1a1228")  # 下に刃が無い所は輪郭

    def test_without_keep_the_outline_covers_the_blade(self):
        data = build_data(load_picker(self.config({}), root=self.ws.root))
        self.assertEqual(pixel(data, "H1-D1|down", 10, 10), "#1a1228")

    def test_parts_alone_also_apply_keep(self):
        data = build_data(load_picker(self.config({"keep": ["blade"]}), root=self.ws.root))
        alone = {"frames": data["parts"], "colours": data["colours"]}
        self.assertEqual(pixel(alone, "D1|down", 10, 10), "#9fa8b4")  # 完成のコマと同じく、刃が見える
        self.assertEqual(pixel(alone, "D1|down", 11, 10), "#1a1228")  # 下が刃でない所は輪郭

    def test_parts_alone_without_keep_show_the_outline(self):
        data = build_data(load_picker(self.config({}), root=self.ws.root))
        alone = {"frames": data["parts"], "colours": data["colours"]}
        self.assertEqual(pixel(alone, "D1|down", 10, 10), "#1a1228")

    def test_keep_must_name_colour_kinds(self):
        with self.assertRaisesRegex(PickerError, r"keep.*ぼうぎょ"):
            load_picker(self.config({"keep": ["ぼうぎょ"]}), root=self.ws.root)


class LayersByDirectionTest(unittest.TestCase):
    """layers は向きごとに書ける（盾と拳の重なり順が向きで変わるユニット用）。"""

    def setUp(self):
        self.ws = Workspace()
        for d in DIRS:
            self.ws.write(f"cloth_{d}.txt", grid_text({(10, 10): "h"}, "h=clothes_blue_base"))
            self.ws.write(f"line_{d}.txt", grid_text({(10, 10): "o"}, "o=contour"))

    def tearDown(self):
        self.ws.close()

    def config(self, layers) -> Path:
        return self.ws.config(elements={
            "head": {"label": "頭", "variants": {"H1": {"label": "なし", "layers": []}}},
            "weapon": {"label": "物", "variants": {"D1": {"label": "二つ", "layers": layers}}}})

    def test_each_direction_uses_its_own_order(self):
        cloth, line = {"part": "cloth_{dir}.txt"}, {"part": "line_{dir}.txt"}
        data = build_data(load_picker(self.config({
            "down": [cloth, line], "up": [line, cloth], "left": [cloth, line], "right": [cloth, line]}),
            root=self.ws.root))
        self.assertEqual(pixel(data, "H1-D1|down", 10, 10), "#1a1228")  # 輪郭が上
        self.assertEqual(pixel(data, "H1-D1|up", 10, 10), "#4a5588")    # 服が上

    def test_a_direction_may_have_no_layers(self):
        cloth = {"part": "cloth_{dir}.txt"}
        data = build_data(load_picker(self.config({
            "down": [cloth], "up": [], "left": [], "right": []}), root=self.ws.root))
        self.assertEqual(pixel(data, "H1-D1|down", 10, 10), "#4a5588")
        self.assertEqual(pixel(data, "H1-D1|up", 10, 10), "#f0c49a")  # 素体のまま

    def test_every_direction_must_be_named(self):
        with self.assertRaisesRegex(PickerError, r"layers.*right"):
            load_picker(self.config({"down": [], "up": [], "left": []}), root=self.ws.root)

    def test_unknown_direction_is_an_error(self):
        with self.assertRaisesRegex(PickerError, r"layers.*diagonal"):
            load_picker(self.config({"down": [], "up": [], "left": [], "right": [], "diagonal": []}),
                        root=self.ws.root)


class RefsTest(unittest.TestCase):
    def setUp(self):
        self.ws = Workspace()

    def tearDown(self):
        self.ws.close()

    def test_ref_name_must_not_contain_the_key_separator(self):
        cfg = self.ws.config(refs={"ロラン|旧": "body_{dir}.txt"})
        with self.assertRaisesRegex(PickerError, r"\|"):
            load_picker(cfg, root=self.ws.root)

    def test_ref_name_must_not_be_empty(self):
        cfg = self.ws.config(refs={"": "body_{dir}.txt"})
        with self.assertRaisesRegex(PickerError, "refs"):
            load_picker(cfg, root=self.ws.root)

    def test_ref_path_must_be_a_string(self):
        cfg = self.ws.config(refs={"ロラン": 3})
        with self.assertRaisesRegex(PickerError, "ロラン"):
            load_picker(cfg, root=self.ws.root)


class TemplateTest(unittest.TestCase):
    """ラベルは設定から来るので、HTML として埋め込まず textContent で入れる。"""

    def setUp(self):
        self.text = (REPO_ROOT / "tools" / "unit_picker.html").read_text(encoding="utf-8")

    def test_no_insert_adjacent_html(self):
        self.assertNotIn("insertAdjacentHTML", self.text)

    def test_inner_html_is_only_cleared(self):
        assigned = re.findall(r"innerHTML\s*=\s*([^;]+);", self.text)
        self.assertEqual([a.strip() for a in assigned if a.strip() != '""'], [])


if __name__ == "__main__":
    unittest.main()
