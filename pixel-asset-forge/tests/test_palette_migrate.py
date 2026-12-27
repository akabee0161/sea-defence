"""Checks for palette_migrate.py (name rewriting of grid ``map`` lines).

    .venv/bin/python -m unittest tests.test_palette_migrate -v
"""
from __future__ import annotations

import contextlib
import io
import json
import string
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

from palette_migrate import MigrateError, main, migrate_text  # noqa: E402

EQUIP = "assets/part/equip/dagger/a.txt"
RULES = [
    {"glob": "assets/part/equip/dagger/*.txt", "from": "stone_hi", "to": "weapon_blade_hi"},
    {"glob": "assets/*", "from": "stone_hi", "to": "other_hi"},
    {"glob": "assets/*", "from": "outline", "to": "line"},
    {"glob": "assets/*", "from": "skin_base", "to": "skin_use"},
]


def grid(map_lines: str, rows: list[str]) -> str:
    return "# type: unit\n# size: 4x2\n" + map_lines + "\n".join(rows) + "\n"


class MigrateTextTest(unittest.TestCase):
    def test_rewrites_map_by_first_matching_rule(self) -> None:
        text = grid("# map: o=outline s=stone_hi\n", ["os..", "..so"])
        out = migrate_text(EQUIP, text, RULES, [])
        self.assertEqual(out, grid("# map: o=line s=weapon_blade_hi\n", ["os..", "..so"]))
        out2 = migrate_text("assets/x/b.txt", text, RULES, [])
        self.assertIn("s=other_hi", out2)

    def test_unmapped_name_is_reported(self) -> None:
        text = grid("# map: o=outline z=mystery\n", ["oz..", "...."])
        with self.assertRaises(MigrateError) as cm:
            migrate_text(EQUIP, text, RULES, [])
        self.assertIn(EQUIP, str(cm.exception))
        self.assertIn("mystery", str(cm.exception))
        self.assertEqual(cm.exception.names, ("mystery",))

    def test_pixel_override_takes_unused_char(self) -> None:
        text = grid("# map: o=outline b=skin_base\n", ["bbb.", "bo.."])
        pixels = [{"file": EQUIP, "points": [[0, 0], [0, 1]], "to": "hair_x"}]
        out = migrate_text(EQUIP, text, RULES, pixels)
        # 'a' is the first lowercase char the file does not use
        self.assertEqual(out, grid("# map: o=line b=skin_use a=hair_x\n", ["abb.", "ao.."]))

    def test_pixel_override_for_other_file_is_ignored(self) -> None:
        text = grid("# map: b=skin_base\n", ["bbb.", "...."])
        pixels = [{"file": "assets/other.txt", "points": [[0, 0]], "to": "hair_x"}]
        out = migrate_text(EQUIP, text, RULES, pixels)
        self.assertEqual(out, grid("# map: b=skin_use\n", ["bbb.", "...."]))

    def test_new_pairs_wrap_at_four_per_line(self) -> None:
        text = grid("# map: b=skin_base c=skin_base d=skin_base e=skin_base\n", ["bcde", "...."])
        pixels = [{"file": EQUIP, "points": [[0, 0]], "to": "hair_x"}]
        out = migrate_text(EQUIP, text, RULES, pixels)
        self.assertIn("e=skin_use\n# map: a=hair_x\n", out)

    def test_pixel_override_runs_out_of_chars(self) -> None:
        letters = string.ascii_lowercase + string.ascii_uppercase + string.digits
        # every usable char appears in a row except none free; 'b' is among them
        rows = [letters[:31] + "." * 1, letters[31:] + "." * (32 - len(letters[31:]))]
        text = "# type: unit\n# size: 32x2\n# map: b=skin_base\n" + "\n".join(rows) + "\n"
        pixels = [{"file": EQUIP, "points": [[1, 0]], "to": "hair_x"}]
        with self.assertRaises(MigrateError):
            migrate_text(EQUIP, text, RULES, pixels)

    def test_pixel_override_point_must_hit_a_pixel(self) -> None:
        text = grid("# map: b=skin_base\n", ["bbb.", "...."])
        pixels = [{"file": EQUIP, "points": [[3, 0]], "to": "hair_x"}]
        with self.assertRaises(MigrateError):
            migrate_text(EQUIP, text, RULES, pixels)

    def test_pixel_override_point_outside_grid(self) -> None:
        text = grid("# map: b=skin_base\n", ["bbb.", "...."])
        pixels = [{"file": EQUIP, "points": [[9, 0]], "to": "hair_x"}]
        with self.assertRaises(MigrateError):
            migrate_text(EQUIP, text, RULES, pixels)

    def test_derived_file_without_map_is_left_alone(self) -> None:
        text = "# from: a.txt\n# transform: mirror_x\n"
        self.assertEqual(migrate_text(EQUIP, text, RULES, []), text)


    def test_point_on_trailing_whitespace_is_not_a_pixel(self) -> None:
        text = grid("# map: b=skin_base\n", ["bbb. ", "...."])
        pixels = [{"file": EQUIP, "points": [[4, 0]], "to": "hair_x"}]
        with self.assertRaises(MigrateError):
            migrate_text(EQUIP, text, RULES, pixels)

    def test_double_override_is_an_error(self) -> None:
        text = grid("# map: b=skin_base\n", ["bbb.", "...."])
        pixels = [
            {"file": EQUIP, "points": [[0, 0]], "to": "hair_x"},
            {"file": EQUIP, "points": [[0, 0]], "to": "hair_y"},
        ]
        with self.assertRaises(MigrateError):
            migrate_text(EQUIP, text, RULES, pixels)


class MainTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)
        self.grid = self.root / "a.txt"
        self.src = grid("# map: o=outline b=skin_base\n", ["ob..", "...."])
        self.grid.write_text(self.src, encoding="utf-8")

    def run_main(self, rules: list[dict], pixels: list[dict] | None = None, *flags: str) -> tuple[int, str]:
        mapping = self.root / "m.json"
        mapping.write_text(json.dumps({"rules": rules, "pixels": pixels or []}), encoding="utf-8")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main([str(mapping), *flags, str(self.grid)])
        return code, out.getvalue()

    ALL = [{"glob": "*", "from": "outline", "to": "line"}, {"glob": "*", "from": "skin_base", "to": "skin_use"}]

    def test_dry_run_writes_nothing(self) -> None:
        code, out = self.run_main(self.ALL)
        self.assertEqual(code, 0)
        self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)
        self.assertNotIn("WRITE", out)

    def test_write_rewrites_and_reports_only_changed(self) -> None:
        code, out = self.run_main(self.ALL, None, "--write")
        self.assertEqual(code, 0)
        self.assertIn("o=line b=skin_use", self.grid.read_text(encoding="utf-8"))
        self.assertIn("WRITE", out)

    def test_unmapped_name_exits_1_and_writes_nothing(self) -> None:
        code, out = self.run_main(self.ALL[:1], None, "--write")
        self.assertEqual(code, 1)
        self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)
        self.assertNotIn("WRITE", out)
        self.assertIn("skin_base (1)", out)

    def test_pixels_file_matching_no_target_exits_1(self) -> None:
        pixels = [{"file": "assets/typo.txt", "points": [[0, 0]], "to": "hair_x"}]
        code, out = self.run_main(self.ALL, pixels, "--write")
        self.assertEqual(code, 1)
        self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)
        self.assertIn("typo.txt", out)

    def test_double_override_exits_1(self) -> None:
        path = self.grid.resolve().as_posix()
        pixels = [
            {"file": path, "points": [[1, 0]], "to": "hair_x"},
            {"file": path, "points": [[1, 0]], "to": "hair_y"},
        ]
        code, _ = self.run_main(self.ALL, pixels, "--write")
        self.assertEqual(code, 1)
        self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)

    def test_override_chars_are_shared_and_used_by_no_target(self) -> None:
        """compose.py は重ねる部品どうしで同じ文字が同じ名前であることを求める。上書きの新しい文字は、
        対象のどのファイルも使っていない文字にし、同じ行き先にはどのファイルでも同じ文字を使う（2026-10-31）。"""
        other = self.root / "b.txt"
        other.write_text(grid("# map: a=outline c=skin_base\n", ["ac..", "...."]), encoding="utf-8")
        a, b = self.grid.resolve().as_posix(), other.resolve().as_posix()
        pixels = [
            {"file": a, "points": [[1, 0]], "to": "hair_x"},
            {"file": b, "points": [[1, 0]], "to": "hair_y"},
            {"file": b, "points": [[0, 0]], "to": "hair_x"},
        ]
        mapping = self.root / "m.json"
        mapping.write_text(json.dumps({"rules": self.ALL, "pixels": pixels}), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            code = main([str(mapping), "--write", str(self.grid), str(other)])
        self.assertEqual(code, 0)
        # 'a'・'b'・'c'・'o' はどこかのファイルが使っているので、使わない
        self.assertEqual(self.grid.read_text(encoding="utf-8"),
                         grid("# map: o=line b=skin_use d=hair_x\n", ["od..", "...."]))
        self.assertEqual(other.read_text(encoding="utf-8"),
                         grid("# map: a=line c=skin_use e=hair_y d=hair_x\n", ["de..", "...."]))

    def test_unused_rule_is_reported_but_not_a_failure(self) -> None:
        rules = self.ALL + [{"glob": "*", "from": "nothing", "to": "x"}]
        code, out = self.run_main(rules)
        self.assertEqual(code, 0)
        self.assertIn("当たらなかった規則", out)

    def test_unreadable_file_is_reported(self) -> None:
        self.grid.write_bytes(b"\xff\xfe# map")
        code, out = self.run_main(self.ALL)
        self.assertEqual(code, 1)
        self.assertIn("a.txt", out)

    def run_with_child(self, child_text: str, pixels: list[dict]) -> tuple[int, str]:
        child = self.root / "child.txt"
        child.write_text(child_text, encoding="utf-8")
        mapping = self.root / "m.json"
        mapping.write_text(json.dumps({"rules": self.ALL, "pixels": pixels}), encoding="utf-8")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main([str(mapping), "--write", str(self.grid), str(child)])
        return code, out.getvalue()

    def override(self) -> list[dict]:
        return [{"file": self.grid.resolve().as_posix(), "points": [[1, 0]], "to": "hair_x"}]

    def test_derived_file_with_its_own_map_of_an_overridden_source_exits_1(self) -> None:
        child = "# from: a.txt\n# transform: mirror_x\n# map: o=outline\n"
        code, out = self.run_with_child(child, self.override())
        self.assertEqual(code, 1)
        self.assertIn("child.txt", out)
        self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)  # nothing is written

    def test_derived_file_without_its_own_map_of_an_overridden_source_is_fine(self) -> None:
        code, _ = self.run_with_child("# from: a.txt\n# transform: mirror_x\n", self.override())
        self.assertEqual(code, 0)

    def test_derived_file_with_its_own_map_of_a_source_without_overrides_is_fine(self) -> None:
        child = "# from: a.txt\n# transform: mirror_x\n# map: o=outline\n"
        code, _ = self.run_with_child(child, [])
        self.assertEqual(code, 0)

    def test_derived_file_with_an_empty_map_inherits_and_is_fine(self) -> None:
        code, _ = self.run_with_child("# from: a.txt\n# transform: mirror_x\n# map:\n", self.override())
        self.assertEqual(code, 0)

    def test_pixels_entry_without_points_does_not_guard_its_derived_files(self) -> None:
        child = "# from: a.txt\n# transform: mirror_x\n# map: o=outline\n"
        pixels = [{"file": self.grid.resolve().as_posix(), "points": [], "to": "hair_x"}]
        code, _ = self.run_with_child(child, pixels)
        self.assertEqual(code, 0)

    def write_mapping(self, rules: list[dict], pixels: list[dict]) -> Path:
        mapping = self.root / "bad.json"
        mapping.write_text(json.dumps({"rules": rules, "pixels": pixels}), encoding="utf-8")
        return mapping

    def test_a_rule_to_that_is_not_a_colour_name_is_refused_before_writing(self) -> None:
        for bad in ("bad name", "", "a=b"):
            with self.subTest(to=bad):
                mapping = self.write_mapping([{"glob": "*", "from": "outline", "to": bad}], [])
                with self.assertRaises(SystemExit) as caught:
                    main([str(mapping), "--write", str(self.grid)])
                self.assertIn("rules[0]", str(caught.exception))
                self.assertEqual(self.grid.read_text(encoding="utf-8"), self.src)

    def test_a_pixels_to_that_is_not_a_colour_name_is_refused(self) -> None:
        pixels = [{"file": "x.txt", "points": [[0, 0]], "to": "bad name"}]
        with self.assertRaises(SystemExit) as caught:
            main([str(self.write_mapping(self.ALL, pixels)), str(self.grid)])
        self.assertIn("pixels[0]", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
