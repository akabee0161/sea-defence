"""Checks for tools/unit_rules.py (ユニットの方針の確認をまとめて走らせる入口)."""
from __future__ import annotations

import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import unit_rules  # noqa: E402
from unit_config import UnitConfigError, load_unit_config  # noqa: E402
from unit_fixture import UnitFixture, core  # noqa: E402
from palette import Palette, Use  # noqa: E402
from unit_rules import covered_by, main, plan  # noqa: E402

TALL = 4  # 芯の上端 y=4 → 背丈 27px（height_check が全コマで落ちる）


def small_palette() -> Palette:
    """刃 2つ・柄 1つ・肌 2つ（unit）と、ほかの型・ほかの種類の色を持つ一時パレット。"""
    uses = {}
    for name, kind, type_ in (("b_one", "blade", "unit"), ("b_two", "blade", "unit"), ("w_one", "weapon", "unit"),
                              ("s_one", "skin", "unit"), ("s_two", "skin", "common"), ("s_tile", "skin", "tile"),
                              ("belt", "ornament", "unit")):
        uses[name] = Use(name, "sw", kind, name, type_)
    kinds = {k: k for k in ("blade", "weapon", "skin", "ornament")}
    return Palette({"sw": (0, 0, 0)}, {"sw": "sw"}, kinds, uses)


def exception(check="height_check", frames=("down_base",), what="背丈 27px"):
    return {"check": check, "frames": list(frames), "what": what, "why": "テスト", "approved": "2026-10-16 依頼者"}


