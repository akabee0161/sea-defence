#!/usr/bin/env python3
"""unit の部品の案を組み合わせて選ぶページを書き出す。

    tools/unit_picker.py PICKER.json --out build/picker/roran.html

髪・かぶり物・武器などの部品を一括で案を作ったとき、依頼者が組み合わせを頭の中で試さずに
選べるようにするページ（必須。types/unit/SPEC.md の「描く手順」の CP1）。
組み合わせは全部ここで tools/compose.py の compose_frame で組み立てておき、ページは並べて見せるだけ。
ページでは4方向を同時に、4倍とゲームの大きさ（等倍・2倍）で見せ、部品だけの絵、
見本のユニット（refs）との比較、全部の組み合わせの一覧を出す。選んだ組み合わせは記号（例 H1-R2-D3）で返してもらう。

設定ファイルの形（パスは --root（既定は forge の直下）からの相対。`{dir}` は向きに置き換わる）:

    {
      "unit": "roran",
      "title": "ロランの部品の組み合わせ",
      "body": "types/unit/base/male_{dir}.txt",
      "directions": ["down", "up", "left", "right"],          # 省略時はこの4つ
      "elements": {                                            # 書いた順に重ね、この順で記号に並べる
        "head": {"label": "頭", "variants": {
          "H1": {"label": "短い髪", "layers": [{"part": "build/cand/hair_A_{dir}.txt", "z": "front"}]}}},
        "sword": {"label": "剣", "variants": {
          "D1": {"label": "4px", "layers": [{"part": "build/cand/sword_A_{dir}.txt", "z": {"left": "back"}}]}}}
      },
      "default": {"head": "H1", "sword": "D1"},               # 省略時は各要素の最初の案
      "matrix": {"rows": "head", "cols": "sword"},            # 一覧の表の行と列（省略時は最初の2要素）
      "refs": {"ロラン": "assets/unit/roran/{dir}_base.txt"}  # 並べて比べる見本（任意）
    }

`layers` は、向きごとに重なり順が変わるユニットでは {"down": [...], "up": [...], "left": [...], "right": [...]}
のように向きごとに書ける（全部の向きを書く）。
`keep` は compose.py と同じ（["blade", "weapon"] のように色の種類を並べると、その部品の輪郭は、
すぐ下がその種類の画素のとき、そちらを見せる。拳の輪郭を握る柄の上に描かないために使う）。
`z` は compose.py と同じ（front は上に描く、back は透明な画素にだけ描く）。向きごとに変えるときは
{"left": "back"} のように書き、書かなかった向きは front。案の記号は要素をまたいで重ならないようにする。
"""
from __future__ import annotations

import argparse
import itertools
import json
import sys
from dataclasses import dataclass, field, replace
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import palette as palette_mod  # noqa: E402
from compose import ComposeError, Layer, compose_frame, keep_colours  # noqa: E402
from gridfile import BACKGROUND, REPO_ROOT, GridError, load_palette, parse  # noqa: E402

DIRECTIONS = ["down", "up", "left", "right"]
Z_ORDERS = ("front", "back")
MAX_COMBINATIONS = 512
ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#$%&*+-=?@^_~"
TEMPLATE = Path(__file__).resolve().parent / "unit_picker.html"

CONFIG_KEYS = {"unit", "title", "body", "directions", "elements", "default", "matrix", "refs"}
ELEMENT_KEYS = {"label", "variants"}
VARIANT_KEYS = {"label", "layers"}
LAYER_KEYS = {"part", "z", "keep"}


class PickerError(Exception):
    """設定や部品が、組み合わせを作る前提に合わない。"""


@dataclass
class PartLayer:
    part: str          # `{dir}` を含んでよいパス
    z: dict[str, str]  # 向き -> front / back（無い向きは front）
    keep: frozenset[str] = frozenset()  # 色の種類（compose.py の keep と同じ。拳の輪郭を柄の上に描かない）

    def z_for(self, direction: str) -> str:
        return self.z.get(direction, "front")


@dataclass
class Variant:
    label: str
    layers_by_dir: dict[str, list[PartLayer]]  # 向き -> 層（奥→手前の順）


