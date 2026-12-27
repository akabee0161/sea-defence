#!/usr/bin/env python3
"""被り物が頭を覆っている高さで、髪が被り物の外に出ていないかを確かめる（2026-11-04 依頼者）。

    .venv/bin/python tools/head_cover_check.py checks/axe-bandit-a-f.json

同じコマに、被り物（headgear の色の部品）と髪（hair の色の部品）の両方を置くとき、部品の形で（組んだコマの
隠れ方に左右されずに）見る。被り物の「縁」は、被り物（輪郭を含む）が芯の頭の横幅（その行の芯の左端〜右端）を
覆っている一番下の行。頭の高さ（y<=14）で、髪の画素（輪郭を含む）が、縁から上ではその行の被り物の左端より左・
右端より右にあるか被り物の無い行に、縁より下では縁の行の左端より左・右端より右にあれば落とす（行は 32px のコマのもの。48px は頭の高さ y<=22。tools/unit_scale.py）。肩より下（y>=15）は、
髪が広がってよい（被り物の下で頭の高さのうちに横へ張り出すと、背面で不自然に見えた。2026-11-04 依頼者）。
バンダナの結び目のように、頭より細く下がる所は縁に数えない。被り物が頭の横幅を一度も覆わない組み合わせは見ない。
弱点: 行の左端と右端だけを見るので、角のように頭から離れた飾りがある行では、その間の髪のはみ出しを見ない。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import palette  # noqa: E402
from unit_config import OUTLINE, UnitConfig, kind_of_use, points, run_check  # noqa: E402


def _kinds(pal, part) -> set[str]:
    """Return palette kinds used by the part, excluding outline pixels.

    Raise UnitConfigError if a non-outline color is absent from the palette.
    """
    return {kind_of_use(pal, name, part.layer.part) for name in part.pixels().values() if name != OUTLINE}


def _rows(pixels) -> dict[int, tuple[int, int]]:
    """Return each occupied row's inclusive left and right pixel coordinates."""
    rows: dict[int, list[int]] = {}
    for x, y in pixels:
        rows.setdefault(y, []).append(x)
    return {y: (min(xs), max(xs)) for y, xs in rows.items()}


def check(cfg: UnitConfig) -> list[tuple[str, str]]:
    """Report hair outside headgear at or above the head's bottom row.

    Compare each hair and headgear part by their row bounds. Below the
    lowest row where the headgear spans the core, use that row's bounds;
    skip pairs where no such row exists. Results combine pixel coordinates
    across frames by part filename stems. Palette errors propagate as
    GridError; unknown non-outline colors raise UnitConfigError.
    """
    pal = palette.load()
    head_bottom = cfg.scale.bands["head"][1]  # 頭の高さの下端（32px は y=14、48px は y=22。tools/unit_scale.py）
    found: dict[tuple[str, str], tuple[int, set]] = {}
    for frame in cfg.frames.values():
        heads = [p for p in frame.parts.values() if "headgear" in _kinds(pal, p)]
        hairs = [p for p in frame.parts.values() if "hair" in _kinds(pal, p)]
        if not heads or not hairs:
            continue
        core = _rows(frame.core_pixels())
        for head in heads:
            cover = _rows(head.pixels())
            rims = [y for y, (lo, hi) in cover.items() if y in core and lo <= core[y][0] and hi >= core[y][1]]
            if not rims:
                continue
            rim = max(rims)
            for hair in hairs:
                out = set()
                for x, y in hair.pixels():
                    if y > head_bottom:
                        continue
                    lo, hi = cover[rim] if y > rim else cover.get(y, (99, -1))  # 縁より下は縁の幅
                    if not lo <= x <= hi:
                        out.add((x, y))
                key = (hair.layer.part.stem, head.layer.part.stem)
                prev_rim, prev = found.get(key, (rim, set()))
                found[key] = (rim if out and not prev else prev_rim, prev | out)  # 縁は、最初に逸脱したコマのもの
    return [(f"{h} と {g}", f"頭の高さ（y<={head_bottom}）で、髪が被り物の外に出る {len(px)} 件（縁 y={rim}）: {points(px)}")
            for (h, g), (rim, px) in sorted(found.items()) if px]


def main(argv: list[str] | None = None) -> int:
    """Run the check; return 0 for success, 1 for failures, or 2 for config errors.

    Argument parsing can raise SystemExit, and palette GridError propagates.
    """
    return run_check(argv, __doc__, check, "髪が被り物の内側: ok")


if __name__ == "__main__":
    raise SystemExit(main())