class UnitRulesTest(unittest.TestCase):
    def setUp(self):
        self.fx = UnitFixture()
        self.addCleanup(self.fx.close)

    def make_tall(self):
        for layers in self.fx.frames.values():  # 脚（y>=28）は今のまま、上端だけ y=4 へ
            layers["core"] = core(TALL) | {p: ch for p, ch in layers["core"].items() if p[1] >= 28}

    def run_written(self, cfg_path: Path) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = main([str(cfg_path), "--root", str(self.fx.root)])
        return code, out.getvalue()

    def test_the_default_unit_passes_every_check(self):
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)
        for name in ("validate", "compose", "body_check", "hand_mirror", "unit_check", "order_check",
                     "blade_height", "still_check", "height_check", "tip_check", "part_chars", "eye_check",
                     "part_outline", "fist_check", "weapon_mirror", "head_cover_check", "far_fist_check"):
            self.assertIn(f"ok   {name}", out)
        self.assertIn("--   weapon_check: 設定に無いので走らせない", out)

    def test_skipped_tips_are_counted_and_listed(self):
        # tip_check の NOTE（対象外）は終了コードを変えないが、ok の行に件数を添えて場所も出す（最終レビュー Important 1）
        sword = self.fx.frames["down_base"]["sword"]
        for y in range(6, 13):
            for x in range(20, 25):
                sword[(x, y)] = "i"
            sword[(19, y)] = sword[(25, y)] = "o"
        code, out = self.run_written(self.fx.write())
        self.assertNotIn("NG   tip_check", out)  # NOTE は失敗として数えない（終了コードの 1 は part_outline の別の落ち）
        self.assertIn("ok   tip_check（対象外 1 件）", out)
        self.assertIn("       NOTE sword_down_base: sword の先端", out)

    def test_failures_not_in_exceptions_exit_1_and_are_listed(self):
        self.make_tall()
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("NG   height_check: 落ちた 8 件", out)
        self.assertIn("       FAIL down_base: 背丈 27px", out)

    def test_exceptions_pass_matching_lines_and_are_counted(self):
        self.make_tall()
        self.fx.checks["exceptions"] = [exception(frames=[n for n in self.fx.frames])]
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)
        self.assertIn("ok   height_check（例外で通した 8 件）", out)

    def test_a_partial_exception_leaves_the_rest(self):
        self.make_tall()
        self.fx.checks["exceptions"] = [exception(frames=["down_base", "up_base"])]
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("NG   height_check: 落ちた 6 件（例外で通した 2 件）", out)

    def test_an_exception_for_another_check_does_not_apply(self):
        self.make_tall()
        self.fx.checks["exceptions"] = [exception(check="tip_check", frames=list(self.fx.frames))]
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("使われなかった例外: tip_check", out)

    def test_an_unused_exception_is_reported_but_does_not_fail(self):
        self.fx.checks["exceptions"] = [exception()]
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)
        self.assertIn("使われなかった例外: height_check down_base 「背丈 27px」", out)

    def test_compose_differences_count_as_failures(self):
        self.fx.write()
        frame = self.fx.root / "assets/unit/t/down_base.txt"
        frame.write_text(frame.read_text(encoding="utf-8").replace("# map:", "# 手で直した\n# map:", 1),
                         encoding="utf-8")
        code, out = self.run_written(self.fx.root / "checks/t.json")
        self.assertEqual(code, 1)
        self.assertIn("NG   compose: 落ちた 1 件", out)
        self.assertIn("差あり down_base", out)

    def test_exit_1_without_failure_lines_still_fails(self):
        real = unit_rules.run

        def fake(name, argv):
            return (1, "何かがおかしい\n") if name == "tip_check" else real(name, argv)

        with mock.patch.object(unit_rules, "run", fake):
            code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("（tip_check が終了コード 1 を返したが、失敗の行が無い）", out)

    def test_an_unexpected_exception_in_a_tool_exits_2_not_1(self):
        # 道具の想定外の例外は「絵の失敗」（1）でなく、入力の誤り（2）として出す（最終レビュー 2026-10-17）
        def boom(argv):
            raise TypeError("unhashable type: 'list'")

        with mock.patch.object(unit_rules.importlib, "import_module", lambda name: mock.Mock(main=boom)):
            code, out = unit_rules.run("tip_check", [])
        self.assertEqual(code, 2)
        self.assertIn("TypeError", out)

    def test_validate_reasons_are_kept_with_the_failure(self):
        text = "FAIL assets/unit/t/down_base.txt\n       row 3: length 31, expected 32\nok   x\n"
        self.assertEqual(unit_rules.failure_lines("validate", text),
                         ["FAIL assets/unit/t/down_base.txt  row 3: length 31, expected 32"])

    def test_validate_reasons_are_separate_failures(self):
        # 同じグリッドの 2 つの理由は別の失敗。行の長さだけの例外で、未定義文字まで隠さない（CodeRabbit PR 3）
        text = "FAIL a.txt\n       row 3: length 31, expected 32\n       row 4: undefined character 'z'\n"
        lines = unit_rules.failure_lines("validate", text)
        self.assertEqual(lines, ["FAIL a.txt  row 3: length 31, expected 32",
                                 "FAIL a.txt  row 4: undefined character 'z'"])
        length_only = exception(check="validate", frames=["a"], what="length 31")
        self.assertTrue(covered_by(lines[0], length_only))
        self.assertFalse(covered_by(lines[1], length_only))

    def test_a_compose_exception_matches_the_frame_not_the_path(self):
        # ユニット ID が down_base のとき、パスに down_base があっても up_base の差分を通さない（CodeRabbit PR 3）
        line = "差あり up_base（/x/assets/unit/down_base/up_base.txt）"
        self.assertFalse(covered_by(line, exception(check="compose", frames=["down_base"], what="差あり")))
        self.assertTrue(covered_by(line, exception(check="compose", frames=["up_base"], what="差あり")))

    def test_unit_check_open_edge_report_is_shown_without_failing(self):
        real = unit_rules.run
        report = "切れ目（down_walk_a、base から増えた分）: (3,4) (5,6)\n増えた切れ目: 2 件（報告だけ。1件ずつ目で確かめる）\n脚の中心: ok\n"

        def fake(name, argv):
            return (0, report) if name == "unit_check" else real(name, argv)

        with mock.patch.object(unit_rules, "run", fake):
            code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)
        self.assertIn("ok   unit_check", out)
        self.assertIn("切れ目（down_walk_a、base から増えた分）: (3,4) (5,6)", out)

    def test_body_check_looks_only_at_the_cores_that_compose_uses(self):
        # compose が参照しない別の大きさの core_*.txt（下書き）が同じ置き場にあっても、自己チェックを止めない（CodeRabbit PR 3）
        path = self.fx.write()
        draft = self.fx.root / "assets/part/body/t/core_draft.txt"
        rows = ["." * 48] * 48
        draft.write_text("# type: unit\n# size: 48x48\n# light: upper-left\n# bg: transparent\n# map: o=contour\n"
                         + "\n".join(rows) + "\n", encoding="utf-8")
        code, out = self.run_written(path)
        self.assertEqual(code, 0, out)

    def test_a_tool_stopping_on_bad_input_exits_2(self):
        with mock.patch.object(unit_rules, "run", lambda name, argv: (2, "error: 読めない\n")):
            code, out = self.fx.run(main)
        self.assertEqual(code, 2)
        self.assertIn("error validate: 終了コード 2", out)

    def test_a_config_error_exits_2(self):
        self.fx.checks["parts"]["spear"] = {}
        code, out = self.fx.run(main)
        self.assertEqual(code, 2)
        self.assertIn("知らないキー spear", out)

    def test_weapon_check_arguments_come_from_the_config(self):
        self.fx.checks["weapon_check"] = {"partial": ["down_atk_hit", "up_atk_hit"], "depth": ["down"]}
        path = self.fx.write()
        steps = dict(plan(load_unit_config(path, self.fx.root), path, self.fx.root, small_palette()))
        self.assertEqual(steps["weapon_check"], [
            str(self.fx.root / "assets/unit/t"), "--blade", "b_one,b_two", "--weapon", "w_one", "--hand", "s_one,s_two",
            "--depth", "down", "--partial", "down_atk_hit,up_atk_hit", "--no-presence", "--no-hand-width",
            "--no-grip-centre"])

    def test_hidden_frames_are_no_longer_written_in_the_config(self):
        # 武器と手が見えるかは確かめないので、隠れるコマを書く項目は無い（2026-11-04 依頼者）
        self.fx.checks["weapon_check"] = {"hidden": ["down_atk_hit"]}
        path = self.fx.write()
        with self.assertRaises(UnitConfigError) as cm:
            load_unit_config(path, self.fx.root)
        self.assertIn("hidden", str(cm.exception))

    def test_weapon_check_colours_come_from_kinds(self):
        # 刃・柄・手の色は設定に書かず、パレットの種類 blade・weapon・skin（unit と common の用途の色）から読む（2026-10-30）
        self.fx.checks["weapon_check"] = {}
        path = self.fx.write(build=False)
        args = dict(plan(load_unit_config(path, self.fx.root), path, self.fx.root, small_palette()))["weapon_check"]
        value = {args[i]: set(args[i + 1].split(",")) for i in range(1, len(args) - 1) if args[i].startswith("--")}
        self.assertEqual(value["--blade"], {"b_one", "b_two"})
        self.assertEqual(value["--weapon"], {"w_one"})
        self.assertEqual(value["--hand"], {"s_one", "s_two"})

    def test_a_palette_without_blade_or_skin_colours_is_a_config_error(self):
        self.fx.checks["weapon_check"] = {}
        path = self.fx.write(build=False)
        for kind in ("blade", "skin"):
            with self.subTest(kind):
                pal = small_palette()
                uses = {n: u for n, u in pal.uses.items() if u.kind != kind}
                with self.assertRaisesRegex(UnitConfigError, kind):
                    plan(load_unit_config(path, self.fx.root), path, self.fx.root,
                         Palette(pal.swatches, pal.swatch_notes, pal.kinds, uses))

    def test_weapon_check_measures_the_hand_width_when_a_gripping_fist_has_no_sizes(self):
        # 手の幅は、武器を握る拳の部品に fist_sizes があれば fist_check が部品の形で見る（2026-10-18）。
        # 無ければ fist_check は大きさを見ないので、weapon_check が組んだコマで見る
        self.fx.checks["weapon_check"] = {}
        del self.fx.checks["parts"]["sword_hand"]["fist_sizes"]
        self.assertNotIn("--no-hand-width", self.steps()["weapon_check"])

    def test_weapon_check_measures_the_hand_width_when_sizes_are_empty(self):
        self.fx.checks["weapon_check"] = {}
        self.fx.checks["parts"]["sword_hand"]["fist_sizes"] = []  # fist_check も大きさを見ない
        self.assertNotIn("--no-hand-width", self.steps()["weapon_check"])

    def test_weapon_check_measures_the_hand_width_when_a_weapon_has_no_gripping_fist(self):
        # weapon_check は手を色で見つけるので、握る拳の部品が無い武器の手は fist_check が見ない
        self.fx.checks["weapon_check"] = {}
        self.fx.checks["parts"]["sword_hand"] = {"fist": True, "fist_sizes": ["3x2"]}
        self.assertNotIn("--no-hand-width", self.steps()["weapon_check"])

    def test_grip_centre_is_measured_on_the_parts(self):
        # 拳が柄の真ん中かは、武器と拳の部品だけで grip_centre_check が見る（2026-11-07 依頼者）
        self.fx.checks["weapon_check"] = {}
        steps = self.steps()
        self.assertIn("--no-grip-centre", steps["weapon_check"])
        self.assertIn("grip_centre_check", steps)

    def test_weapon_check_measures_the_grip_centre_when_a_weapon_has_no_gripping_fist(self):
        # 握る拳の部品が無い武器は grip_centre_check が見られないので、weapon_check が組んだコマで見る
        self.fx.checks["weapon_check"] = {}
        self.fx.checks["parts"]["sword_hand"] = {"fist": True, "fist_sizes": ["3x2"]}
        self.assertNotIn("--no-grip-centre", self.steps()["weapon_check"])

    def test_weapon_check_measures_the_hand_width_when_any_fist_has_no_sizes(self):
        # 大きさを持たない拳が1つでもあれば渡さない（weapon_check が色で見つける手がどの拳の部品かは決まらない）
        self.fx.checks["weapon_check"] = {}
        self.fx.checks["parts"]["shield"] = {"fist": True}
        self.assertNotIn("--no-hand-width", self.steps()["weapon_check"])


    def steps(self) -> dict:
        path = self.fx.write(build=False)
        return dict(plan(load_unit_config(path, self.fx.root), path, self.fx.root))

    def test_body_check_gets_the_hanging_chars_and_skips_protrusion_for_every_body(self):
        # 「はみ出し」は D の敵の組み直しの後にやめた（2026-11-05。ISSUES.md の決まりどおり、男女どちらにも掛けない）
        steps = self.steps()  # 先に steps() がコマを書く
        cores = sorted(str(p) for p in (self.fx.root / "assets/part/body/t").glob("core_*.txt"))
        self.assertTrue(cores)
        self.assertEqual(steps["body_check"], [*cores, "--no-protrusion"])
        self.fx.checks["head_chars"] = "c"
        self.fx.checks["body"] = "female"
        self.assertEqual(self.steps()["body_check"], [*cores, "--hanging", "c", "--no-protrusion"])

    def test_unit_check_measures_the_legs_on_the_core(self):
        steps = self.steps()
        self.assertEqual(steps["unit_check"], [str(self.fx.root / "assets/unit/t"), "--items", "ikm",
                                               "--core", str(self.fx.root / "assets/part/body/t")])