@dataclass
class Element:
    label: str
    variants: dict[str, Variant]


@dataclass
class Picker:
    unit: str
    title: str
    root: Path
    body: str
    directions: list[str]
    elements: dict[str, Element]
    default: dict[str, str]
    matrix: dict[str, str] = field(default_factory=dict)
    refs: dict[str, str] = field(default_factory=dict)

    def path(self, template: str, direction: str) -> Path:
        return self.root / template.replace("{dir}", direction)


def _keys(data, allowed: set[str], where: str) -> None:
    if not isinstance(data, dict):
        raise PickerError(f"{where}: オブジェクトでない")
    unknown = sorted(set(data) - allowed)
    if unknown:
        raise PickerError(f"{where}: 知らないキー {', '.join(unknown)}（使えるのは {', '.join(sorted(allowed))}）")


def _string(value, where: str) -> str:
    if not isinstance(value, str) or not value:
        raise PickerError(f"{where}: 文字列でない")
    return value


def _layer(data, where: str, directions: list[str]) -> PartLayer:
    _keys(data, LAYER_KEYS, where)
    part = _string(data.get("part"), f"{where} の part")
    z = data.get("z", "front")
    by_direction = {d: z for d in directions} if isinstance(z, str) else z
    if not isinstance(by_direction, dict):
        raise PickerError(f"{where}: z は front・back か、向きごとの指定")
    for d, value in by_direction.items():
        if d not in directions:
            raise PickerError(f"{where}: z に知らない向き {d!r}")
        if value not in Z_ORDERS:
            raise PickerError(f"{where}: z は front か back（{value!r} だった）")
    keep = data.get("keep", [])
    if not isinstance(keep, list) or not all(isinstance(c, str) for c in keep):
        raise PickerError(f"{where}: keep は色の種類の配列でなければならない: {keep!r}")
    unknown = [k for k in keep if k not in palette_mod.load().kinds]
    if unknown:
        raise PickerError(f"{where}: keep に色の種類でない名前 {', '.join(unknown)}"
                          "（keep は種類の並び。例 [\"blade\", \"weapon\"]）")
    return PartLayer(part, dict(by_direction), frozenset(keep))


def _layer_list(layers: list, where: str, directions: list[str]) -> list[PartLayer]:
    return [_layer(layer, f"{where}[{i}]", directions) for i, layer in enumerate(layers)]


