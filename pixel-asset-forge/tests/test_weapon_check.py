"""Checks for tools/weapon_check.py (自己チェック①: 武器と、それを握る手)."""
from __future__ import annotations

import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

from frame_io import serialize_frame  # noqa: E402
from weapon_check import Analysis, check_frame, check_unit, covered, grip_off_centre, main  # noqa: E402

BLADE = {"blade_hi", "blade_base"}
HANDLE = {"weapon_shaft_base"}
SKIN = {"skin_fair_base"}


def blank(size: int = 32):
    return [[None] * size for _ in range(size)]


def put(f, x, y, name):
    if 0 <= x < len(f) and 0 <= y < len(f):
        f[y][x] = name


def spear_v(f, x, top, length, tip_down=False):
    """1px 幅の縦の槍（左右に輪郭）。穂先は3px。"""
    for i in range(length):
        y = top + i
        tip = i >= length - 3 if tip_down else i < 3
        put(f, x, y, "blade_hi" if tip else "weapon_shaft_base")
        put(f, x - 1, y, "contour")
        put(f, x + 1, y, "contour")


def spear_h(f, y, left, length, tip_left=True):
    for i in range(length):
        x = left + i
        tip = i < 3 if tip_left else i >= length - 3
        put(f, x, y, "blade_hi" if tip else "weapon_shaft_base")
        put(f, x, y - 1, "contour")
        put(f, x, y + 1, "contour")


def fist(f, x0, y0, w=2, h=2, ring=True):
    """肌の w x h の拳。ring なら周りを輪郭で囲む（柄の上に描く）。"""
    if ring:
        for y in range(y0 - 1, y0 + h + 1):
            for x in range(x0 - 1, x0 + w + 1):
                put(f, x, y, "contour")
    for y in range(y0, y0 + h):
        for x in range(x0, x0 + w):
            put(f, x, y, "skin_fair_base")


def body(f, x0=14, y0=8, x1=22, y1=30):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(f, x, y, "contour" if x in (x0, x1) or y in (y0, y1) else "clothes_bluegrey_base")


def analyse(f):
    return Analysis(f, BLADE, HANDLE, SKIN)


def standing(grip_y=18, top=6):
    """体の左で縦の槍を握る。穂先が上。"""
    f = blank()
    body(f)
    spear_v(f, 9, top, 25)
    fist(f, 9, grip_y)
    return f