class CoveredByTest(unittest.TestCase):
    def test_the_frame_name_must_be_before_the_colon(self):
        e = exception(check="weapon_check", frames=["left_base"], what="手が細い")
        self.assertTrue(covered_by("FAIL left_base: 手が細い（1x2px、(21,18) から）", e))
        self.assertFalse(covered_by("FAIL left_idle2: 手が細い（1x2px、(21,16) から）", e))
        self.assertFalse(covered_by("FAIL down: 握る位置がずれる: left_base=3.0", e))

    def test_the_what_must_be_in_the_line(self):
        e = exception(check="weapon_check", frames=["left_base"], what="手が細い（1x2px")
        self.assertFalse(covered_by("FAIL left_base: 手が細い（1x3px、(21,18) から）", e))

    def test_a_validate_path_matches_as_written(self):
        # パスは / と . で語が分かれていたので、そのまま書いた例外が当たらなかった（CodeRabbit の指摘、PR #37）
        e = exception(check="validate", frames=["assets/unit/t/down_base.txt"], what="row 3")
        self.assertTrue(covered_by("FAIL assets/unit/t/down_base.txt  row 3: length 31, expected 32", e))
        self.assertFalse(covered_by("FAIL assets/unit/t/up_base.txt  row 3: length 31, expected 32", e))

    def test_lines_without_a_colon_use_the_whole_line(self):
        e = exception(check="compose", frames=["down_base"], what="差あり")
        self.assertTrue(covered_by("差あり down_base（/x/assets/unit/t/down_base.txt）", e))


if __name__ == "__main__":
    unittest.main()