def load_picker(path: Path, root: Path = REPO_ROOT) -> Picker:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise PickerError(f"{path}: 読めない: {exc}") from None
    except json.JSONDecodeError as exc:
        raise PickerError(f"{path}: JSON として読めない: {exc}") from None

    _keys(data, CONFIG_KEYS, path.name)
    unit = _string(data.get("unit"), "unit")
    body = _string(data.get("body"), "body")
    directions = data.get("directions", DIRECTIONS)
    if not isinstance(directions, list) or not directions or any(d not in DIRECTIONS for d in directions):
        raise PickerError(f"directions は {', '.join(DIRECTIONS)} から選ぶ")

    elements_data = data.get("elements")
    if not isinstance(elements_data, dict) or not elements_data:
        raise PickerError("elements が無いか空")
    elements: dict[str, Element] = {}
    owner: dict[str, str] = {}
    for key, el in elements_data.items():
        where = f"elements の {key}"
        if key.isdigit():  # ページの JS は数字だけのキーを数値順に並べ直すので、書いた順（記号の順）と食い違う
            raise PickerError(f"{where}: 要素の名前を数字だけにできない（ページで並びが変わる）")
        _keys(el, ELEMENT_KEYS, where)
        variants_data = el.get("variants")
        if not isinstance(variants_data, dict) or not variants_data:
            raise PickerError(f"{where}: variants が無いか空")
        variants = {}
        for vid, v in variants_data.items():
            vwhere = f"{where} の {vid}"
            if vid.isdigit():
                raise PickerError(f"{vwhere}: 案の記号を数字だけにできない（ページで並びが変わる）")
            if vid in owner:
                raise PickerError(f"{vwhere}: 案の記号 {vid!r} が {owner[vid]} と重なる")
            owner[vid] = key
            _keys(v, VARIANT_KEYS, vwhere)
            layers = v.get("layers", [])
            if isinstance(layers, list):
                by_dir = {d: _layer_list(layers, f"{vwhere} の layers", directions) for d in directions}
            elif isinstance(layers, dict):
                unknown = [d for d in layers if d not in directions]
                if unknown:
                    raise PickerError(f"{vwhere}: layers に知らない向き {', '.join(unknown)}")
                missing = [d for d in directions if d not in layers]
                if missing:
                    raise PickerError(f"{vwhere}: layers に向き {', '.join(missing)} が無い"
                                      "（向きごとに書くときは全部の向きを書く）")
                by_dir = {}
                for d in directions:
                    if not isinstance(layers[d], list):
                        raise PickerError(f"{vwhere}: layers の {d} が配列でない")
                    by_dir[d] = _layer_list(layers[d], f"{vwhere} の layers の {d}", directions)
            else:
                raise PickerError(f"{vwhere}: layers が配列でも向きごとの指定でもない")
            variants[vid] = Variant(str(v.get("label", "")), by_dir)
        elements[key] = Element(str(el.get("label", key)), variants)

    default = {key: next(iter(el.variants)) for key, el in elements.items()}
    given = data.get("default", {})
    _keys(given, set(elements), "default")
    for key, vid in given.items():
        if vid not in elements[key].variants:
            raise PickerError(f"default の {key}: 案 {vid!r} が無い")
        default[key] = vid

    keys = list(elements)
    matrix = data.get("matrix", {"rows": keys[0], "cols": keys[1]} if len(keys) > 1 else {})
    _keys(matrix, {"rows", "cols"}, "matrix")
    if matrix and set(matrix) != {"rows", "cols"}:
        raise PickerError("matrix には rows と cols の両方を書く")
    for role, key in matrix.items():
        if key not in elements:
            raise PickerError(f"matrix の {role}: 要素 {key!r} が無い")
    if matrix and matrix["rows"] == matrix["cols"]:
        raise PickerError(f"matrix の rows と cols が同じ要素 {matrix['rows']!r}（別々の要素にする）")

    refs = data.get("refs", {})
    if not isinstance(refs, dict):
        raise PickerError("refs: オブジェクトでない")
    for name in refs:
        if not name or "|" in name:
            raise PickerError(f"refs の名前 {name!r}: 空にできず、| を含められない（ページで名前と向きを | でつなぐ）")
    return Picker(unit, str(data.get("title", f"{unit} の部品の組み合わせ")), root, body, list(directions),
                  elements, default, dict(matrix), {k: _string(v, f"refs の {k}") for k, v in refs.items()})


def combinations(picker: Picker) -> list[dict[str, str]]:
    keys = list(picker.elements)
    total = 1
    for el in picker.elements.values():
        total *= len(el.variants)
    if total > MAX_COMBINATIONS:
        raise PickerError(f"組み合わせが {total} 通りあり、{MAX_COMBINATIONS} を超える。案を絞ってから作る")
    picks = [dict(zip(keys, ids)) for ids in itertools.product(*(el.variants for el in picker.elements.values()))]
    seen: dict[str, dict[str, str]] = {}
    for pick in picks:  # 案の記号に - を含めると、別の組み合わせが同じ記号になり、画像が上書きされる
        code = code_of(pick)
        if code in seen:
            raise PickerError(f"組み合わせ {seen[code]} と {pick} が同じ記号 {code} になる（案の記号に - を使わない）")
        seen[code] = pick
    return picks


def code_of(pick: dict[str, str]) -> str:
    return "-".join(pick.values())


class _Encoder:
    """画素を、色の一覧の番号の文字にする（`.` は透明）。"""

    def __init__(self) -> None:
        self.palette = load_palette()
        self.colours: list[str] = []

    def encode(self, rows: list[str], charmap: dict[str, str]) -> str:
        out = []
        for row in rows:
            for ch in row:
                if ch == BACKGROUND:
                    out.append(".")
                    continue
                name = charmap.get(ch)
                if name not in self.palette:
                    raise PickerError(f"文字 {ch!r} の色 {name!r} がパレットに無い")
                hexcode = "#{:02x}{:02x}{:02x}".format(*self.palette[name])
                if hexcode not in self.colours:
                    if len(self.colours) == len(ALPHABET):
                        raise PickerError(f"色が {len(ALPHABET)} を超える")
                    self.colours.append(hexcode)
                out.append(ALPHABET[self.colours.index(hexcode)])
        return "".join(out)