class HandTest(unittest.TestCase):
    def test_gripped_spear_passes(self):
        self.assertEqual(check_frame("down_base", analyse(standing()), set(), set()), [])

    def test_missing_hand_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        self.assertIn("手が無い", " ".join(check_frame("down_base", analyse(f), set(), set())))

    def test_missing_weapon_and_hand_pass_when_parts_check_them(self):
        # 部品で組むユニットは、武器があることを部品のファイルが、手が武器に接することを fist_check が見る（2026-11-04 依頼者）
        f = blank()
        body(f)
        self.assertEqual(check_frame("down_base", analyse(f), set(), set(), presence=False), [])  # 武器が無い
        spear_v(f, 9, 6, 25)
        self.assertEqual(check_frame("down_base", analyse(f), set(), set(), presence=False), [])  # 手が無い

    def test_presence_off_still_checks_the_hand_outline(self):
        f = blank()
        spear_v(f, 9, 6, 25)
        fist(f, 9, 18, ring=False)  # 輪郭の無い拳
        fails = check_frame("down_base", analyse(f), set(), set(), presence=False)
        self.assertTrue(any("手の輪郭" in s for s in fails), fails)

    def test_missing_hand_is_allowed_when_listed_as_hidden(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        self.assertEqual(check_frame("down_base", analyse(f), {"down_base"}, set()), [])

    def test_gap_in_hand_outline_fails(self):
        f = standing()
        put(f, 11, 18, None)  # 拳の右の輪郭が抜けて背景に接する
        fails = check_frame("down_base", analyse(f), set(), set())
        self.assertIn("手の輪郭が途切れている: (10,18)", " ".join(fails))

    def test_hand_may_touch_the_shaft(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 9, 18, ring=False)
        for x, y in ((8, 17), (10, 17), (8, 18), (11, 18), (8, 19), (11, 19), (8, 20), (10, 20)):
            put(f, x, y, "contour")
        self.assertEqual(check_frame("down_base", analyse(f), set(), set()), [])

    def test_one_pixel_hand_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 9, 18, w=1)
        self.assertIn("手が細い（1x2px", " ".join(check_frame("down_base", analyse(f), set(), set())))

    def test_hand_width_is_left_to_the_fist_part_when_asked(self):
        # 拳を部品で描いたユニットでは、手の幅は fist_check が部品の形で見る。組んだコマで拳が体に隠れて
        # 1px 幅だけ見えるのは、承認した重なり順の結果で、拳が細いのではない（2026-10-18）
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 9, 18, w=1)
        self.assertEqual(check_frame("down_base", analyse(f), set(), set(), hand_width=False), [])

    def test_fist_on_the_shaft_beats_a_face_as_near_beside_it(self):
        # 肩幅の狭い体では、柄から顔までと、柄から拳までが同じ 2px になる（女性の敵の down）
        f = blank()
        spear_v(f, 10, 2, 17)  # y2〜18、穂先が上
        fist(f, 9, 18, w=3)  # 輪郭が y17 で柄を切る
        for x in range(12, 20):
            for y in (11, 12):
                put(f, x, y, "skin_fair_base")
        a = analyse(f)
        self.assertIn((10, 18), a.hand)
        self.assertNotIn((12, 11), a.hand)

    def test_two_pixel_fist_on_the_shaft_is_centred_enough(self):
        fails = check_frame("down_base", analyse(standing()), set(), set())  # 肌 x9〜10、柄 x9
        self.assertFalse(any("真ん中" in s for s in fails), fails)

    def test_fist_off_the_middle_of_the_shaft_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 10, 18, w=3)  # 肌 x10〜12、真ん中 x11、柄 x9（斧の down の当たり）
        fails = check_frame("down_atk_hit", analyse(f), set(), set())
        self.assertTrue(any("拳が柄の真ん中に無い" in s for s in fails), fails)

    def test_grip_centre_can_be_left_to_the_parts(self):
        # 部品で組むユニットは grip_centre_check.py が武器と拳の部品だけで見る（2026-11-07 依頼者）
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 10, 18, w=3)
        fails = check_frame("down_atk_hit", analyse(f), set(), set(), grip_centre=False)
        self.assertFalse(any("真ん中" in s for s in fails), fails)

    def test_grip_off_centre_names_the_axis_and_distance(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 10, 18, w=3)  # 肌 x10〜12、真ん中 x11、柄 x9
        self.assertEqual(grip_off_centre(analyse(f)), "拳が柄の真ん中に無い（左右に 2.0px ずれる。柄から離れている）")
        g = blank()
        body(g)
        spear_v(g, 9, 6, 25)
        fist(g, 9, 18)
        self.assertIsNone(grip_off_centre(analyse(g)))

    def test_48_large_fist_off_the_middle_fails(self):
        # 48px の拳は 5x3＝15 画素まである（32px の 12 画素を面積の比 1.5² で 27 に）。黙って飛ばさない
        f = blank(48)
        body(f, 18, 24, 26, 46)
        spear_v(f, 9, 6, 35)
        fist(f, 10, 22, w=5, h=3)  # 肌 x10〜14、真ん中 x12、柄 x9
        fails = check_frame("down_atk_hit", analyse(f), set(), set())
        self.assertTrue(any("拳が柄の真ん中に無い" in s for s in fails), fails)

    def test_fist_apart_from_the_weapon_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 11, 18)  # 肌 x11〜12、柄 x9 から離れている（女性の up の立ち）
        fails = check_frame("up_base", analyse(f), set(), set())
        self.assertTrue(any("拳が柄の真ん中に無い" in s for s in fails), fails)

    def test_face_beside_the_tip_is_not_the_hand(self):
        f = standing()
        fist(f, 12, 7)  # 穂先の横の顔（刃から 2px 以内、柄からは遠い）
        a = analyse(f)
        self.assertEqual(a.hand, {(9, 18), (10, 18), (9, 19), (10, 19)})


