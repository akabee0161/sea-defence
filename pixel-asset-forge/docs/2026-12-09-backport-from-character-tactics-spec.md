# character-tactics の写しで直したものを forge へ戻す（仕様）

作成: 2026-12-09。**このファイルは作成時点のログ**。運用の最新は `README.md` と `CLAUDE.md` と
`types/*/SPEC.md` を見ること。

## 背景と目的

character-tactics は 2026-09-30 に forge の `00ef131` を `pixel-asset-forge/` へ写し、ゲーム専用に自由に直してきた
（写しの `UPSTREAM.md`）。その間に、パレットの作り直し・unit を部品で組む仕組み・確認の道具・item の規約など、
ゲームに依らない改善が写しの側にたまった。character-tactics の作業が一段落したので、それを forge へ戻す。

forge の役割は「エンジン＋サンプルだけを持ち、アセットのテキストとビルドはゲームのリポジトリに置く」（2026-09-28、
character-tactics の issue #6 の⑤）。戻すのは道具・規約・テストと、それを示すサンプルだけで、ゲームのアセットは戻さない。

- 写し: `character-tactics/pixel-asset-forge/`（以下「写し」。character-tactics の `develop` の最新）
- 元: `pixel-asset-forge`（以下「forge」。`main` は `82162a5`）
- 戻す候補の記録: 写しの `UPSTREAM.md`「forge に戻す候補」。ただし記録に無い差分もある（下の表の「未記載」）

**終わった状態:** 下の「入れるもの」が forge の `main` にマージされ、forge の unittest・`validate.py` が通り、
サンプルが新しい仕組みで組めて確認の道具を通る。写しの `UPSTREAM.md` に、戻した候補とその PR が書いてある。

## 目標・目標外・失敗とみなすこと

- 目標: 写しの道具・規約・テストのうち、ゲームに依らないものを forge で使える形にする
- 目標外: forge と写しを同じ内容にすること。写しを forge に差し替えること（写しはこの後もゲーム専用に直してよい）。
  forge に新しい機能を足すこと（写しに無いものは作らない）
- 失敗とみなすこと:
  - forge に character-tactics 専用のもの（ユニット 40 体・ステージのタイル・敵のレシピ・ゲームの設定ファイルを読む前提の道具）が入る
  - パレットの作り直しで、forge のサンプルの PNG の画素が変わる（名前を替えるだけで、色は 1 画素も変えない）
  - 戻した道具が `character-tactics` の名前やゲームのパスを前提にしたまま残り、forge だけでは動かない

## 制約

- forge の原則（`CLAUDE.md`）に従う: グリッドが正、テストは `assets/` を読まない（A6 で道具が入る）、`tools/` を触ったら unittest を通す
- Python 3.14・uv の venv（forge の README のとおり）
- 写しの道具は、写しで通っているテストごと持ってくる。forge に合わせて直すのは、パス・説明文・サンプルの名前と、下の 2 つだけにとどめ、判定は変えない【私】
  - **テストの入力の色名:** 写しのテストの一部（`test_unit_picker`・`test_body_check`・`test_head_cover_check`・`test_part_outline`・
    `test_weapon_check`・`test_hand_outline` など）は、リポジトリの本物のパレットを読み、forge に入れない色（`clothes_blue_base`・
    `hair_ashblue_base`・`skin_ruddy_base` など）を使っている。テスト用の色をパレットに残さず、**テストの色名を、forge にある同じ種類の色に替える**
    （値を確かめているテストは期待値も替える）。テストが確かめる判定は変えない
  - **入れない道具からの import:** `weapon_check.py`・`hand_outline.py`（と `test_weapon_check.py`）は、入れない `enemy_build.py` の
    `read_frame`・`serialize_frame`・`EnemyError` を使っている。**この 3 つを小さな共通のファイル（例 `tools/frame_io.py`）へ移し**、
    `enemy_build.py` は入れない。中身は写しのまま動かすだけにする。写しの側は直さない
- コミットは forge の既存の形（Conventional Commits＋日本語の要約）

