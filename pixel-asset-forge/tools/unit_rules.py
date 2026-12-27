#!/usr/bin/env python3
"""ユニットの方針の確認をまとめて走らせる入口（2026-10-16。types/unit/SPEC.md「自己チェック①」）。

    .venv/bin/python tools/unit_rules.py checks/roran.json

設定ファイル checks/<ユニット>.json（tools/unit_config.py）から引数を組み立て、次の順に各道具の main(argv) を呼ぶ:

1. validate.py（コマ・芯・部品のグリッド）  2. compose.py --check（部品から再現できるか）
3. body_check.py（芯）・hand_mirror.py・unit_check.py・weapon_check.py（設定の weapon_check が null なら走らせない。
   刃・柄・手の色は、パレットの種類 blade・weapon・skin の、unit と common の用途の色を渡す。2026-10-30）
4. order_check・blade_height・still_check・height_check・tip_check・part_chars・eye_check・part_outline・fist_check・weapon_mirror

確認ごとに1行「ok／NG 落ちた件数（例外で通した件数）」を出し、例外で通らなかった失敗の行を続ける。
失敗の行は、道具が出す「FAIL 」（compose.py は「差あり 」）で始まる行。設定ファイルの exceptions の1件は、
check が同じで、行の「:」より前の部分に frames のどれかの名前があり、行に what を含むとき、その行を通す
（what を長く書くほど狭く通す）。使われなかった例外は「使われなかった例外」と出す（終了コードは変えない）。
frames に書く名前は、道具が「:」より前に出す名前: コマ（order_check・blade_height・still_check・height_check・
part_chars・fist_check・hand_mirror・weapon_check のコマごとの行）、部品のファイル名（tip_check・part_outline。例
arrow_up_atk_draw）、芯のファイル名（body_check。例 core_down_base）、向き（unit_check・weapon_check の向きごとの行）、
eyes（eye_check の上端の行）、ファイルのパス（validate）。

compose.py は --root を持たず、compose の設定の相対パスをリポジトリの直下で読む。--root に別の場所を渡すときは、
compose の設定のパスを絶対パスにする（テストの tests/unit_fixture.py がそうしている）。

終了コード: 0 すべて ok か例外で通した、1 例外で通らない失敗がある、2 設定の誤りか、道具が入力の誤りで止まった。
"""
from __future__ import annotations

import argparse
import contextlib
import importlib
import io
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import palette as palette_mod  # noqa: E402
from gridfile import REPO_ROOT  # noqa: E402
from unit_config import UnitConfig, UnitConfigError, load_unit_config  # noqa: E402

NEW_CHECKS = ("order_check", "blade_height", "still_check", "height_check", "tip_check", "part_chars",
              "eye_check", "part_outline", "fist_check", "weapon_mirror", "head_cover_check", "far_fist_check",
              "grip_centre_check")
NAME_RE = re.compile(r"[A-Za-z0-9_]+")
# body_check の「はみ出し」を掛ける体。袖の名残を見つけるためのもので、D で敵の袖を消し終えたのでやめた（2026-11-05。
# 以前は胴がまっすぐな男性の体だけに掛けていた。body_check.py のコードは古いコマを確かめ直すときのために残す）
PROTRUSION_BODIES: tuple[str, ...] = ()


# weapon_check の引数 → 色の種類（palette/kinds.json）。unit と common の用途の色を渡す（2026-10-30）
WEAPON_CHECK_KINDS = (("blade", "blade"), ("weapon", "weapon"), ("hand", "skin"))


def plan(cfg: UnitConfig, config: Path, root: Path,
         pal: palette_mod.Palette | None = None) -> list[tuple[str, list[str] | None]]:
    """(確認の名前 = 道具のモジュール名, main に渡す引数。None なら走らせない) の並び。
    pal は weapon_check の色を読むパレット（省略時は palette/）。

    Enabled weapon checks skip presence checks. Raise UnitConfigError if
    core parts do not share one directory or required palette kinds are
    missing. Errors loading the default palette propagate as GridError.
    """
    grids = sorted({str(frame.core.path) for frame in cfg.frames.values()}
                   | {str(part.grid.path) for frame in cfg.frames.values() for part in frame.parts.values()})
    cores = {frame.core.path.parent for frame in cfg.frames.values()}
    if len(cores) != 1:
        raise UnitConfigError(f"芯の部品の置き場が1つでない: {', '.join(sorted(map(str, cores)))}")
    core_dir = str(cores.pop())
    # compose が参照する芯だけを渡す（同じ置き場の下書きや別の大きさのファイルで止めない）
    body_check = sorted({str(frame.core.path) for frame in cfg.frames.values()})
    if cfg.head_chars:
        body_check += ["--hanging", "".join(sorted(cfg.head_chars))]
    if cfg.body not in PROTRUSION_BODIES:
        body_check.append("--no-protrusion")
    steps: list[tuple[str, list[str] | None]] = [
        ("validate", ["-q", str(cfg.unit_dir), *grids]),
        ("compose", [str(cfg.compose), "--check", "--out", str(cfg.unit_dir)]),
        ("body_check", body_check),
        ("hand_mirror", [str(cfg.compose), "--root", str(root)]),
        ("unit_check", [str(cfg.unit_dir), "--items", cfg.items, "--core", core_dir]),  # 脚の中心は芯で測る
    ]
    wc = cfg.weapon_check
    if wc is None:
        steps.append(("weapon_check", None))
    else:
        pal = pal or palette_mod.load()
        args = [str(cfg.unit_dir)]
        for key, kind in WEAPON_CHECK_KINDS:
            names = sorted(pal.names_of_kind(kind, type="unit"))
            if not names and key != "weapon":  # 柄の無い武器はあってよいが、刃と手は要る
                raise UnitConfigError(f"weapon_check: パレットに種類 {kind} の色（unit・common）が無い")
            if names:
                args += [f"--{key}", ",".join(names)]
        for key in ("depth", "partial"):
            if wc.get(key):
                args += [f"--{key}", ",".join(wc[key])]
        args.append("--no-presence")  # 武器があることは部品のファイル、手が武器に接することは fist_check が見る（2026-11-04）
        # 武器を握る拳の大きさを fist_check が部品の形で見るなら、組んだコマの見える幅では見ない（2026-10-18）。
        # weapon_check は手を色で見つけるので、どの武器にも握る拳の部品があり、拳の部品すべてに fist_sizes があるときだけ
        fists = [role for role in cfg.parts.values() if role.get("fist")]
        weapons = {key for key, role in cfg.parts.items() if role.get("weapon")}
        if weapons and weapons <= {role.get("grips") for role in fists} \
                and all(role.get("fist_sizes") for role in fists):
            args.append("--no-hand-width")
        # 拳が柄の真ん中かは、どの武器にも握る拳の部品があれば grip_centre_check が武器と拳の部品だけで見る。
        # 組んだコマでは体や髪に隠れた分だけ拳がずれて見えるため（2026-11-07 依頼者）
        if weapons and weapons <= {role.get("grips") for role in fists}:
            args.append("--no-grip-centre")
        steps.append(("weapon_check", args))
    steps += [(name, [str(config), "--root", str(root)]) for name in NEW_CHECKS]
    return steps


