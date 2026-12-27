#!/usr/bin/env python3
"""待機の2コマ目・歩き・すべてのコマで、動かしてはいけない所が base から動いていないかを確かめる
（2026-10-16。方針の確認 3 と 4）。

    .venv/bin/python tools/still_check.py checks/roran.json

同じ向きの <向き>_base と比べる（types/unit/SPEC.md「アニメの規約」）:

- idle2: 芯が base と違う画素のうち、base の拳（fist の部品）の手の肌の位置に無いもの
  （拳がどいて見えるようになった胴を埋めた所は通す）。moves でない部品が base と違うもの
- walk_*: 芯の y<=27 が base と違う画素。ただし y=27 で、base では透明だった所に輪郭が増えた所は通す（脚 y=28〜30 と、上げた足の上を閉じる
  輪郭だけを動かす。細い脚では、上げた足が脚の幅からはみ出し、その上の輪郭が y=27 に来る。character-tactics のイネス、2026-10-17 依頼者）。
  部品が base と違うもの（上半身と剣は base のまま）
- すべてのコマ: fixed の部品（盾）が base と違うもの・コマに無いもの（盾はどのコマでも base の位置から動かさない）

飛ぶユニット（設定に lift を書いたユニット。2026-11-29 依頼者、ピコ）は、コマごとの持ち上げ（lift）を除いた位置で base と比べる
（体全体の上下の揺れは動いたことにしない）。さらに、moves の部品（翼）は歩きでも動かしてよい。
飛ぶユニットは歩かないので、歩きのコマの芯は、持ち上げを除いて base と全部同じ（脚 y>=28 も動かさない）。lift を書かないユニットは今までどおり。

部品は色名と位置（dx・dy でずらした後）で比べる。行の値は 32px のコマのもの。48px のコマは脚 y=43〜46・輪郭の行 y=42
（tools/unit_scale.py の walk_leg_top・walk_outline_row。2026-11-06）。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from unit_config import OUTLINE, UnitConfig, points, run_check  # noqa: E402


def check(cfg: UnitConfig) -> list[tuple[str, str]]:
    leg_top = cfg.scale.walk_leg_top          # 脚（ここから足元まで）は動いてよい
    outline_row = cfg.scale.walk_outline_row  # 上げた足の上を閉じる輪郭だけ動いてよい行
    failures = []
    for name, frame in cfg.frames.items():
        base = cfg.frames.get(f"{frame.direction}_base")
        if base is None:
            failures.append((name, f"比べる {frame.direction}_base が無い"))
            continue
        if frame is base:
            continue
        # 飛ぶユニット（lift を書いたユニット）は、持ち上げを除いた位置で比べる（体全体の上下の揺れは動かしたことにしない）
        mine = {(x, y + cfg.lift_of(frame.state)): c for (x, y), c in frame.core_pixels().items()}
        theirs = {(x, y + cfg.lift_of(base.state)): c for (x, y), c in base.core_pixels().items()}
        moved = {p for p in mine.keys() | theirs.keys() if mine.get(p) != theirs.get(p)}
        walk = frame.state.startswith("walk")
        if frame.state == "idle2":
            freed = {(p[0], p[1] + cfg.lift_of(base.state)) for key, part in base.parts.items() if cfg.role(key, "fist")
                     for p, colour in part.pixels().items() if colour in cfg.hand}
            bad = moved - freed
            if bad:
                failures.append((name, f"芯が base と違う画素 {len(bad)} 件: {points(bad)}"))
        elif walk and cfg.lift:
            # 飛ぶユニットは歩かない。持ち上げを除いた芯が base と全部同じでなければならない（脚 y>=28 も含む）
            if moved:
                failures.append((name, f"芯が base と違う画素 {len(moved)} 件"
                                       f"（飛ぶユニットは歩きでも脚を動かさない）: {points(moved)}"))
        elif walk:
            # outline_row（32px は y=27）は、上げた足の上を閉じる輪郭が増えた所（base では透明）だけ通す
            added = {p for p in moved if p[1] == outline_row and mine.get(p) == OUTLINE and p not in theirs}
            bad = {p for p in moved if p[1] <= outline_row} - added
            if bad:
                failures.append((name, f"芯の y<{leg_top} が base と違う画素 {len(bad)} 件"
                                       f"（y={outline_row} は輪郭が増えた所だけ通す）: {points(bad)}"))
        flies = bool(cfg.lift)  # 飛ぶユニットは、moves の部品（翼）を歩きでも動かしてよい

        def holds_still(key: str) -> bool:
            return bool(cfg.role(key, "fixed") or (walk and not (flies and cfg.role(key, "moves")))
                        or (frame.state == "idle2" and not cfg.role(key, "moves")))

        for key in base.parts.keys() - frame.parts.keys():  # 盾などがコマごと抜けても気付けるように
            if holds_still(key):
                rule = "どのコマでも動かさない" if cfg.role(key, "fixed") else "このコマでは動かさない"
                failures.append((name, f"{key} が無い（{rule}部品）"))
        for key, part in frame.parts.items():
            fixed = cfg.role(key, "fixed")
            if not holds_still(key):
                continue
            if key not in base.parts:
                failures.append((name, f"{key} が {base.name} に無い"))
            elif ({(x, y + cfg.lift_of(frame.state)): c for (x, y), c in part.pixels().items()}
                  != {(x, y + cfg.lift_of(base.state)): c for (x, y), c in base.parts[key].pixels().items()}):
                rule = "どのコマでも動かさない" if fixed else "このコマでは動かさない"
                failures.append((name, f"{key} が base と違う（{rule}部品）"))
    return failures


def main(argv: list[str] | None = None) -> int:
    return run_check(argv, __doc__, check, "動かない所: ok")


if __name__ == "__main__":
    raise SystemExit(main())