class FloatingHandTest(unittest.TestCase):
    ARM = {"clothes_bluegrey_base"}

    def raised(self, sleeve):
        """体の右上で縦の斧を握る。sleeve なら拳の下から体まで袖がある。"""
        f = blank()
        body(f, 10, 14, 19, 30)
        spear_v(f, 23, 2, 14)
        fist(f, 23, 10)
        if sleeve:
            for y in (13, 14):
                for x in range(20, 25):
                    put(f, x, y, "clothes_bluegrey_base")
        return f

    def test_hand_without_arm_fails(self):
        fails = check_frame("left_atk_wind", analyse(self.raised(False)), set(), set(), self.ARM)
        self.assertIn("手が体から浮いている", " ".join(fails))

    def test_hand_with_sleeve_passes(self):
        self.assertEqual(check_frame("left_atk_wind", analyse(self.raised(True)), set(), set(), self.ARM), [])

    def test_arm_connected_diagonally_passes(self):
        f = self.raised(False)
        put(f, 22, 12, "contour")
        put(f, 21, 13, "clothes_bluegrey_base")  # 拳の左下に、斜めに袖が接する
        self.assertEqual(check_frame("left_atk_wind", analyse(f), set(), set(), self.ARM), [])

    def test_one_pixel_sleeve_turned_outline_does_not_float_the_hand(self):
        f = blank()
        body(f, 10, 14, 19, 30)
        spear_v(f, 23, 2, 14)
        fist(f, 23, 10)
        for x in range(20, 23):  # 拳の左から体まで 1px の袖。拳に接する画素は輪郭になっている
            put(f, x, 10, "clothes_bluegrey_base")
            put(f, x, 11, "clothes_bluegrey_base")
        put(f, 22, 10, "contour")
        put(f, 22, 11, "contour")
        fails = check_frame("left_atk_wind", analyse(f), set(), set(), self.ARM)
        self.assertFalse(any("浮いている" in s for s in fails), fails)


class TipDirectionTest(unittest.TestCase):
    def test_tip_toward_facing_passes(self):
        self.assertEqual(check_frame("up_atk_hit", analyse(standing()), set(), {"atk_hit"}), [])

    def test_tip_away_from_facing_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25, tip_down=True)
        fist(f, 9, 18)
        fails = check_frame("up_atk_hit", analyse(f), set(), {"atk_hit"})
        self.assertIn("穂先が向いている側に無い", " ".join(fails))

    def test_only_hit_frames_are_checked(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25, tip_down=True)
        fist(f, 9, 18)
        self.assertEqual(check_frame("up_atk_wind", analyse(f), set(), {"atk_hit"}), [])


class EdgeTest(unittest.TestCase):
    def test_weapon_on_frame_edge_fails(self):
        f = standing(grip_y=12, top=0)
        self.assertIn("コマの端で切れている", " ".join(check_frame("down_base", analyse(f), set(), set())))


    def test_48_edge_is_47(self):
        for x, cut in ((47, True), (31, False)):
            with self.subTest(x=x):
                f = blank(48)
                body(f, 18, 24, 26, 46)
                spear_v(f, x, 10, 25)
                fist(f, x, 22)
                fails = " ".join(check_frame("down_base", analyse(f), set(), set()))
                self.assertEqual("コマの端で切れている" in fails, cut, fails)