def build_data(picker: Picker) -> dict:
    picks = combinations(picker)
    enc = _Encoder()
    grids: dict[Path, object] = {}

    def grid(path: Path):
        if path not in grids:
            try:
                grids[path] = parse(path)
            except GridError as exc:
                raise PickerError(str(exc)) from None
        return grids[path]

    # 素体と手本は同じ大きさ（32px か 48px）。ページは1つの大きさで全部を描く。部品と素体の違いは compose_frame が止める
    sizes = {(g.width, g.height) for d in picker.directions
             for g in [grid(picker.path(picker.body, d))] + [grid(picker.path(t, d)) for t in picker.refs.values()]}
    if len(sizes) != 1:
        raise PickerError(f"素体と手本の大きさがそろっていない: {', '.join(f'{w}x{h}' for w, h in sorted(sizes))}")
    (width, height), = sizes

    frames, parts, refs = {}, {}, {}
    for d in picker.directions:
        body = grid(picker.path(picker.body, d))
        for pick in picks:
            layers = [(grid(picker.path(layer.part, d)), Layer(picker.path(layer.part, d), layer.z_for(d), keep=layer.keep))
                      for key, vid in pick.items()
                      for layer in picker.elements[key].variants[vid].layers_by_dir[d]]
            try:
                rows, groups = compose_frame(body, layers)
            except ComposeError as exc:
                raise PickerError(f"{code_of(pick)} の {d}: {exc}") from None
            frames[f"{code_of(pick)}|{d}"] = enc.encode(rows, {ch: c for g in groups for ch, c in g})
        for el in picker.elements.values():
            for vid, variant in el.variants.items():
                # 部品だけの絵も、完成のコマと同じ compose_frame で重ねる（z・keep が同じ規則になる）。素体は透明にする
                blank = replace(body, rows=[BACKGROUND * body.width] * body.height, charmap={})
                layers = [(grid(picker.path(layer.part, d)),
                           Layer(picker.path(layer.part, d), layer.z_for(d), keep=layer.keep))
                          for layer in variant.layers_by_dir[d]]
                try:
                    rows, groups = compose_frame(blank, layers)
                except ComposeError as exc:
                    raise PickerError(f"{vid} の {d}: {exc}") from None
                parts[f"{vid}|{d}"] = enc.encode(rows, {ch: c for g in groups for ch, c in g})
        for name, template in picker.refs.items():
            ref = grid(picker.path(template, d))
            refs[f"{name}|{d}"] = enc.encode(ref.rows, ref.charmap)

    return {
        "unit": picker.unit,
        "size": [width, height],
        "directions": picker.directions,
        "elements": {key: {"label": el.label, "variants": {vid: v.label for vid, v in el.variants.items()}}
                     for key, el in picker.elements.items()},
        "default": picker.default,
        "matrix": picker.matrix,
        "alphabet": ALPHABET,
        "colours": enc.colours,
        "frames": frames,
        "parts": parts,
        "refs": refs,
        "grass": "#{:02x}{:02x}{:02x}".format(*enc.palette["ground_grass_base"]),
    }


def write_html(picker: Picker, out: Path) -> Path:
    data = json.dumps(build_data(picker), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    page = TEMPLATE.read_text(encoding="utf-8").replace("__TITLE__", escape(picker.title)).replace("__DATA__", data)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("config", type=Path, help="組み合わせの設定ファイル（JSON）")
    parser.add_argument("--out", type=Path, required=True, help="書き出すページ（.html）")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="設定の中のパスの基準（既定は forge の直下）")
    args = parser.parse_args(argv)
    try:
        picker = load_picker(args.config, args.root)
        count = len(combinations(picker))
        out = write_html(picker, args.out)
    except PickerError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(f"{out}（{count} 通り × {len(picker.directions)} 方向）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
