#!/usr/bin/env python3
"""toy 型の大きさ・輪郭・余白を確かめる（2026-12-27）。

    tools/toy_check.py                        # assets/toy のすべて
    tools/toy_check.py assets/toy/crab_0.txt  # 指定したファイル・ディレクトリ

types/toy/SPEC.md の規約のうち、機械で見られる 3 つ:
  1. 幅も高さも偶数（原点が絵の中心なので）
  2. 輪郭（toy_contour）以外の不透明な画素の上下左右に透明が無い（輪郭に穴が無い）
     （重ねて使うなどで輪郭を持たない絵は checks/toy_open.json に名前と理由を書いて外す）
  3. 外周 1 画素が透明（余白）
終了コード: 0 すべて合格、1 不合格がある、2 読めない・toy でないファイルがある。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gridfile import BACKGROUND, REPO_ROOT, Grid, GridError, find_grids, parse  # noqa: E402

CONTOUR = "toy_contour"
DEFAULT_DIR = REPO_ROOT / "assets" / "toy"
OPEN_FILE = REPO_ROOT / "checks" / "toy_open.json"
AROUND = ((1, 0), (-1, 0), (0, 1), (0, -1))


class ToyCheckError(Exception):
    """この検査の前提（toy 型で、行数・行幅が size と合う）に合わない。"""


def valid_open_names(data: object) -> dict[str, str]:
    if not isinstance(data, dict) or not all(isinstance(v, str) and v.strip() for v in data.values()):
        raise ToyCheckError(f"{OPEN_FILE.name}: {{名前: 理由}} の形で、理由が空でないこと")
    return data


def load_open_names(path: Path = OPEN_FILE) -> dict[str, str]:
    """輪郭の検査を外す絵。{"<絵の名前>": "<理由>"}。"""
    return valid_open_names(json.loads(path.read_text(encoding="utf-8"))) if path.exists() else {}


def check(grid: Grid, open_names: dict[str, str]) -> list[str]:
    """問題の文のリスト。空なら合格。open_names は輪郭の検査を外す名前。"""
    if grid.type != "toy":
        raise ToyCheckError(f"{grid.path.name}: type が toy でない（{grid.type}）")
    if len(grid.rows) != grid.height or any(len(row) != grid.width for row in grid.rows):
        raise ToyCheckError(f"{grid.path.name}: 行数・行の長さが {grid.width}x{grid.height} と合わない")

    problems: list[str] = []
    if grid.width % 2 or grid.height % 2:
        problems.append(f"大きさが偶数でない（{grid.width}x{grid.height}）")

    def opaque(x: int, y: int) -> bool:
        return 0 <= x < grid.width and 0 <= y < grid.height and grid.rows[y][x] != BACKGROUND

    painted = [(x, y) for y in range(grid.height) for x in range(grid.width) if opaque(x, y)]
    border = [(x, y) for x, y in painted if x in (0, grid.width - 1) or y in (0, grid.height - 1)]
    if border:
        problems.append("外周 1 画素に余白が無い: " + " ".join(f"({x},{y})" for x, y in border))

    if grid.name not in open_names:
        holes = [(x, y) for x, y in painted
                 if grid.charmap.get(grid.rows[y][x]) != CONTOUR
                 and any(not opaque(x + dx, y + dy) for dx, dy in AROUND)]
        if holes:
            problems.append("輪郭に穴（輪郭でない画素が透明に接している）: " + " ".join(f"({x},{y})" for x, y in holes))
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("paths", nargs="*", type=Path, help="toy のファイルかディレクトリ（省くと assets/toy）")
    args = parser.parse_args(argv)
    paths: list[Path] = []
    for root in args.paths or [DEFAULT_DIR]:
        paths.extend(find_grids(root) if root.is_dir() else [root])
    if not paths:
        print("error: 調べる絵がありません", file=sys.stderr)
        return 2

    try:
        open_names = load_open_names()
    except (OSError, ValueError, ToyCheckError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    bad = broken = 0
    for path in paths:  # 読めないファイルがあっても、残りの報告は出す
        try:
            problems = check(parse(path), open_names)
        except (GridError, ToyCheckError) as exc:
            print(f"error: {exc}", file=sys.stderr)
            broken += 1
            continue
        if problems:
            bad += 1
            print(f"FAIL {path.name}: " + " / ".join(problems))
        else:
            print(f"ok   {path.name}")
    return 2 if broken else 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