class WeaponDetectionTest(unittest.TestCase):
    def test_helmet_in_blade_colour_is_not_the_weapon(self):
        f = standing()
        for x in range(15, 21):
            put(f, x, 3, "blade_base")  # 刃と同じ色の兜（柄とつながらない）
        a = analyse(f)
        self.assertNotIn((15, 3), a.weapon)

    def test_belt_in_handle_colour_is_not_the_weapon(self):
        f = standing()
        for x in range(15, 22):
            put(f, x, 22, "weapon_shaft_base")
        self.assertNotIn((15, 22), analyse(f).weapon)

    def test_ornament_of_grip_colour_is_not_the_grip(self):
        # 柄（weapon_shaft_base）と同じ色見本の帯（belt_strap、種類 ornament）が短剣のすぐ下にある。
        # 武器の色を色の名前で並べた頃は帯の名前も --weapon に入り、帯を柄と読んで拳がずれたと出た（ロランのベルト）。
        # unit_rules.py は --weapon に種類 weapon の名前だけを渡すので、帯は柄にならない（2026-10-30）
        f = blank()
        body(f)
        for i in range(7):  # 縦の短剣。刃 y10〜12、柄 y13〜16（拳が覆う）
            put(f, 9, 10 + i, "blade_hi" if i < 3 else "weapon_shaft_base")
            put(f, 8, 10 + i, "contour")
            put(f, 10, 10 + i, "contour")
        put(f, 9, 9, "contour")
        fist(f, 9, 14)
        for x in range(4, 15):
            put(f, x, 17, "belt_strap")
        grip_only = check_frame("down_base", Analysis(f, BLADE, HANDLE, SKIN), set(), set())
        self.assertFalse(any("拳が柄の真ん中に無い" in s for s in grip_only), grip_only)
        # 帯の名前も柄として渡すと、このコマは落ちる（このテストの絵が、ベルトの取り違えを再現していることの確かめ）。
        # この test 自体は「帯を柄に含めない」作りが無くても通る。本当の守りは
        # test_unit_rules の test_weapon_check_colours_come_from_kinds
        with_belt = check_frame("down_base", Analysis(f, BLADE, HANDLE | {"belt_strap"}, SKIN), set(), set())
        self.assertTrue(any("拳が柄の真ん中に無い" in s for s in with_belt), with_belt)

    def test_shaft_behind_the_body_is_part_of_the_weapon(self):
        f = blank()
        spear_h(f, 17, 1, 25)
        body(f, 8, 8, 18, 30)  # 体が柄の真ん中を隠す
        a = analyse(f)
        self.assertIn((20, 17), a.weapon)
        self.assertIn((2, 17), a.weapon)

    def test_diagonal_handle_is_part_of_the_weapon(self):
        f = blank()
        for x, y in ((6, 6), (7, 6), (6, 7), (7, 7)):
            put(f, x, y, "blade_hi")
        for i in range(5):  # 階段状の斜めの柄（画素どうしは斜めにだけ接する）
            put(f, 8 + i, 8 + i, "weapon_shaft_base")
        fist(f, 13, 13, ring=False)
        a = analyse(f)
        self.assertIn((12, 12), a.weapon)
        self.assertTrue(a.hand)

    def test_head_and_handle_on_both_sides_of_the_fist_are_one_weapon(self):
        f = blank()
        for x in range(5, 8):  # 刃を手前に向けた axe head（拳の左）
            for y in range(14, 18):
                put(f, x, y, "blade_hi")
        fist(f, 8, 15, ring=False)
        for x in range(10, 19):  # 柄（拳の右）。刃とは接しない
            put(f, x, 16, "weapon_shaft_base")
        a = analyse(f)
        self.assertIn((5, 14), a.weapon)
        self.assertIn((18, 16), a.weapon)

    def test_diagonal_shaft_beyond_the_fist_is_part_of_the_weapon(self):
        # 斜め45°の斧（当たり）。拳の輪郭の先にのぞく斜めの柄は、縦の柄の拳の先と同じく武器の長さに数える
        f = blank()
        for x, y in ((6, 6), (7, 6), (6, 7), (7, 7)):
            put(f, x, y, "blade_hi")
        for i in range(10):  # (8,8)〜(17,17) の斜めの柄
            put(f, 8 + i, 8 + i, "weapon_shaft_base")
        fist(f, 12, 12)  # 輪郭が (11,11)〜(14,14) の柄を覆う
        a = analyse(f)
        self.assertIn((16, 16), a.weapon)
        self.assertIn((17, 17), a.weapon)
        self.assertNotIn((17, 17), a.tiny)

    def test_diagonal_piece_off_the_shaft_line_is_not_the_weapon(self):
        f = blank()
        for x, y in ((6, 6), (7, 6), (6, 7), (7, 7)):
            put(f, x, y, "blade_hi")
        for i in range(10):
            put(f, 8 + i, 8 + i, "weapon_shaft_base")
        fist(f, 12, 12)
        put(f, 20, 14, "weapon_shaft_base")  # 柄の斜めの線から外れた、同じ色の斜めの2画素
        put(f, 21, 15, "weapon_shaft_base")
        a = analyse(f)
        self.assertNotIn((20, 14), a.weapon)

    def test_diagonal_piece_on_the_shaft_line_far_from_the_fist_is_not_the_weapon(self):
        f = blank()
        for x, y in ((6, 6), (7, 6), (6, 7), (7, 7)):
            put(f, x, y, "blade_hi")
        for i in range(10):
            put(f, 8 + i, 8 + i, "weapon_shaft_base")
        fist(f, 12, 12)
        put(f, 24, 24, "weapon_shaft_base")  # 柄の斜めの線の上だが、拳から離れた同じ色の2画素
        put(f, 25, 25, "weapon_shaft_base")
        a = analyse(f)
        self.assertNotIn((24, 24), a.weapon)

    def test_one_pixel_pommel_beyond_the_fist_is_tiny(self):
        f = blank()
        spear_v(f, 9, 6, 15)
        fist(f, 9, 18)  # 輪郭が y17〜20 の柄を覆う
        put(f, 9, 21, "weapon_shaft_base")  # 拳の先にのぞく柄頭
        put(f, 9, 26, "weapon_shaft_base")  # 拳から離れた同じ色の1画素（柄頭ではない）
        a = analyse(f)
        self.assertIn((9, 21), a.tiny)
        self.assertIn((9, 21), a.weapon)
        self.assertNotIn((9, 26), a.weapon)


