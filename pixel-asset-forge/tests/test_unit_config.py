"""Checks for tools/unit_config.py (ユニットの確認の設定ファイル checks/<ユニット>.json)."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import palette  # noqa: E402
from unit_config import UnitConfigError, load_unit_config, run_check  # noqa: E402
from unit_fixture import UnitFixture, default_frames  # noqa: E402


class LoadTest(unittest.TestCase):
    def setUp(self):
        self.fx = UnitFixture()
        self.addCleanup(self.fx.close)

    def load(self):
        return load_unit_config(self.fx.write(build=False), self.fx.root)

    def assertConfigError(self, text: str):
        with self.assertRaises(UnitConfigError) as caught:
            self.load()
        self.assertIn(text, str(caught.exception))

    def test_the_default_unit_loads_frames_parts_and_orders(self):
        cfg = self.load()
        self.assertEqual(sorted(cfg.frames), ["down_atk_hit", "down_base", "down_idle2", "down_walk_a",
                                              "up_atk_hit", "up_base", "up_idle2", "up_walk_a"])
        frame = cfg.frames["down_idle2"]
        self.assertEqual((frame.direction, frame.state), ("down", "idle2"))
        self.assertEqual(list(frame.parts), ["sword", "sword_hand", "shield"])
        self.assertEqual(cfg.hand, palette.load().names_of_kind("skin", type="unit"))  # 手の色はパレットの種類 skin
        self.assertEqual(cfg.unit_dir, self.fx.root / "assets" / "unit" / "t")

    def test_size_and_scale_come_from_the_core(self):
        self.assertEqual((self.load().size, self.load().scale.foot), (32, 30))
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        cfg = load_unit_config(fx.write(build=False), fx.root)
        self.assertEqual((cfg.size, cfg.scale.foot), (48, 46))

    def test_mixed_sizes_stop(self):
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        fx.frames["up_walk_a"] = default_frames(32)["up_walk_a"]
        fx.frame_size["up_walk_a"] = (32, 32)
        with self.assertRaisesRegex(UnitConfigError, "芯の大きさがそろっていない"):
            load_unit_config(fx.write(build=False), fx.root)

    def test_non_square_stops(self):
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        fx.frame_size = {name: (48, 47) for name in fx.frames}
        with self.assertRaisesRegex(UnitConfigError, "48x47"):
            load_unit_config(fx.write(build=False), fx.root)

    def test_unknown_size_stops(self):
        fx = UnitFixture()
        self.addCleanup(fx.close)
        fx.frame_size = {name: (40, 40) for name in fx.frames}
        with self.assertRaisesRegex(UnitConfigError, "32 か 48"):
            load_unit_config(fx.write(build=False), fx.root)


    def test_fixture_48_passes_unit_rules(self):
        from unit_rules import main as rules_main
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        code, out = fx.run(rules_main)
        self.assertEqual(code, 0, out)

    def test_the_stack_order_names_parts_by_the_file_name_before_the_direction(self):
        cfg = self.load()
        self.assertEqual(cfg.frames["down_base"].order, ["CORE", "sword", "sword_hand", "shield"])

    def test_unknown_top_level_key(self):
        self.fx.checks["colour"] = {}
        self.assertConfigError("知らないキー colour")

    def test_missing_top_level_key(self):
        del self.fx.checks["eyes"]
        self.assertConfigError("キーが無い eyes")

    def test_unit_must_match_compose(self):
        self.fx.checks["unit"] = "u"
        self.assertConfigError("'u'")

    def test_unknown_part(self):
        self.fx.checks["parts"]["spear"] = {}
        self.assertConfigError("知らないキー spear")

    def test_a_part_in_compose_must_be_listed(self):
        del self.fx.checks["parts"]["shield"]
        self.assertConfigError("shield が無い")

    def test_unknown_role_key(self):
        self.fx.checks["parts"]["shield"] = {"fixd": True}
        self.assertConfigError("知らないキー fixd")

    def test_head_is_true_or_false(self):
        self.fx.checks["parts"]["shield"] = {"head": "yes"}
        self.assertConfigError("parts.shield.head: true か false")

    def test_head_cannot_be_a_weapon_or_a_fist(self):
        self.fx.checks["parts"]["sword_hand"]["head"] = True
        self.assertConfigError("head（髪・かぶり物）は weapon・fist と一緒に書けない")

    def test_head_part_cannot_use_keep(self):
        # eye_check は手前の部品で上書きして重ねるので、keep を使うと組んだ絵と違う画素を見る
        self.fx.checks["parts"]["shield"] = {"head": True}
        self.fx.keep["shield"] = ["skin"]
        self.assertConfigError("head の部品に compose の keep は使えない")

    def test_blade_char_not_in_the_part_files(self):
        self.fx.checks["parts"]["sword"]["blade"] = "iz"
        self.assertConfigError("部品のファイルに無い文字 z")

    def test_weapon_needs_a_blade(self):
        del self.fx.checks["parts"]["sword"]["blade"]
        self.assertConfigError("blade")

    def test_grips_must_name_a_part(self):
        self.fx.checks["parts"]["sword_hand"]["grips"] = "spear"
        self.assertConfigError("無い部品 'spear'")

    def test_grips_must_be_a_string(self):
        # リストで書くとトレースバックで落ちていた（最終レビュー 2026-10-17）
        self.fx.checks["parts"]["sword_hand"]["grips"] = ["sword"]
        self.assertConfigError("grips: 部品の名前（文字列）")

    def test_eyes_must_list_every_direction(self):
        # 向きを書き忘れると、その向きの目を黙って見なかった（最終レビュー 2026-10-17）。目の無い向きは null と書く
        del self.fx.checks["eyes"]["up"]
        self.assertConfigError("eyes.up が無い")

    def test_a_character_without_a_map_entry_stops_at_load(self):
        # # map: に無い文字は、単独で走らせる道具が KeyError で落ちる前に、読み込みで止める（CodeRabbit PR 3）
        self.fx.frames["down_idle2"]["core"][(5, 5)] = "z"
        self.assertConfigError("文字 'z'")

    def test_a_fist_layer_missing_from_a_frame_stops(self):
        # 見えない向きにも両手の拳の層を置く決まり（types/unit/SPEC.md）。空の部品でよいが、層は要る（CodeRabbit PR 3）
        del self.fx.frames["up_walk_a"]["sword_hand"]
        self.assertConfigError("up_walk_a")

    def test_a_compose_json_that_is_not_utf8_is_a_config_error(self):
        # checks の JSON が正常でも、参照先の compose の JSON が UTF-8 でないと traceback だった（CodeRabbit PR 3）
        path = self.fx.write(build=False)
        (self.fx.root / "compose/t.json").write_bytes(b'{"unit": "\xff\xfe"}')
        with self.assertRaises(UnitConfigError):
            load_unit_config(path, self.fx.root)

    def test_a_config_that_is_not_utf8_is_a_config_error(self):
        path = self.fx.write(build=False)
        path.write_bytes(b'{"unit": "\xff\xfe"}')
        with self.assertRaises(UnitConfigError) as caught:
            load_unit_config(path, self.fx.root)
        self.assertIn(str(path), str(caught.exception))

    def test_fist_size_must_look_like_3x2(self):
        self.fx.checks["parts"]["sword_hand"]["fist_sizes"] = ["3*2"]
        self.assertConfigError("3x2 の形でない")

    def test_order_with_an_unknown_part(self):
        self.fx.checks["orders"]["down"] = ["CORE", "spear"]
        self.assertConfigError("無い部品 spear")

    def test_order_for_a_direction_without_frames(self):
        self.fx.checks["orders"]["left"] = ["CORE"]
        self.assertConfigError("知らないキー left")

    def test_order_missing_for_a_direction(self):
        del self.fx.checks["orders"]["up"]
        self.assertConfigError("orders.up")

    def test_old_weapon_check_colour_keys_rejected(self):
        # 刃・柄・手の色はパレットの種類から読む（2026-10-30）。古い形の設定を黙って無視しない
        for key in ("blade", "weapon", "hand"):
            with self.subTest(key):
                self.fx.checks["weapon_check"] = {key: ["blade_hi"]}
                self.assertConfigError("色はパレットの種類から読む")

    def test_the_colours_key_is_gone(self):
        # 目の確認は色の見分けで測り、髪・かぶり物は文字で指定する（2026-10-16）
        self.fx.checks["colours"] = {"face": ["skin_fair_base"]}
        self.assertConfigError("知らないキー colours")

    def test_body_is_male_or_female(self):
        self.assertEqual(self.load().body, "male")
        self.fx.checks["body"] = "child"
        self.assertConfigError("body: male か female")

    def test_head_chars_are_core_chars(self):
        self.fx.checks["head_chars"] = "c"
        self.assertEqual(self.load().head_chars, frozenset("c"))

    def test_head_chars_not_in_the_core_files(self):
        self.fx.checks["head_chars"] = "cz"
        self.assertConfigError("芯のファイルに無い文字 z")

    def test_eyes_become_the_eye_pixels(self):
        self.fx.checks["eyes"]["down"] = {"x": [14, 17], "y": [11, 12]}
        cfg = self.load()
        self.assertEqual(cfg.eyes["down"], frozenset({(14, 11), (14, 12), (17, 11), (17, 12)}))
        self.assertIsNone(cfg.eyes["up"])

    def use_eye_part(self) -> None:
        self.fx.maps["eye"] = "o=contour"
        self.fx.frames["down_base"]["eye"] = {(14, 10): "o"}
        self.fx.checks["parts"]["eye"] = {"eye": True}

    def test_eyes_key_with_eye_part_rejected(self):
        # 目の部品があれば目は部品から読むので、設定に目の位置を書かない（2026-10-30）
        self.use_eye_part()
        self.assertConfigError("目の部品（parts の eye）があるので eyes は書けない")

    def test_eye_part_without_eyes_key_loads(self):
        self.use_eye_part()
        del self.fx.checks["eyes"]
        self.assertIsNone(self.load().eyes)

    def test_eye_is_true_or_false_and_not_with_head(self):
        self.use_eye_part()
        del self.fx.checks["eyes"]
        self.fx.checks["parts"]["eye"] = {"eye": "yes"}
        self.assertConfigError("parts.eye.eye: true か false")
        self.fx.checks["parts"]["eye"] = {"eye": True, "head": True}
        self.assertConfigError("eye（目）は head・weapon・fist と一緒に書けない")

    def test_eye_part_cannot_use_keep(self):
        self.use_eye_part()
        del self.fx.checks["eyes"]
        self.fx.keep["eye"] = ["skin"]
        self.assertConfigError("eye の部品に compose の keep は使えない")

    def test_eyes_must_be_columns_and_two_rows(self):
        for value, text in (([11, 12], "オブジェクトでない"), ({"x": [14], "y": [12, 11]}, "eyes.down.y"),
                            ({"x": [], "y": [11, 12]}, "eyes.down.x"), ({"x": [32], "y": [11, 12]}, "eyes.down.x"),
                            ({"x": [14], "y": [11, 12], "z": 1}, "知らないキー z")):
            with self.subTest(value=value):
                self.fx.checks["eyes"]["down"] = value
                self.assertConfigError(text)

    def test_48_eyes_accept_up_to_47(self):
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        fx.checks["eyes"]["down"] = {"x": [40, 47], "y": [20, 47]}
        cfg = load_unit_config(fx.write(build=False), fx.root)
        self.assertIn((47, 47), cfg.eyes["down"])
        fx.checks["eyes"]["down"] = {"x": [48], "y": [20, 21]}
        with self.assertRaisesRegex(UnitConfigError, "0〜47"):
            load_unit_config(fx.write(build=False), fx.root)

    def test_weapon_check_colour_and_frame_names_are_checked(self):
        for extra, text in (({"partial": ["down_atk_wind"]}, "down_atk_wind"), ({"depth": ["side"]}, "side")):
            with self.subTest(text):
                self.fx.checks["weapon_check"] = extra
                self.assertConfigError(text)

    def test_exception_with_an_unknown_check(self):
        self.fx.checks["exceptions"] = [{"check": "order", "frames": ["down_base"], "what": "x", "why": "y",
                                         "approved": "2026-10-16 依頼者"}]
        self.assertConfigError("知らない確認 'order'")

    def test_exception_needs_why_and_approved(self):
        self.fx.checks["exceptions"] = [{"check": "order_check", "frames": ["down_base"], "what": "x"}]
        self.assertConfigError("キーが無い")



class RunCheckTest(unittest.TestCase):
    """確認の道具の共通の main（run_check）。"""

    def setUp(self):
        self.fx = UnitFixture()
        self.addCleanup(self.fx.close)

    def run_check(self, check) -> tuple[int, str]:
        return self.fx.run(lambda argv: run_check(argv, "テスト", check, "テスト: ok"))

    def test_no_failures_exit_0(self):
        code, out = self.run_check(lambda cfg: [])
        self.assertEqual((code, out), (0, "テスト: ok\n"))

    def test_failures_are_printed_one_per_line_and_exit_1(self):
        code, out = self.run_check(lambda cfg: [("down_base", "a"), ("up_base", "b")])
        self.assertEqual((code, out), (1, "FAIL down_base: a\nFAIL up_base: b\n"))

    def test_a_config_error_exits_2(self):
        self.fx.checks["colour"] = {}
        code, out = self.run_check(lambda cfg: [])
        self.assertEqual(code, 2)
        self.assertIn("error: ", out)
        self.assertIn("知らないキー colour", out)


if __name__ == "__main__":
    unittest.main()
