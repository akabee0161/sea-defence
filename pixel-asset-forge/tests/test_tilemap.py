"""Checks for the tile layout tool.

    .venv/bin/python -m unittest discover -s tests
"""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

import tilemap  # noqa: E402
from gridfile import GridError, load_palette  # noqa: E402


def write_layout(text: str) -> Path:
    handle = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    handle.write(text)
    handle.close()
    return Path(handle.name)


class LayoutTest(unittest.TestCase):
    def test_names_become_a_grid(self):
        layout = tilemap.read_layout(write_layout("plain plain\nplain plain\n"))
        self.assertEqual(layout, [["plain", "plain"], ["plain", "plain"]])

    def test_dot_is_an_empty_cell(self):
        layout = tilemap.read_layout(write_layout("plain .\n. plain\n"))
        self.assertEqual(layout, [["plain", None], [None, "plain"]])

    def test_comments_and_blank_lines_are_skipped(self):
        layout = tilemap.read_layout(write_layout("# a map\n\nplain plain\n\n# end\n"))
        self.assertEqual(layout, [["plain", "plain"]])

    def test_ragged_rows_are_rejected(self):
        with self.assertRaises(SystemExit):
            tilemap.read_layout(write_layout("plain plain\nplain\n"))

    def test_an_empty_file_is_rejected(self):
        with self.assertRaises(SystemExit):
            tilemap.read_layout(write_layout("# nothing here\n"))

    def test_the_shipped_example_parses(self):
        layout = tilemap.read_layout(REPO_ROOT / "layouts" / "example.txt")
        self.assertEqual(len(layout), 6)
        self.assertTrue(all(len(row) == 8 for row in layout))


class ComposeTest(unittest.TestCase):
    """タイルは tests/fixtures/ の写し（2026-12-09 に assets/tile/ から写した）を並べる。"""

    FIXTURES = REPO_ROOT / "tests" / "fixtures"

    def setUp(self):
        self.palette = load_palette()

    def test_size_is_tiles_times_grid_times_scale(self):
        sheet = tilemap.compose([["plain"] * 3] * 2, self.palette, scale=4, tile_dir=self.FIXTURES)
        self.assertEqual(sheet.size, (3 * 16 * 4, 2 * 16 * 4))

    def test_empty_cells_stay_transparent(self):
        sheet = tilemap.compose([["plain", None]], self.palette, scale=1, tile_dir=self.FIXTURES)
        self.assertEqual(sheet.size, (32, 16))
        self.assertEqual(sheet.getpixel((24, 8))[3], 0)
        self.assertNotEqual(sheet.getpixel((8, 8))[3], 0)

    def test_a_derived_tile_composes_like_any_other(self):
        sheet = tilemap.compose([["river_nw"]], self.palette, scale=1, tile_dir=self.FIXTURES)
        self.assertEqual(sheet.size, (16, 16))

    def test_names_joined_with_plus_are_stacked_in_one_cell(self):
        below = tilemap.compose([["plain"]], self.palette, scale=1, tile_dir=self.FIXTURES)
        both = tilemap.compose([["plain+toy_ok"]], self.palette, scale=1, tile_dir=self.FIXTURES)
        self.assertEqual(both.size, (16, 16))
        self.assertEqual(both.getpixel((3, 3)), (0xF0, 0x50, 0x4A, 255))   # 手前の絵
        self.assertEqual(both.getpixel((0, 0)), below.getpixel((0, 0)))    # 手前の透明な所は奥の絵が見える

    def test_an_empty_layout_is_rejected(self):
        with self.assertRaises(GridError):
            tilemap.compose([[None, None]], self.palette, scale=1, tile_dir=self.FIXTURES)