def frames_of(**named):
    return {name: analyse(f) for name, f in named.items()}


class UnitTest(unittest.TestCase):
    def test_same_grip_passes(self):
        frames = frames_of(down_atk_wind=standing(grip_y=17, top=5), down_base=standing())
        fails, _ = check_unit(frames, set(), set(), ["atk_wind", "atk_hit", "base"])
        self.assertEqual(fails, [])

    def test_grip_sliding_along_the_weapon_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 6, 25)
        fist(f, 9, 24)  # 槍は同じ位置のまま、手だけ下へずれる
        frames = frames_of(down_atk_wind=f, down_base=standing())
        fails, _ = check_unit(frames, set(), set(), ["atk_wind", "atk_hit", "base"])
        self.assertIn("握る位置がずれる", " ".join(fails))

    def test_length_change_fails(self):
        f = blank()
        body(f)
        spear_v(f, 9, 10, 17)
        fist(f, 9, 18)
        frames = frames_of(left_base=standing(), left_atk_wind=f)
        fails, _ = check_unit(frames, set(), set(), ["atk_wind", "atk_hit", "base"])
        self.assertIn("武器の長さがそろわない", " ".join(fails))

    def test_depth_direction_skips_grip_and_length(self):
        short = blank()
        body(short)
        spear_v(short, 9, 14, 10)
        fist(short, 9, 18)
        frames = frames_of(down_atk_wind=short, down_base=standing())
        seq = ["atk_wind", "atk_hit", "base"]
        self.assertTrue(check_unit(frames, set(), set(), seq)[0])
        self.assertEqual(check_unit(frames, set(), set(), seq, {"down"})[0], [])


