#!/usr/bin/env python3
"""体（core）の部品を、単品として見たときの「当たり前」を機械で確かめる。

    tools/body_check.py assets/part/body/roran                      # core_*.txt を全部
    tools/body_check.py assets/part/body/roran/core_down_base.txt --head 3-14 --trunk 15-24 --legs 25-31

見るもの（どれも1つでもあれば終了コード 1）:
1. 中心（down・up だけ）: 頭・胴・脚それぞれの左右の中心（その行の範囲の最小と最大の真ん中）が同じか。
2. はみ出し: 胴の行の左端・右端が、胴でいちばん多い端の位置と違う画素（腕の袖の名残など）。
3. 輪郭の切れ目: 輪郭でない画素の上下左右に透明がある（輪郭が閉じていない）。
4. 穴: 輪郭に囲まれて外とつながらない透明の画素（耳と頭の間のすき間・脚の間のすき間のように、
   上下左右にたどってコマの外へ出られる透明は穴としない。2026-10-16 依頼者）。

行の範囲の既定は、32px の体で頭 3-14・胴 15-24・脚 25-31、48px の体で頭 5-22・胴 23-37・脚 38-47（tools/unit_scale.py）。別の体は --head --trunk --legs で指定する。
`<向き>` は core_<向き>_<名前>.txt の名前から読む。左右向き（left・right）は中心の検査をしない。

--hanging 文字: 芯に髪・かぶり物を含めて組んだユニット（character-tactics のイネス・ガウなど。forge のロランは髪を部品に分けてあるので使わない）の、髪・かぶり物の文字。
  その文字の塊のうち胴の行まで垂れているものと、それだけを囲む輪郭を、1（中心）と 2（はみ出し）から外す
  （character-tactics のガウの頭巾の垂れ。頭の上だけの髪は外さない。外すと頭の中心がずれる）。2026-10-16 から髪・かぶり物は別の部品にする。
--no-protrusion: 2（はみ出し）を見ない。はみ出しは「胴はまっすぐな筒」が前提で、袖の名残を見つけるためのもの。
  D で敵の袖を消し終えたので、2026-11-05 から男女とも掛けない（unit_rules.py が常に渡す）。
"""
from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gridfile import BACKGROUND, GridError, parse  # noqa: E402
from unit_scale import ScaleError, scale_for  # noqa: E402

OUTLINE_NAME = "contour"
FRONT_BACK = ("down", "up")
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))
BAND_LABEL = {"head": "頭", "trunk": "胴", "legs": "脚"}  # 既定の行の範囲はコマの大きさから（tools/unit_scale.py の bands）


def _filled(rows: list[str], y: int) -> list[int]:
    return [x for x, ch in enumerate(rows[y]) if ch != BACKGROUND]


def band_center(rows: list[str], band: tuple[int, int]) -> float | None:
    xs = [x for y in range(band[0], band[1] + 1) for x in _filled(rows, y)]
    return (min(xs) + max(xs)) / 2 if xs else None


def centre_failures(rows: list[str], bands: dict[str, tuple[int, int]]) -> list[str]:
    centres = {name: band_center(rows, band) for name, band in bands.items()}
    present = {name: c for name, c in centres.items() if c is not None}
    if len(set(present.values())) <= 1:
        return []
    detail = " ".join(f"{BAND_LABEL[name]}={c:g}" for name, c in present.items())
    return [f"中心がそろっていない: {detail}"]


def protrusions(rows: list[str], trunk: tuple[int, int]) -> list[tuple[int, int]]:
    spans = {}
    for y in range(trunk[0], trunk[1] + 1):
        xs = _filled(rows, y)
        if xs:
            spans[y] = (min(xs), max(xs))
    if not spans:
        return []
    left = Counter(s[0] for s in spans.values()).most_common(1)[0][0]
    right = Counter(s[1] for s in spans.values()).most_common(1)[0][0]
    found = []
    for y, (lo, hi) in spans.items():
        found += [(x, y) for x in range(lo, left)]
        found += [(x, y) for x in range(right + 1, hi + 1)]
    return found


def open_edges(rows: list[str], charmap: dict[str, str]) -> list[tuple[int, int]]:
    height = len(rows)
    found = []
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == BACKGROUND or charmap.get(ch) == OUTLINE_NAME:
                continue
            for dx, dy in NEIGHBOURS:
                nx, ny = x + dx, y + dy
                if not (0 <= ny < height and 0 <= nx < len(rows[ny])) or rows[ny][nx] == BACKGROUND:
                    found.append((x, y))
                    break
    return found


def holes(rows: list[str]) -> list[tuple[int, int]]:
    """外（コマの外）とつながらない透明の画素。"""
    height = len(rows)
    clear = {(x, y) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch == BACKGROUND}
    outside = {(x, y) for x, y in clear if x in (0, len(rows[y]) - 1) or y in (0, height - 1)}
    stack = list(outside)
    while stack:
        x, y = stack.pop()
        for dx, dy in NEIGHBOURS:
            p = (x + dx, y + dy)
            if p in clear and p not in outside:
                outside.add(p)
                stack.append(p)
    return sorted(clear - outside, key=lambda p: (p[1], p[0]))


