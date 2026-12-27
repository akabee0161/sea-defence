"""Checks for tools/still_check.py (3 待機・歩きで動かない所、4 盾)."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from still_check import main  # noqa: E402
from unit_fixture import UnitFixture, box, shield, sword_hand  # noqa: E402


class StillCheckTest(unittest.TestCase):
    def setUp(self):
        self.fx = UnitFixture()
        self.addCleanup(self.fx.close)

    def test_the_default_unit_passes(self):
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)
        self.assertIn("動かない所: ok", out)

    def test_idle2_core_change_fails(self):
        self.fx.frames["down_idle2"]["core"][(15, 10)] = "b"
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_idle2: 芯が base と違う画素 1 件: (15,10)", out)

    def test_idle2_may_fill_where_the_base_fist_skin_was(self):
        # base の拳の手の肌（x=21〜23, y=14〜15）の位置は、拳がどいた胴を埋めてよい
        self.fx.frames["down_idle2"]["core"][(21, 14)] = "c"
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)

    def test_idle2_part_that_does_not_move_fails(self):
        self.fx.checks["parts"]["sword_hand"]["moves"] = False
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_idle2: sword_hand が base と違う（このコマでは動かさない部品）", out)

    def test_walk_upper_body_change_fails_but_legs_pass(self):
        self.fx.frames["down_walk_a"]["core"][(13, 26)] = "b"
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_walk_a: 芯の y<28 が base と違う画素 1 件（y=27 は輪郭が増えた所だけ通す）: (13,26)", out)
        self.assertNotIn("(13,29)", out)  # 既定の脚の動き

    def test_walk_may_add_an_outline_at_y27_over_a_raised_foot(self):
        # 細い脚で足を上げると、脚の幅からはみ出した足の上を閉じる輪郭が y=27 に来る（character-tactics のイネス。2026-10-17 依頼者）
        self.fx.frames["down_walk_a"]["core"][(11, 27)] = "o"
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)

    def test_walk_may_not_change_y27_to_anything_but_outline(self):
        # 許すのは足の上を閉じる輪郭だけ（CodeRabbit の指摘、PR #37）
        self.fx.frames["down_walk_a"]["core"][(13, 27)] = "b"
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_walk_a: 芯の y<28 が base と違う画素 1 件（y=27 は輪郭が増えた所だけ通す）: (13,27)", out)

    def test_walk_may_not_replace_a_y27_pixel_with_outline(self):
        # 通すのは透明だった所に輪郭が増えた所だけ。もとの服の画素を輪郭に置き換えるのは落とす（CodeRabbit の指摘、PR #37）
        self.fx.frames["down_walk_a"]["core"][(13, 27)] = "o"
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("(13,27)", out)

    def test_48_walk_may_move_rows_43_to_46(self):
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        fx.frames["down_walk_a"]["core"][(22, 43)] = "b"
        fx.frames["down_walk_a"]["core"][(19, 42)] = "o"  # base で透明の所に、上げた足の上の輪郭が増えた
        code, out = fx.run(main)
        self.assertEqual(code, 0, out)

    def test_48_walk_upper_body_change_fails(self):
        fx = UnitFixture(size=48)
        self.addCleanup(fx.close)
        fx.frames["down_walk_a"]["core"][(22, 41)] = "b"
        fx.frames["down_walk_a"]["core"][(22, 30)] = "b"
        code, out = fx.run(main)
        self.assertEqual(code, 1, out)
        self.assertIn("FAIL down_walk_a: 芯の y<43 が base と違う画素 2 件（y=42 は輪郭が増えた所だけ通す）: (22,30) (22,41)", out)

    def test_a_fixed_part_missing_from_a_frame_fails(self):
        # 盾の部品がコマごと抜けても、比べる相手が無いので気付けなかった（CodeRabbit の指摘、PR #37）
        del self.fx.frames["down_atk_hit"]["shield"]
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_atk_hit: shield が無い（どのコマでも動かさない部品）", out)

    def test_walk_part_change_fails(self):
        self.fx.frames["down_walk_a"]["sword_hand"] = sword_hand(-1)
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_walk_a: sword_hand が base と違う（このコマでは動かさない部品）", out)

    def test_fixed_part_moved_in_an_attack_fails(self):
        self.fx.frames["down_atk_hit"]["shield"] = box(7, 17, 10, 22, "m")
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_atk_hit: shield が base と違う（どのコマでも動かさない部品）", out)

    def test_a_part_that_must_hold_still_cannot_vanish_from_a_walk(self):
        # 歩きでは上半身と持ち物は base のまま。部品を消して役割も {} にすると、後続の比べから外れて通ってしまう（CodeRabbit PR 3）
        del self.fx.frames["down_walk_a"]["sword"]
        code, out = self.fx.run(main)
        self.assertEqual(code, 1, out)
        self.assertIn("FAIL down_walk_a: sword が無い", out)

    def test_attack_parts_that_are_not_fixed_may_move(self):
        self.fx.frames["down_atk_hit"]["shield"] = box(7, 17, 10, 22, "m")
        self.fx.checks["parts"]["shield"] = {}
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)

    def _keep_walk_legs_still(self):
        """歩きのコマの芯を base と同じにする（飛ぶユニットは歩きでも脚を動かさない）。"""
        for d in ("down", "up"):
            self.fx.frames[f"{d}_walk_a"]["core"] = dict(self.fx.frames[f"{d}_base"]["core"])

    def _lower_idle2_by_one(self):
        """待機の 2 コマ目を、体全体（芯と盾）ごと 1 画素下げる（飛ぶユニットの上下の揺れ）。剣と拳は moves。"""
        for d in ("down", "up"):
            frame = self.fx.frames[f"{d}_idle2"]
            frame["core"] = {(x, y + 1): c for (x, y), c in frame["core"].items()}
            frame["shield"] = {(x, y + 1): c for (x, y), c in frame["shield"].items()}

    def test_without_lift_a_whole_figure_bob_fails(self):
        self._lower_idle2_by_one()
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_idle2: 芯が base と違う画素", out)

    def test_lift_lets_the_whole_figure_bob(self):
        # base を 2 画素、idle2 を 1 画素持ち上げる = idle2 は base より 1 画素下。持ち上げを除けば同じ位置
        self._lower_idle2_by_one()
        self._keep_walk_legs_still()
        self.fx.checks["lift"] = {"base": 2, "idle2": 1, "walk_a": 2, "atk_hit": 2}
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)

    def test_lift_does_not_hide_a_change_of_the_body_itself(self):
        self._lower_idle2_by_one()
        self.fx.frames["down_idle2"]["core"][(15, 12)] = "b"
        self.fx.checks["lift"] = {"base": 2, "idle2": 1, "walk_a": 2, "atk_hit": 2}
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_idle2: 芯が base と違う画素 1 件", out)

    def test_lift_lets_a_moves_part_move_in_a_walk(self):
        # 飛ぶユニットは、moves の部品（翼）を歩きでも動かしてよい
        self._keep_walk_legs_still()
        self.fx.frames["down_walk_a"]["sword_hand"] = sword_hand(-1)
        self.fx.checks["lift"] = {"base": 0}
        code, out = self.fx.run(main)
        self.assertEqual(code, 0, out)

    def test_lift_does_not_let_the_legs_move_in_a_walk(self):
        # 飛ぶユニットは歩かない。非飛行ユニットなら通る脚（13,29）の動きも落とす（CodeRabbit の指摘、PR #76）
        self._keep_walk_legs_still()
        self.fx.frames["down_walk_a"]["core"][(13, 29)] = "b"
        self.fx.checks["lift"] = {"base": 0}
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_walk_a: 芯が base と違う画素 1 件（飛ぶユニットは歩きでも脚を動かさない）: (13,29)", out)

    def test_lift_does_not_let_the_upper_body_move_in_a_walk(self):
        self._keep_walk_legs_still()
        self.fx.frames["down_walk_a"]["core"][(13, 26)] = "b"
        self.fx.checks["lift"] = {"base": 0}
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("(13,26)", out)

    def test_lift_does_not_let_a_part_without_moves_move_in_a_walk(self):
        self.fx.frames["down_walk_a"]["shield"] = box(7, 17, 10, 22, "m")
        self.fx.checks["parts"]["shield"] = {}
        self.fx.checks["lift"] = {"base": 0}
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL down_walk_a: shield が base と違う（このコマでは動かさない部品）", out)

    def test_lift_needs_base(self):
        self.fx.checks["lift"] = {"idle2": 1}
        code, out = self.fx.run(main)
        self.assertEqual(code, 2)
        self.assertIn("lift: base が無い", out)

    def test_lift_rejects_an_unknown_state_and_a_bad_number(self):
        self.fx.checks["lift"] = {"base": 0, "swim": 1}
        code, out = self.fx.run(main)
        self.assertEqual(code, 2)
        self.assertIn("lift.swim: compose に無いコマの状態", out)
        self.fx.checks["lift"] = {"base": -1}
        code, out = self.fx.run(main)
        self.assertEqual(code, 2)
        self.assertIn("lift.base: 0 以上の整数でない", out)

    def test_a_direction_without_base_fails(self):
        for name in ("up_base", "up_idle2", "up_walk_a"):
            del self.fx.frames[name]
        self.fx.frames["up_atk_hit"]["shield"] = shield()
        code, out = self.fx.run(main)
        self.assertEqual(code, 1)
        self.assertIn("FAIL up_atk_hit: 比べる up_base が無い", out)


if __name__ == "__main__":
    unittest.main()