class PartialTest(unittest.TestCase):
    def test_partly_hidden_frame_is_left_out_of_grip_and_length(self):
        short = blank()
        body(short)
        spear_v(short, 9, 14, 10)  # 体に隠れて短く見える
        fist(short, 9, 18)
        frames = frames_of(left_atk_wind=short, left_base=standing())
        seq = ["atk_wind", "atk_hit", "base"]
        self.assertTrue(check_unit(frames, set(), set(), seq)[0])
        self.assertEqual(check_unit(frames, set(), set(), seq, partial={"left_atk_wind"})[0], [])


class CoveredTest(unittest.TestCase):
    """奥の手・腕・武器が、武器を持たせる前のコマ（体・髪・頭）の手前に出ていないか。"""

    def ref(self):
        f = blank()
        body(f, 12, 8, 19, 30)
        for y in range(10, 18):  # 背中に垂れた髪
            for x in range(18, 22):
                put(f, x, y, "hair_smoke_base")
        return f

    HAIR = {"hair_smoke_base"}
    HAND = {"skin_fair_base"}
    ARM = {"clothes_bluegrey_base", "clothes_bluegrey_hi"}

    def check(self, name, final, standing=True):
        return covered(name, final, self.ref(), self.HAIR, self.HAND, self.ARM, standing)

    def test_fist_drawn_over_the_hair_fails_in_every_state(self):
        final = self.ref()
        fist(final, 19, 15)
        for standing in (True, False):
            fails = self.check("left_base", final, standing)
            self.assertEqual(len(fails), 1)
            self.assertIn("left_base", fails[0])

    def test_fist_only_where_nothing_was_drawn_passes(self):
        final = self.ref()
        fist(final, 23, 20)
        self.assertEqual(self.check("left_base", final), [])

    def test_fist_over_the_body_fails_only_when_standing(self):
        final = self.ref()
        fist(final, 14, 22)  # 体の真ん中（髪は無い）
        self.assertEqual(len(self.check("left_base", final)), 1)
        self.assertEqual(self.check("left_atk_wind", final, standing=False), [])  # 攻撃は承認済みの例外が多い

    def test_redrawing_the_hand_and_joining_the_sleeve_pass(self):
        ref = self.ref()
        ref[20][20], ref[20][19], ref[20][21] = "skin_fair_base", "contour", "contour"  # 素体の 1px の手
        final = [row[:] for row in ref]
        final[20][21], final[20][22] = "skin_fair_base", "contour"  # 輪郭だった画素を肌に変えて 2px の拳に描き直す
        final[22][15] = "clothes_bluegrey_hi"  # 体の服（clothes_bluegrey_base）の上に同じ服の色の袖
        self.assertEqual(covered("left_base", final, ref, self.HAIR, self.HAND, self.ARM, True), [])


