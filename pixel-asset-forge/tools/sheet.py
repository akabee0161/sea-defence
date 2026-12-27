#!/usr/bin/env python3
"""Assemble a unit sprite sheet from grid files.

    tools/sheet.py sheets/roran.txt

A sheet definition is whitespace-separated frame names, one sheet row per line,
exactly 12 rows (3 states x 4 directions). `.` leaves a cell transparent. It is
the same shape as a `layouts/*.txt` file on purpose, and lives outside
`assets/` for the same reason: the frames it names are read from
`assets/unit/<definition name>/`.

    down_base  down_idle2  .  .
    up_base    up_idle2    .  .

Rows 0-3 are idle, 4-7 walk, 8-11 attack; within each block the order is
down, up, left, right. The game reads the sheet by
`row = state_index * 4 + direction_index`, so the order is not ours to change.

An optional `# frames: idle=2 walk=4 attack=3` line declares how many frames
each state has (copy them from the game's JSON). When it is there, a state
that uses a different number of columns, or a definition whose width is not
the largest count, fails - the game sizes the sheet from those counts.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gridfile import REPO_ROOT, GridError, check, display, load_palette, parse

from render import to_image
from tilemap import read_layout

# A definition lives in `sheets/<unit>.txt` and its frames in
# `assets/unit/<unit>/`, the same split `layouts/` and `assets/tile/` use. The
# definition has to sit outside `assets/` because `validate.py` and `render.py`
# rglob every `*.txt` under it and would try to parse the definition as a grid.
UNIT_DIR = REPO_ROOT / "assets" / "unit"
OUTPUT_DIR = REPO_ROOT / "build" / "sheets"

ROWS = 12
STATES = ("idle", "walk", "attack")
DIRECTIONS = ("down", "up", "left", "right")

# The feet sit FOOT_INSET rows above the bottom edge of the frame: y=30 in a
# 32px frame (docs/2026-09-20-unit-sprite-sheet-spec.md section 3) and y=46
# in a 48px one (tools/unit_scale.py). The game is expected to use the same inset.
FOOT_INSET = 2


def foot_y(frame: int) -> int:
    """The row the feet are supposed to sit on in a frame of this size."""
    return frame - FOOT_INSET


def read_sheet(path: Path) -> list[list[str | None]]:
    rows = read_layout(path)
    if len(rows) != ROWS:
        raise SystemExit(
            f"error: {path}: {len(rows)} rows, expected {ROWS} "
            f"({len(STATES)} states x {len(DIRECTIONS)} directions)"
        )
    return rows


FRAMES_HEADER = re.compile(r"^#\s*frames:\s*(.*)$")


def read_frames_declaration(path: Path) -> dict[str, int] | None:
    """`# frames: idle=2 walk=4 attack=3` を読む。無ければ None。

    ゲームの JSON（sprites.map の各状態の frames）と同じ数を書く。sheet.py は JSON を読まないので、
    定義の中に写しておき、定義の列と食い違えば止める。
    """
    for line in path.read_text(encoding="utf-8").splitlines():
        match = FRAMES_HEADER.match(line.strip())
        if not match:
            continue
        declared: dict[str, int] = {}
        for token in match.group(1).split():
            state, _, count = token.partition("=")
            # isdigit() は '²' のような int() で読めない数字も通すので、ASCII の数字だけを許す
            if state not in STATES or not re.fullmatch(r"[0-9]+", count) or int(count) < 1:
                raise SystemExit(f"error: {path}: '# frames:' の {token!r} が読めない（例: idle=2 walk=4 attack=3）")
            declared[state] = int(count)
        missing = [s for s in STATES if s not in declared]
        if missing:
            raise SystemExit(f"error: {path}: '# frames:' に {', '.join(missing)} が無い")
        return declared
    return None


def check_columns(rows: list[list[str | None]], declared: dict[str, int]) -> list[str]:
    """定義の列が宣言どおりか。ゲームは横幅を frame × 最大コマ数と決めている。"""
    problems = []
    used = columns_per_state(rows)
    for index, state in enumerate(STATES):
        if used[state] != declared[state]:
            problems.append(f"{state}: 宣言は {declared[state]} コマ、定義は {used[state]} 列を使っている")
            continue
        # 一番右の列は4方向のどれかが使えば数えるので、向きごとの抜けも見る（抜けたコマはゲームで透明になる）
        for d, direction in enumerate(DIRECTIONS):
            row = rows[index * len(DIRECTIONS) + d]
            missing = [x for x in range(min(declared[state], len(row))) if row[x] is None]
            if missing:
                problems.append(f"{state} の {direction}: {', '.join(str(x) for x in missing)} 列目のコマが空いている")
    width, most = len(rows[0]), max(declared.values())
    if width != most:
        problems.append(f"定義の列数 {width} が、宣言の最大コマ数 {most} と違う（シートの横幅が合わなくなる）")
    return problems


def load_frame(path: Path, palette: dict[str, tuple[int, int, int]]) -> Image.Image:
    grid = parse(path)
    errors = check(grid, palette)
    if errors:
        raise GridError(f"{display(path)}: {errors[0]}")
    if grid.width != grid.height:
        raise GridError(f"{display(path)}: {grid.width}x{grid.height} is not square")
    if not grid.background.has_alpha:
        raise GridError(f"{display(path)}: a sheet frame needs 'bg: transparent'")
    return to_image(grid, palette)


def load_frames(
    rows: list[list[str | None]],
    palette: dict[str, tuple[int, int, int]],
    unit_dir: Path,
) -> dict[str, Image.Image]:
    """Every distinct frame the definition names, read once and checked."""
    frames = {
        name: load_frame(unit_dir / f"{name}.txt", palette)
        for row in rows
        for name in row
        if name
    }
    if not frames:
        raise GridError("the sheet definition has no frames in it")
    sizes = {image.size for image in frames.values()}
    if len(sizes) != 1:
        raise GridError(f"frames have mixed sizes: {sorted(sizes)}")
    return frames


def frame_size(frames: dict[str, Image.Image]) -> int:
    return next(iter(frames.values())).width


def compose_sheet(
    rows: list[list[str | None]], frames: dict[str, Image.Image]
) -> Image.Image:
    if not frames:
        raise GridError("the sheet definition has no frames in it")
    frame = frame_size(frames)
    canvas = Image.new("RGBA", (len(rows[0]) * frame, len(rows) * frame))
    for y, row in enumerate(rows):
        for x, name in enumerate(row):
            if name:
                canvas.paste(frames[name], (x * frame, y * frame))
    return canvas


def columns_per_state(rows: list[list[str | None]]) -> dict[str, int]:
    """How many columns each state actually uses, for eyeballing against the
    consumer's JSON. This tool deliberately does not read that JSON."""
    counts: dict[str, int] = {}
    for index, state in enumerate(STATES):
        block = rows[index * len(DIRECTIONS) : (index + 1) * len(DIRECTIONS)]
        used = [x for x in range(len(rows[0])) if any(row[x] for row in block)]
        counts[state] = max(used) + 1 if used else 0
    return counts


