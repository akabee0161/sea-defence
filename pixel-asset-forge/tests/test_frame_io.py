"""Checks for tools/frame_io.py（unit のコマの読み書き）."""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))

from frame_io import EnemyError, read_frame, serialize_frame  # noqa: E402


class FrameIoTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def write(self, text: str) -> Path:
        path = self.dir / "f.txt"
        path.write_text(text, encoding="utf-8")
        return path

    def test_a_frame_round_trips(self):
        frame = [[None, "contour"], ["skin_pale_base", None]]
        path = self.write(serialize_frame(frame, "テスト"))
        self.assertEqual(read_frame(path), frame)

    def test_rows_of_different_widths_stop(self):
        # parse() は行の長さを検査しない。不揃いな配列を返すと、読む道具が添字で落ちる（CodeRabbit PR 3）
        header = "# type: unit\n# size: 3x2\n# light: upper-left\n# bg: transparent\n# map: o=contour\n"
        with self.assertRaisesRegex(EnemyError, "行の幅"):
            read_frame(self.write(header + "o.o\no.\n"))