def hanging_pixels(rows: list[str], charmap: dict[str, str], chars: set[str], trunk_top: int) -> set[tuple[int, int]]:
    """chars（髪・かぶり物の文字）の上下左右でつながった塊のうち、胴の行（trunk_top 以下）まで垂れているものと、
    その塊のほかには色の付いた画素に上下左右で接していない輪郭。"""
    def at(x: int, y: int) -> str:
        return rows[y][x] if 0 <= y < len(rows) and 0 <= x < len(rows[y]) else BACKGROUND

    left = {(x, y) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch in chars}
    hanging: set[tuple[int, int]] = set()
    while left:
        stack = [left.pop()]
        lump = set(stack)
        while stack:
            x, y = stack.pop()
            for dx, dy in NEIGHBOURS:
                p = (x + dx, y + dy)
                if p in left:
                    left.remove(p)
                    lump.add(p)
                    stack.append(p)
        if max(y for _, y in lump) >= trunk_top:
            hanging |= lump
    rims = set()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if charmap.get(ch) != OUTLINE_NAME:
                continue
            near = [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx, dy) != (0, 0)]
            if any(p in hanging for p in near) and not any(
                    at(x + dx, y + dy) != BACKGROUND and charmap.get(at(x + dx, y + dy)) != OUTLINE_NAME
                    and (x + dx, y + dy) not in hanging for dx, dy in NEIGHBOURS):
                rims.add((x, y))
    return hanging | rims


def without(rows: list[str], pixels: set[tuple[int, int]]) -> list[str]:
    return ["".join(BACKGROUND if (x, y) in pixels else ch for x, ch in enumerate(row)) for y, row in enumerate(rows)]


def _points(points: list[tuple[int, int]]) -> str:
    return " ".join(f"({x},{y})" for x, y in sorted(points, key=lambda p: (p[1], p[0])))


def check_file(path: Path, bands: dict[str, tuple[int, int] | None], hanging: set[str] = frozenset(),
               protrusion: bool = True) -> list[str]:
    """bands の None の範囲は、コマの大きさの既定（scale_for(...).bands）で埋める。大きさが表に無ければ ScaleError。"""
    parts = path.stem.split("_")
    direction = parts[1] if len(parts) > 1 else ""
    grid = parse(path)
    if any(band is None for band in bands.values()):
        defaults = scale_for(grid.width).bands
        bands = {name: band or defaults[name] for name, band in bands.items()}
    for name, (lo, hi) in bands.items():  # 行の範囲の上限は、コマの高さの中に収める
        if not 0 <= lo <= hi < grid.height:
            raise GridError(f"{path.name}: 行の範囲 {BAND_LABEL[name]} {lo}-{hi} がコマの高さ {grid.height} の外")
    body = without(grid.rows, hanging_pixels(grid.rows, grid.charmap, set(hanging), bands["trunk"][0])) \
        if hanging else grid.rows
    failures = []
    if direction in FRONT_BACK:
        failures += centre_failures(body, bands)
    if protrusion and (points := protrusions(body, bands["trunk"])):
        failures.append(f"胴からはみ出した画素 {len(points)} 件: {_points(points)}")
    if points := open_edges(grid.rows, grid.charmap):
        failures.append(f"輪郭の切れ目 {len(points)} 件: {_points(points)}")
    if points := holes(grid.rows):
        failures.append(f"穴 {len(points)} 件: {_points(points)}")
    return failures


def _band(text: str) -> tuple[int, int]:
    try:
        lo, hi = (int(v) for v in text.split("-"))
    except ValueError:
        raise argparse.ArgumentTypeError(f"行の範囲は 3-14 の形で書く: {text!r}") from None
    if lo > hi:
        raise argparse.ArgumentTypeError(f"行の範囲の順が逆: {text!r}")
    return lo, hi


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("target", type=Path, nargs="+",
                        help="core_<向き>_<名前>.txt（複数可）か、それらのあるディレクトリ")
    for name, label in BAND_LABEL.items():
        small, large = scale_for(32).bands[name], scale_for(48).bands[name]
        parser.add_argument(f"--{name}", type=_band, default=None,
                            help=f"{label}の行の範囲（既定は 32px で {small[0]}-{small[1]}、48px で {large[0]}-{large[1]}）")
    parser.add_argument("--hanging", default="", help="芯に描いた髪・かぶり物の文字（胴まで垂れた塊を中心とはみ出しから外す）")
    parser.add_argument("--no-protrusion", action="store_true", help="はみ出しを見ない（unit_rules.py は 2026-11-05 から常に渡す）")
    args = parser.parse_args(argv)
    bands = {name: getattr(args, name) for name in BAND_LABEL}

    paths: list[Path] = []
    for target in args.target:
        if target.is_dir():
            found = sorted(target.glob("core_*.txt"))
            if not found:
                print(f"error: {target} に core_*.txt が無い", file=sys.stderr)
                return 2
            paths += found
        elif target.is_file():
            paths.append(target)
        else:
            print(f"error: 見つからない: {target}", file=sys.stderr)
            return 2

    try:  # コマごとに既定の行の範囲を選ぶので、正方形でないコマと 32px・48px の混ざりを先に止める
        sizes = {path: (grid.width, grid.height) for path in paths for grid in [parse(path)]}
    except GridError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    for path, (width, height) in sizes.items():
        if width != height:
            print(f"error: {path}: コマが正方形でない（{width}x{height}）", file=sys.stderr)
            return 2
    if len(set(sizes.values())) > 1:
        found = ", ".join(f"{w}x{h}" for w, h in sorted(set(sizes.values())))
        print(f"error: {' '.join(map(str, args.target))}: 芯の大きさがそろっていない（{found}）", file=sys.stderr)
        return 2

    bad = 0
    for path in paths:
        try:
            failures = check_file(path, bands, set(args.hanging), not args.no_protrusion)
        except (GridError, ScaleError) as exc:
            print(f"error: {path}: {exc}", file=sys.stderr)
            return 2
        for failure in failures:
            print(f"FAIL {path.stem}: {failure}")
        bad += bool(failures)
    print(f"{len(paths)} 件中 {bad} 件に問題あり")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