## 進め方（決定: 依頼者 2026-12-09）

考えた案:

| 案 | 中身 | 得失 |
|---|---|---|
| **1（採用）** | 順番のある PR 3 本 | 1 本ずつレビューできる大きさになる。パレットが先に入るので、後の PR は写しの道具をほぼそのまま持ってこられる |
| 2 | 1 本の PR | PR の出し入れは 1 回。差分が数百ファイルになり、レビューしづらい |
| （外した案） | forge の `master.json` のまま道具を戻す | 写しの道具の大半が新しいパレットを読むので、戻すたびに書き直しになる。A1 で新しいパレットに決めたので外した |

PR は forge の `main` に向け、1 本目がマージされてから 2 本目、2 本目の後に 3 本目を出す。

## 入れるもの

印: 【依】依頼者が決めた（2026-12-09）。【私】依頼者に一任された判断（違えば依頼者が直す）。

### PR 1: パレット

- **A1 パレットを色見本・種類・用途の色の 3 つに分ける【依】**
  - 写しの `palette/swatches.json`・`palette/kinds.json`・`palette/uses/{common,face,item,tile,unit}.json`、
    読み込みの `tools/palette.py`、色の名前を書き換える `tools/palette_migrate.py`
  - `tools/gridfile.py`・`validate.py`・`check_colors.py`・`probe_colors.py` の対応（写しのとおり）。
    `validate.py` のうち、用途の色の型の検査はここで入れる。部品のフォルダ（`assets/part/`）と素体に掛ける色の決まりは PR 3 で入れる
  - `palette/master.json` を消す
  - forge のサンプル全部（`assets/tile/`・`assets/item/chest.txt`・`assets/unit/roran/`・`types/face/reference/knight.txt`・
    `types/unit/base/male_*`・`tests/fixtures/`）の `# map:` を、`palette_migrate.py` で用途の色の名前に書き換える。
    **対応表は forge 用に新しく作り、書き換えに使うだけでコミットしない【私】。** 写しの `docs/palette-migration.json` は
    character-tactics のパスごとの決まり（約 2500 行）で、forge の一枚絵のロラン・素体・knight・fixtures の分を持たないので、入れない。
    forge 用の表は、写しの表の決まり（古い色名→用途の色）を手本に、forge のファイルごとに作る。`palette_migrate.py` の README の説明は、
    表の形だけを書き、写しの表を指さない
  - **用途の色と色見本は、forge のファイルが使う分だけにする【私】。** 写しで character-tactics のために足した色
    （`magic_*`・`auburn_*`・`plate_*`・`hair_auburn_*`・`armor_grey_*`・`armor_gold_*` など）は入れない。
    `validate.py` の「使われていない用途の色・色見本」の報告で確かめる。PR 2・3 でサンプルが増えたら、その分の色をその PR で足す
  - **画素が変わらないことを確かめる:** 書き換えの前と後で `render.py` の PNG を全部比べ、1 画素も違わないこと
- **A2 色見本の名前を見た目に合わせる【依】:** 金色の `metal_*` を `gold_*` に、刃・兜・盾・矢尻などが指す色を同じ値の `steel_*` に（写しのとおり）。
  タイルの石は `stone_*` のまま。色の値は変えない
- ISSUES.md: 「剣が `stone_*`、盾が `metal_*`」「`knight` の瞳孔が輪郭に同化」（写しは瞳孔を輪郭の色見本を指す用途にして解いた）の行を消す。
  `check_colors.py` が既定で失敗する行も、knight が解ければ消す。「パレットを差し替えられない」は写しの文に合わせる
- README・CLAUDE.md・`docs/HANDOFF.md`: パレットの説明を写しのとおりに（README 2.1、CLAUDE.md のグリッドファイル形式）

### PR 2: 小さな直しと見る道具・item の規約

- **A3【依】** `tools/export.py`: 書き出し先がシンボリックリンクなら止める・`build/` を消せないときは描き直す前に `FAIL` で止める。
  テスト `test_a_symbolic_link_in_the_destination_is_not_followed` も。`enemy_build` の呼び出しは入れない