def failure_lines(name: str, text: str) -> list[str]:
    """失敗の行。validate は理由を次の字下げの行に出すので、理由ごとに失敗の行へつなぎ、1 理由 1 件にする
    （同じグリッドの別の理由を、片方の例外で隠さないため）。"""
    prefix = "差あり " if name == "compose" else "FAIL "
    lines: list[str] = []
    head: str | None = None
    reasons = 0
    for line in text.splitlines():
        if line.startswith(prefix):
            lines.append(line)
            head, reasons = line, 0
        elif name == "validate" and head is not None and line.startswith(" ") and line.strip():
            if reasons == 0:
                lines[-1] = f"{head}  {line.strip()}"
            else:
                lines.append(f"{head}  {line.strip()}")
            reasons += 1
    return lines


def covered_by(line: str, exception: dict) -> bool:
    if line.startswith("差あり "):  # compose: 差あり <コマ>（<パス>）。パスにユニット ID と同じ名前があっても、コマ名だけを見る
        names = {line[len("差あり "):].split("（", 1)[0].strip()}
    else:
        head = line.split(":", 1)[0]
        names = set(NAME_RE.findall(head)) | set(head.split())  # 空白で区切った語も（validate のファイルのパス）
    return bool(names & set(exception["frames"])) and exception["what"] in line


def run(name: str, argv: list[str]) -> tuple[int, str]:
    module = importlib.import_module(name)
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            code = module.main(argv)
        except SystemExit as exc:  # argparse の誤りや、validate の「ファイルが無い」
            code = exc.code if isinstance(exc.code, int) else 2
        except Exception as exc:  # noqa: BLE001 想定外の例外は「絵の失敗」（1）でなく入力の誤り（2）として出す
            print(f"{type(exc).__name__}: {exc}")
            code = 2
    return code, out.getvalue()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("config", type=Path, help="checks/<ユニット>.json")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="設定のパスの基準（既定はリポジトリの直下）")
    args = parser.parse_args(argv)
    try:
        cfg = load_unit_config(args.config, args.root)
        steps = plan(cfg, args.config, args.root)
    except UnitConfigError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    used = [0] * len(cfg.exceptions)
    worst = 0
    for name, tool_argv in steps:
        if tool_argv is None:
            print(f"--   {name}: 設定に無いので走らせない")
            continue
        code, text = run(name, tool_argv)
        if code not in (0, 1):
            print(f"error {name}: 終了コード {code}\n{text.rstrip()}", file=sys.stderr)
            worst = 2
            continue
        lines = failure_lines(name, text)
        if code == 1 and not lines:
            lines = [f"（{name} が終了コード 1 を返したが、失敗の行が無い）"]
        left, passed = [], 0
        for line in lines:
            hit = [i for i, e in enumerate(cfg.exceptions) if e["check"] == name and covered_by(line, e)]
            for i in hit:
                used[i] += 1
            if hit:
                passed += 1
            else:
                left.append(line)
        noted = [line for line in text.splitlines() if line.startswith("NOTE ")]  # tip_check の対象外（終了コードは変えない）
        note = f"（例外で通した {passed} 件）" if passed else ""
        if noted:
            note += f"（対象外 {len(noted)} 件）"
        if left:
            print(f"NG   {name}: 落ちた {len(left)} 件{note}")
            for line in left:
                print(f"       {line}")
            worst = max(worst, 1)
        else:
            print(f"ok   {name}{note}")
        for line in noted:
            print(f"       {line}")
        if name == "unit_check":  # 増えた輪郭の切れ目は報告だけ（終了コードは変えない）。1 件ずつ目で確かめるので出力に残す
            for line in text.splitlines():
                if line.startswith("切れ目（"):
                    print(f"       {line}")
    for i, exception in enumerate(cfg.exceptions):
        if not used[i]:
            print(f"使われなかった例外: {exception['check']} {','.join(exception['frames'])} 「{exception['what']}」")
    return worst


if __name__ == "__main__":
    raise SystemExit(main())