class SeamFixtureTest(unittest.TestCase):
    """The bug that motivated this tool. It is here so the fixture cannot be
    deleted by accident, and to pin the fact that the cheap checks miss it."""

    FIXTURE = REPO_ROOT / "tests" / "fixtures" / "river_v_seam_bug.txt"
    FIXED = REPO_ROOT / "tests" / "fixtures" / "river_v_first_version.txt"

    def test_the_broken_tile_still_passes_the_cheap_checks(self):
        from check_colors import inspect
        from gridfile import check, parse

        palette = load_palette()
        grid = parse(self.FIXTURE)
        self.assertEqual(check(grid, palette), [])
        self.assertEqual(inspect(grid, palette), ([], []))

    def test_it_differs_from_the_fixed_tile_only_at_the_edges(self):
        """Both sides are fixtures on purpose.

        This used to compare the broken tile against the live assets/tile/river_v.txt.
        That tile was redrawn when the grassland set gave the river a two-pixel dirt
        bank, and every row started differing - which said nothing about the seam bug.
        """
        from gridfile import parse

        broken = parse(self.FIXTURE).rows
        fixed = parse(self.FIXED).rows
        differing = [y for y, (a, b) in enumerate(zip(broken, fixed)) if a != b]
        self.assertEqual(differing, [0, 15])


class UnplacedTest(unittest.TestCase):
    """新しいセットは全点をレイアウトに置く（CLAUDE.md）。どのレイアウトにも無いタイルを出す。"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.tiles, self.layouts = root / "tile", root / "layouts"
        (self.tiles / "set").mkdir(parents=True)
        self.layouts.mkdir()
        for name in ("plain", "river_v", "set/rock_nw"):
            (self.tiles / f"{name}.txt").write_text("# placeholder\n", encoding="utf-8")
        (self.layouts / "a.txt").write_text("# comment\nplain .\nplain plain\n", encoding="utf-8")

    def test_lists_tiles_in_no_layout(self):
        self.assertEqual(tilemap.unplaced(self.tiles, self.layouts), ["river_v", "set/rock_nw"])

    def test_a_tile_in_any_layout_counts_as_placed(self):
        (self.layouts / "b.txt").write_text("river_v set/rock_nw\n", encoding="utf-8")
        self.assertEqual(tilemap.unplaced(self.tiles, self.layouts), [])

    def test_a_nested_tile_is_named_by_its_path_like_load_tile(self):
        (self.layouts / "b.txt").write_text("river_v rock_nw\n", encoding="utf-8")  # load_tile は tile/rock_nw.txt を探す
        self.assertEqual(tilemap.unplaced(self.tiles, self.layouts), ["set/rock_nw"])

    def test_tiles_stacked_with_plus_count_as_placed(self):
        (self.layouts / "b.txt").write_text("plain+river_v set/rock_nw\n", encoding="utf-8")
        self.assertEqual(tilemap.unplaced(self.tiles, self.layouts), [])

    def test_a_missing_layout_dir_stops_instead_of_listing_every_tile(self):
        with self.assertRaises(SystemExit):
            tilemap.unplaced(self.tiles, self.layouts / "nowhere")

    def test_unplaced_cannot_be_combined_with_layout(self):
        with self.assertRaises(SystemExit):
            tilemap.main(["--unplaced", "--layout", str(self.layouts / "a.txt")])


class TypeTest(unittest.TestCase):
    def test_type_chooses_the_asset_folder(self):
        self.assertEqual(tilemap.tile_dir_of("tile"), REPO_ROOT / "assets" / "tile")
        self.assertEqual(tilemap.tile_dir_of("seabed"), REPO_ROOT / "assets" / "seabed")

    def test_a_type_without_assets_stops(self):
        with self.assertRaises(SystemExit):
            tilemap.tile_dir_of("nowhere")


class MainTest(unittest.TestCase):
    def test_repeat_of_a_nested_tile_makes_its_folder(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "tile" / "set").mkdir(parents=True)
        source = REPO_ROOT / "tests" / "fixtures" / "river_v_first_version.txt"
        (root / "tile" / "set" / "river_v.txt").write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
        with mock.patch.object(tilemap, "tile_dir_of", return_value=root / "tile"):
            self.assertEqual(tilemap.main(["--repeat", "set/river_v", "-o", str(root / "out")]), 0)
        self.assertTrue((root / "out" / "set" / "river_v_tiled.png").is_file())


if __name__ == "__main__":
    unittest.main()