- **A4【依】** `tools/sheet.py`: `# frames:` の宣言と列数の検査、足の行を `frame - 2` にして 48px のコマに対応、待機の 2 コマ目の名前を
  `breathe` から `idle2` に。サンプルの `assets/unit/roran/*_breathe.txt` を `*_idle2.txt` に改名し、`sheets/roran.txt` を直す
  （PR 3 でロランを差し替えるが、PR 2 の時点で forge が通るようにここで直す）。ISSUES の「列数を検査しない」「breathe の名前」の行を消す
- **A5【依】** `validate.py` の unit の派生（`# from:`／`# transform:`）の禁止、`tilemap.py --unplaced`
- **A6【依】** `tests/test_no_live_assets.py`、川の派生のテストの入力を `tests/fixtures/river_*.txt` に固定（写しのとおり）。
  ISSUES の「`RiverDerivationTest` が現役の川を読む」の行を消す。forge のほかのテストが `assets/` を読んでいたら、写しと同じく fixtures に移すか `ALLOWED` に理由を書く
- **B1【依】** `tools/sheet_gif.py`。速さの既定値はそのまま、説明から character-tactics の名前を外す
- **B3【依】** `tools/present.py`・`tools/face_down.py`
- **D1【私】** item の規約: `types/item/SPEC.md`、`tools/item_check.py`（軸 x+y=15 についての対称）、サンプル `assets/item/sword.txt`・`bow.txt`。
  SPEC から character-tactics の issue 番号などの経緯を外すか「経緯」の節にまとめる。ISSUES の「item の SPEC が無い」を写しの文に合わせる
- ISSUES.md に足す（写しで見つけた汎用の課題）: 行の長さがそろわないグリッドを回転すると `IndexError`（`gridfile.py`）、テストが /tmp に一時ファイルを残す
- 写しで直っている既存テスト（`test_check_colors`・`test_probe_colors`・`test_sets`・`test_sheet`・`test_tilemap`・`test_tools`）の差分のうち、
  この PR の道具に関わるものを持ってくる
- 戻した道具の README（2.7 など）・CLAUDE.md の「コマンド」への案内

### PR 3: unit を部品で組む仕組みと確認の道具【依】

- **組み立て:** `tools/compose.py`・`unit_picker.py`・`unit_picker.html`・`compose_page.py`・`reorder.py`・`phone_sheet.py`、`unit_scale.py`
- **確認の道具:** `unit_rules.py`・`unit_config.py` と、それが走らせる道具すべて（写しの `unit_rules.py` が呼ぶものを数えて全部入れる。
  `order_check`・`blade_height`・`still_check`・`height_check`・`tip_check`・`tip_rule`・`part_chars`・`eye_check`・`part_outline`・
  `fist_check`・`far_fist_check`・`head_cover_check`・`grip_centre_check`・`body_check`・`weapon_check`・`weapon_mirror`・`unit_check` など）、
  `hand_mirror.py`・`hand_outline.py`。`tip_check --items` の設定 `checks/items.json`（剣と弓）
- `validate.py` の部品の色の決まり（武器の部品は輪郭と刃・武器の種類だけ、盾は輪郭と盾だけ、ほかの部品と素体は刃・武器・盾を使わない）
- テスト: 上の道具の `tests/test_<道具>.py` と `tests/unit_fixture.py`、要る fixtures
- **素体:** 写しの `types/unit/base/male_*`（地肌の頭・拳なし・筒の胴）と `female_*`（新規）
- **サンプルのロランを、部品で組んだロランに替える【私】:** `compose/roran.json`・`checks/roran.json` と、そこから参照される部品
  （`assets/part/body/roran/`・`hair/roran/`・`fist/roran/`、`assets/part/equip/{sword,shield}/` のうちロランの設定が参照するファイルだけ）、
  組んだコマ `assets/unit/roran/`・`sheets/roran.txt`。今の一枚絵のロランは消す。
  写しのロランそのままなので、剣の鍔が木・柄頭が赤い宝石・盾の形など、写しで直した見た目もそのまま入る
  （部品から描き直さないかぎり分けられないため。写しの部品は承認済みの絵）。足りない用途の色はこの PR で足す