BACKDROP = (48, 48, 64, 255)
BORDER = (255, 255, 255, 60)
FOOT_LINE = (255, 90, 90, 150)
CENTER_LINE = (90, 170, 255, 110)


def measure(image: Image.Image) -> int | None:
    """The lowest opaque row.

    The horizontal centre is not measured here: the midpoint of every opaque
    pixel includes the weapon and the shield, so it is not the body's centre
    (a big sword and shield flag every frame). unit_check.py checks that
    the legs line up, measured on the core part (2026-11-08).
    """
    box = image.getchannel("A").getbbox()
    if box is None:
        return None
    return box[3] - 1


def preview(canvas: Image.Image, frame: int, scale: int = 4) -> Image.Image:
    """The sheet on a flat backdrop with cell borders, the foot line and the
    centre line drawn over it.

    The defect this is for is a frame whose feet or centre sit a pixel off its
    neighbours', which makes the animation jitter. Looking at one enlarged frame
    cannot show it - the same way one tile cannot show a seam.
    """
    base = Image.new("RGBA", canvas.size, BACKDROP)
    base.alpha_composite(canvas)
    out = base.resize((canvas.width * scale, canvas.height * scale), Image.NEAREST)

    overlay = Image.new("RGBA", out.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    for x in range(0, canvas.width + 1, frame):
        draw.line([(x * scale, 0), (x * scale, out.height)], fill=BORDER)
    for y in range(0, canvas.height + 1, frame):
        draw.line([(0, y * scale), (out.width, y * scale)], fill=BORDER)
    for top in range(0, canvas.height, frame):
        y = (top + foot_y(frame)) * scale
        draw.line([(0, y), (out.width, y)], fill=FOOT_LINE)
    for left in range(0, canvas.width, frame):
        x = int((left + (frame - 1) / 2) * scale)
        draw.line([(x, 0), (x, out.height)], fill=CENTER_LINE)
    return Image.alpha_composite(out, overlay)


def report(frames: dict[str, Image.Image], frame: int) -> None:
    """Print where the feet actually are.

    Advice only - this never changes the exit code. Three earlier machine
    checks in this repo were withdrawn or downgraded once they were measured
    against every existing asset; see docs/2026-09-23-findings.md. The centre
    is checked by unit_check.py on the core part, not here (see measure()).
    """
    print(f"     {'frame':<18}{'foot_y':>7}   (expected foot_y={foot_y(frame)})")
    for name in sorted(frames):
        foot = measure(frames[name])
        flag = "  <-- off" if foot != foot_y(frame) else ""
        print(f"     {name:<18}{str(foot):>7}{flag}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("definition", type=Path, help="sheet definition file")
    parser.add_argument("--scale", type=int, default=4, help="preview enlargement (default: 4)")
    parser.add_argument("-o", "--outdir", type=Path, default=OUTPUT_DIR)
    parser.add_argument(
        "--unitdir", type=Path, default=None,
        help="where the frame grids are (default: assets/unit/<definition name>)",
    )
    args = parser.parse_args(argv)

    if args.scale < 1:
        raise SystemExit("error: --scale must be 1 or greater")

    try:
        palette = load_palette()
    except GridError as exc:
        print(f"FAIL {exc}", file=sys.stderr)
        return 2

    rows = read_sheet(args.definition)
    declared = read_frames_declaration(args.definition)
    if declared is None:
        print(f"note {display(args.definition)}: '# frames:' が無いので列数は検査していない")
    else:
        problems = check_columns(rows, declared)
        if problems:
            for problem in problems:
                print(f"FAIL {display(args.definition)}: {problem}", file=sys.stderr)
            return 1
    name = args.definition.stem
    unit_dir = args.unitdir if args.unitdir is not None else UNIT_DIR / name
    try:
        frames = load_frames(rows, palette, unit_dir)
    except GridError as exc:
        print(f"FAIL {exc}", file=sys.stderr)
        return 1
    canvas = compose_sheet(rows, frames)

    args.outdir.mkdir(parents=True, exist_ok=True)
    destination = args.outdir / f"{name}.png"
    canvas.save(destination)
    print(f"ok   {display(destination)}  {canvas.width}x{canvas.height}")
    for state, count in columns_per_state(rows).items():
        print(f"     {state:<7} {count} frame(s)")
    frame = frame_size(frames)
    if args.scale != 1:
        large = args.outdir / f"{name}_preview.png"
        preview(canvas, frame, args.scale).save(large)
        print(f"ok   {display(large)}")
    report(frames, frame)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