class MainTest(unittest.TestCase):
    def run_main(self, argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(argv)
        return code, out.getvalue(), err.getvalue()

    ARGS = ["--blade", "blade_hi", "--weapon", "weapon_shaft_base", "--hand", "skin_fair_base"]

    def write(self, d: Path, name: str, f) -> None:
        (d / f"{name}.txt").write_text(serialize_frame(f, "test"), encoding="utf-8")

    def test_good_unit_exits_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.write(Path(tmp), "down_base", standing())
            code, out, _ = self.run_main([tmp, *self.ARGS])
            self.assertEqual(code, 0)
            self.assertIn("ok", out)

    def test_no_hand_width_lets_a_thin_hand_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = blank()
            body(f)
            spear_v(f, 9, 6, 25)
            fist(f, 9, 18, w=1)
            self.write(Path(tmp), "down_base", f)
            self.assertEqual(self.run_main([tmp, *self.ARGS])[0], 1)
            code, out, _ = self.run_main([tmp, *self.ARGS, "--no-hand-width"])
            self.assertEqual(code, 0, out)

    def test_bad_unit_exits_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = blank()
            body(f)
            spear_v(f, 9, 6, 25)
            self.write(Path(tmp), "down_base", f)
            code, _, err = self.run_main([tmp, *self.ARGS])
            self.assertEqual(code, 1)
            self.assertIn("FAIL", err)

    def test_far_hand_over_the_reference_exits_one(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
            plain = blank()
            body(plain)
            self.write(Path(ref), "left_base", plain)
            self.write(Path(ref), "down_base", plain)
            armed = standing()  # 槍と拳が体（x14〜22）に重ならない
            over = [row[:] for row in armed]
            fist(over, 15, 18)  # 拳が体の手前
            self.write(Path(tmp), "left_base", over)
            self.write(Path(tmp), "down_base", over)
            code, _, err = self.run_main([tmp, *self.ARGS, "--ref", ref, "--far", "left"])
            self.assertEqual(code, 1)
            self.assertIn("left_base: 奥の手", err)
            self.assertNotIn("down_base: 奥の手", err)  # down は奥の向きに挙げていない

    def test_far_hand_as_bright_as_the_near_hand_fails(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
            plain = blank()
            body(plain)
            self.write(Path(ref), "left_base", plain)
            self.write(Path(ref), "left_atk_wind", plain)
            self.write(Path(tmp), "left_base", standing())  # 拳の肌は skin_fair_base（明るい）
            self.write(Path(tmp), "left_atk_wind", standing())  # 攻撃のコマは見ない
            code, _, err = self.run_main([tmp, *self.ARGS, "--ref", ref, "--far", "left", "--far-shade", "skin_fair_shadow"])
            self.assertEqual(code, 1)
            self.assertIn("left_base: 奥の手が影の色でない", err)
            self.assertNotIn("left_atk_wind: 奥の手が影の色でない", err)

    def test_far_without_ref_and_missing_ref_frame_exit_two(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
            self.write(Path(tmp), "left_base", standing())
            code, _, err = self.run_main([tmp, *self.ARGS, "--far", "left"])
            self.assertEqual(code, 2)
            self.assertIn("--ref", err)
            code, _, err = self.run_main([tmp, *self.ARGS, "--ref", ref, "--far", "left"])
            self.assertEqual(code, 2)
            self.assertIn("left_base", err)

    def test_a_frame_that_is_not_square_exits_two(self):
        # 幅 48・高さ 32 を行数だけで 32px と決めると、右端の武器を見逃して 0 を返した（CodeRabbit PR 3）
        with tempfile.TemporaryDirectory() as tmp:
            wide = [[None] * 48 for _ in range(32)]
            wide[10][47] = "contour"
            self.write(Path(tmp), "down_base", wide)
            code, _, err = self.run_main([tmp, *self.ARGS])
            self.assertEqual(code, 2)
            self.assertIn("正方形", err)

    def test_a_reference_of_another_size_exits_two(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
            big = blank(48)
            big[10][40] = "contour"
            self.write(Path(ref), "left_base", big)
            self.write(Path(tmp), "left_base", standing())
            code, _, err = self.run_main([tmp, *self.ARGS, "--ref", ref, "--far", "left"])
            self.assertEqual(code, 2)
            self.assertIn("大きさ", err)

    def test_missing_directory_exits_two(self):
        code, _, err = self.run_main(["/nonexistent/unit", *self.ARGS])
        self.assertEqual(code, 2)
        self.assertIn("error", err)

    def test_letter_without_colour_exits_two_with_its_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            text = serialize_frame(standing(), "test").splitlines()
            text[-2] = "x" + text[-2][1:]  # map に無い文字
            (Path(tmp) / "down_base.txt").write_text("\n".join(text) + "\n", encoding="utf-8")
            code, _, err = self.run_main([tmp, *self.ARGS])
            self.assertEqual(code, 2)
            self.assertIn("'x'", err)


if __name__ == "__main__":
    unittest.main()
