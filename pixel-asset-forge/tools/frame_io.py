#!/usr/bin/env python3
"""unit のコマ（.txt）を、色名の二次元配列として読み書きする。

確認の道具（weapon_check・hand_outline など）が使う。
character-tactics の写しでは enemy_build.py にあったものを、入れる道具が使う分だけここへ移した。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gridfile import BACKGROUND, parse  # noqa: E402

Frame = list[list["str | None"]]

# 'o' は輪郭（用途の色 contour）に使うので割り当てから外す
OUTLINE_USE = "contour"
LETTERS = "abcdefghijklmnpqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
MAP_ENTRIES_PER_LINE = 4


class EnemyError(Exception):
    """コマの読み書きが前提に合わない（名前は写しのまま）。"""


def read_frame(path: Path) -> Frame:
    grid = parse(path)
    frame: Frame = []
    for row in grid.rows:
        cells: list[str | None] = []
        for ch in row:
            if ch == BACKGROUND:
                cells.append(None)
            elif ch in grid.charmap:
                cells.append(grid.charmap[ch])
            else:
                raise EnemyError(f"{path.name}: 文字 {ch!r} に色が割り当てられていない")
        frame.append(cells)
    widths = {len(row) for row in frame}
    if len(widths) > 1:  # parse() は行の長さを検査しない。不揃いな配列を返すと、読む道具が添字で落ちる
        raise EnemyError(f"{path.name}: 行の幅がそろっていない（{', '.join(map(str, sorted(widths)))}）")
    return frame


def serialize_frame(frame: Frame, note: str) -> str:
    if ":" in note:
        raise EnemyError(f"注記に半角コロンは書けない（ヘッダと読まれる）: {note!r}")
    names: list[str] = []
    for row in frame:
        for c in row:
            if c is not None and c not in names:
                names.append(c)
    letters = iter(LETTERS)
    chars = {name: "o" if name == OUTLINE_USE else next(letters) for name in names}
    entries = [f"{chars[name]}={name}" for name in names]
    lines = [
        f"# {note}",
        "# type: unit",
        f"# size: {len(frame[0])}x{len(frame)}",
        "# light: upper-left",
        "# bg: transparent",
    ]
    for i in range(0, len(entries), MAP_ENTRIES_PER_LINE):
        lines.append("# map: " + " ".join(entries[i : i + MAP_ENTRIES_PER_LINE]))
    lines += ["".join(chars[c] if c is not None else BACKGROUND for c in row) for row in frame]
    return "\n".join(lines) + "\n"