- **unit の SPEC（`types/unit/SPEC.md`）:** 汎用の節を写しから入れる【私】。描く手順（CP0〜CP4）・部品で組む規約・部品と設定の置き場・自己チェック・
  色の決まり・武器を描く決まり・弓と短剣の持ち方・入力がイラストのときの設定シート・脚に着ける物は芯の脚に描く・48px のコマの比率・アニメの規約・目視の手順。
  **各ユニットの節は、サンプルのロランの節だけを残し、ほか（イネス・ボルグ・ミスト・ガウ・ガルム・仲間たち）は入れない。**
  汎用の節の中で character-tactics のユニットを例に挙げている所は、ロランか一般の言い方に直す。直せない所（イネスの弓の座標など）は、
  「character-tactics のイネスで決めた」と出どころを書いて残す
- CLAUDE.md: 写しの「確認の道具で落ちたら、道具に従って絵を直す」「重なり順で部品が隠れるのは当然」「絵のイメージを変えるときは、先に赤枠の絵で見せる」
  「部品・設定の名前にキャラクターの名前を使わない」の節と、道具の「コマンド」。ユニットごとの `compose.py --check` の行はロランだけ
- ISSUES.md: 写しの課題のうち道具の課題（`weapon_check.py` が色名とコマ名を検査しない、眼帯の色の目を `eye_check.py` が調べない）を足す。
  「`unit` が 1 体しか無い」「素体は一旦これで良いの暫定」「SPEC の胴は base のまま」などは、写しの状態に合わせて消すか直す
- README: 2.7 に部品で組む流れ（素体→部品→`compose.py`→確認の道具→`sheet.py`）を足す

### PR の後: 写しの記録

character-tactics の写しの `UPSTREAM.md` の「forge に戻す候補」の各行に、戻したかどうかと forge の PR を書き足す
（character-tactics の機能ブランチから `develop` への PR）。戻さないと決めたものは、この仕様の「入れないもの」を指す。

## 入れないもの【私】

| もの | 理由 |
|---|---|
| `anim_compare.py` | コマ数と速さを、ゲームのユニット設定（`assets/units/<ユニット>.json`）から読む前提で、その指定が必須 |
| `ground_check.py` | ゲームの `ground-tiles.json` を読む前提 |
| `enemy_build.py`・`enemy_gallery.py`・`enemy/`・`export.py` の敵の呼び出し | character-tactics の敵のレシピと型に結び付いている |
| `layers.py`・`cut_layers.py`・`parts_export.py`・`gen/` | 完成した絵から部品を切り出すときに一度だけ使った道具 |
| tile の SPEC に足した節（ステージごとの家族、32px の物のセットの決めごと） | character-tactics の 1 マス（16px を 2×2）とステージの話。forge には「物のセット（32px）」の節が既にある |
| ゲームのアセット | ユニット 40 体（ロラン以外）と部品、`sheets/` のロラン以外、`compose/`・`checks/` のロラン以外、ステージのタイル・`layouts/` 8 枚・`sets/` 18 個、写しの `docs/palette-migration.json` |
| ゲーム専用の課題 | セラの杖・リュカの髪・耳・`ground-tiles.json`・`gen/` の古い色名・敵の再生ページ |

## 作り手に任せること

- 各 PR の中のコミットの分け方
- 写しのファイルを持ってくる方法（ファイルごとのコピーか、パッチの適用か）
- 説明文から character-tactics の名前を外すときの言い回し
- 写しと forge の両方で変わっていたファイル（`README.md`・`CLAUDE.md`・`ISSUES.md`・`docs/HANDOFF.md`）の合わせ方。
  forge にしか無い記述（`95c2501`・`ad734ee`・`82162a5` の分）を消さないこと
