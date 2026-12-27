# pixel-asset-forge

ドット絵アセットを、テキストグリッドから決定的に生成するリポジトリ。

## 原則

- **グリッドが正、PNG は生成物。** アセットの絵を変えるときに編集するのは
  `assets/**/*.txt` だけ。`build/` 以下の PNG はいつ消してもよく、PNG を直接編集しない。
  **これは絵の入力をグリッドに一本化する規則であって、`tools/` `tests/` `sheets/` `docs/` の
  変更を禁じるものではない**（`tools/` を触ったら下記の unittest を通すこと）。
- **新規アセットを書く前に、必ず `types/<type>/SPEC.md` と `types/<type>/reference/` を読む。**
  絵柄は散文ではなく reference で揃える。
  入力が illust-asset-forge のイラスト（顔と全身絵）のときは、SPEC の「入力がイラストのときの設定シート」で段階 0 を作る。
  `unit` は `reference/` を持たない。手本は `assets/unit/roran/`（部品で組んだ剣と盾のユニット）、複製の土台は `types/unit/base/` の素体（`male_*`・`female_*`）。
  新しい `unit` は `types/unit/SPEC.md` の「描く手順」（確認ポイント CP0〜CP4）どおりに描く。
- **目視の前に `tools/validate.py` を通す。** 行長・未定義文字・パレット外参照は
  機械で落とす。目視はそれを通ってからにする。
- **パレットに色（色見本）を足すなら、描く前に `tools/probe_colors.py` で測る。**
  隣り合わせる**予定**のペアを先に当てて、`has_lightness_edge` か ΔE のどちらかを
  超える色を選んでから描く。描いた後に `check_colors.py` を通しても（実測どおり）
  ほとんど何も拾わないが、描く前に使うと設計の道具になる。草原セットでは樹冠の
  初案が `grass_base` と ΔE 5.9 で、描く前に却下できた。

  ```sh
  tools/probe_colors.py --candidate '#2e8055' --against grass_base grass_hi grass_shadow
  ```
  色を足した後も `tools/check_colors.py` は通すこと。ただし**目視の代替にはならない**
  （実測で、目視が見つけた11件のうちこのチェックが拾えたものは0件）。
- **`tile` 型は1枚の目視では終わらない。`tools/tilemap.py` で3通り見る。**
  どれも `validate.py` と `check_colors.py` を通過する欠陥で、機械チェックは無い。
  1. `--repeat` で継ぎ目（川の初版は境界に暗い帯が出た）
  2. `--repeat` で**反復が格子に見えないか**（`plain` は房が整列して壁紙になった）
  3. `--layout` で組んだマップで**別の物に見えないか**（切り株が木箱、井戸が手提げ桶、
     道標が台に見えた。拡大画像1枚では、自分が何を描いたか知っているので気付けない）
  **目視の締めは必ず `--layout` のマップにすること。**
- **`unit` 型も1枚の目視では終わらない。`tools/sheet.py` のプレビューと、ゲームで動かすこと。**
  1. プレビューの**赤い足元ライン(y=30)**。コマ間で足元や中心が1pxずれるとアニメがガタつくが、
     1コマの拡大画像では絶対に分からない
  2. **ゲームに入れて動かす。** character-tactics は canvas を 0.796倍で描いた実績があり、
     **1〜2pxの線は丸ごと消える**（振りかぶりの剣が消えた）。整数倍で表示される保証は無い。
     **ただし 0.796倍は経過的な課題。** ゲーム側で倍率が掛からないよう修正する予定で、いずれ
     縮小されなくなる。縮小で消えることを理由に絵を変えず、ドット絵単体の品質で描くこと
- **完成したら `tools/contact_sheet.py` を更新する。** 型をまたいだ絵柄のズレはここで見つかる。

## コマンド

```sh
.venv/bin/python tools/validate.py            # 構造の検査（異常時は非ゼロ終了）
.venv/bin/python tools/check_colors.py        # 隣接色の分離度（助言。hard failure のみ非ゼロ）
.venv/bin/python tools/probe_colors.py a b    # 2色が区別できるか（描く前に使う）
.venv/bin/python tools/render.py              # txt -> png（等倍と x8）
.venv/bin/python tools/tilemap.py             # tile を 3x3 で並べる（継ぎ目の確認）
.venv/bin/python tools/tilemap.py --type seabed --layout layouts/sea_stage1.txt  # tile でない型で組む（1 マスに重ねるのは a+b）
.venv/bin/python tools/tilemap.py --unplaced  # どのレイアウトにも置かれていないタイル（あれば終了コード 1）
.venv/bin/python tools/sheet.py sheets/roran.txt  # unit のシートとプレビューを出す
.venv/bin/python tools/sheet_gif.py sheets/roran.txt  # unit の動きを状態ごとの GIF にする（README 2.7）
.venv/bin/python tools/item_check.py          # item の長い持ち物の形が軸 x+y=15 で左右対称か
.venv/bin/python tools/tip_check.py --items checks/items.json  # item のアイコンの刃・鏃の先端が決まり1〜5（types/item/SPEC.md）に合うか。刃の文字は checks/items.json に書く
.venv/bin/python tools/unit_rules.py checks/roran.json  # unit の方針の確認をまとめて走らせる（設定は checks/<ユニット>.json、例外に無い失敗で終了 1）
.venv/bin/python tools/order_check.py checks/roran.json  # 承認された重なり順（ほかに blade_height・still_check・height_check・tip_check・part_chars・eye_check・part_outline・fist_check・head_cover_check・far_fist_check・grip_centre_check。どれも同じ引数。grip_centre_check は拳が柄の真ん中かを武器と拳の部品だけで見る）
.venv/bin/python tools/unit_check.py assets/unit/roran --items GHJRkmns --core assets/part/body/roran  # unit の脚の中心（芯で測る）と増えた切れ目（unit_rules.py が設定ファイルから走らせる）
.venv/bin/python tools/weapon_check.py --help  # 武器と握る手（unit_rules.py が、刃・武器・手の色をパレットの種類 blade・weapon・skin から読んで走らせる。--arm は使わない）
.venv/bin/python tools/body_check.py assets/part/body/roran  # 体（core）の部品を単品で見た「当たり前」: 頭・胴・脚の中心、胴からのはみ出し、輪郭の切れ目、穴
.venv/bin/python tools/hand_mirror.py compose/roran.json  # 攻撃以外のコマで、down と up・left と right の拳の位置が左右反転で合っているか
.venv/bin/python tools/weapon_mirror.py checks/roran.json  # left と right で、拳が握る部品の位置が左右反転で合っているか（攻撃のコマも）
.venv/bin/python tools/hand_outline.py assets/part/fist/roran/sword_hand_down_base.txt  # 拳の部品の輪郭の切れ目を出す（--write で直す）
.venv/bin/python tools/compose.py compose/roran.json --out /tmp/cand   # 素体と部品を重ねて unit のコマを組み立てる（手で直したコマは上書きせず止まる）
.venv/bin/python tools/compose.py compose/roran.json --check   # ロランは全24コマが部品から再現できる（拳が閉じていないと終了 2）
.venv/bin/python tools/compose_page.py --help  # 部品と組んだ結果を層の順に並べる確認ページ（--dirs down,right のようにカンマ区切り）
.venv/bin/python tools/phone_sheet.py order compose/roran.json build/phone  # スマホで見る PNG（部品を奥→手前。今の絵と案を並べる diff・cmp もある。--help）
.venv/bin/python tools/reorder.py compose/roran.json OUT.json left sword,sword_hand,CORE,hair_roran,shield_hand,shield  # ある向きの重なり順だけを変えた compose の設定の写し
.venv/bin/python tools/unit_picker.py PICKER.json --out build/picker/roran.html  # unit の部品の案を組み合わせて選ぶページ（CP1 で必須。設定の形は tools/unit_picker.py の docstring）
.venv/bin/python tools/sets.py                # 16px の部品を組んで物を出す（build/sets/）
.venv/bin/python tools/contact_sheet.py       # build/contact_sheet.png
.venv/bin/python tools/toy_check.py           # toy の大きさ（偶数）・輪郭・余白（types/toy/SPEC.md）
.venv/bin/python tools/export.py MAP DEST     # 対応表どおりにゲームへ書き出す（README 2.10）
.venv/bin/python tools/face_down.py IMG N OUT_PREFIX  # 拡大されたドット絵の顔を N 升に戻す
.venv/bin/python tools/present.py OUT.png A.txt B.txt --ref face.png  # 案を並べて見せる画像
.venv/bin/python -m unittest discover -s tests  # tools/ を触ったとき
```

`tilemap.py --layout layouts/{example,field,castle_interior,objects}.txt` でマップを組む。
新しいセットを作ったら、その全点を置いたレイアウトを `layouts/` に足すこと。`tilemap.py --unplaced` で確かめる。

初回のみ（Python 3.14 を uv で。uv が無ければ先に[インストール手順](https://docs.astral.sh/uv/getting-started/installation/)どおりに入れる）: `uv python install 3.14 && uv venv --python 3.14 .venv && uv pip install --python .venv/bin/python -r requirements.txt`

等倍 PNG は目視には小さすぎる。見るのは `_x8.png` の方。

## グリッドファイル形式

```
# type: face
# size: 32x32
# light: upper-left
# bg: gradient:#1c1834->#323256
# map: o=contour e=face_hair_hi f=face_hair_base g=face_hair_shadow
................................
（size で宣言した行数ぶん続く）
```

- `map` の値は `palette/uses/<型>.json` か `common.json` の用途の色の名前。色は必ずここ経由で参照する（用途の色が色見本 `palette/swatches.json` と種類 `palette/kinds.json` を指す。README 2.1）。
- 用途の色を足すときは、種類と説明を書く。武器の部品は輪郭と刃・武器の種類（盾の部品は輪郭と盾の種類）だけで塗り、それ以外の部品は刃・武器・盾の種類を使わない（`validate.py` が落とす）。
- `.` は背景。`bg` は `transparent` / `#rrggbb` / `gradient:#rrggbb->#rrggbb`。
- `# max_colors: N` を書くと使用色数の上限が検査される（任意）。
- コロンを含まない `#` 行はコメント。コロンを含む行は正しいヘッダでなければ失敗する。

## ミラーで作れるものをコピーで持たない

反転や回転で作れるアセットは、本体を持たない派生ファイルにする（HANDOFF 2.4）。

```
# from: river_ne.txt
# transform: mirror_x
```

変形は `mirror_x` / `mirror_y` / `rotate_180` / `rotate_cw` / `rotate_ccw`。
書かなかったヘッダは由来元から継承する。

**変形は光源を一緒に動かす。** 陰影が変形軸について対称なものにしか使えない。
川は使えるが、顔グラや城には使えない。`unit` にも使わない（`left` と `right` で装備の手前と奥が
入れ替わる。`types/unit/SPEC.md`）。`unit` の派生は `validate.py` が落とす。顔グラや城は機械では検査していない。

## 確認の道具で落ちたら、道具に従って絵を直す（2026-11-03 依頼者）

確認の道具（`checks/<ユニット>.json` と `tools/unit_rules.py` など）は、依頼者が絵を1枚ずつ確かめなくて済むように作っている。

- 道具で落ちたら、道具に従って絵を直して通す。直してよいか、道具の判定を変えてよいかを、途中で依頼者に聞かない
- 依頼者には、道具に従って直し終えた完成品を見せる。途中の失敗の一覧や直し方の案を見せて止まらない
- 例外（`exceptions`・`open_chars`）で落ちた絵を通さない
- `ISSUES.md` に記録済みの原因（道具の不具合と依頼者が決める未確定事項）で落ちたときは、絵を変えない。絵の側で依頼者の決めることを決めてしまうため。`ISSUES.md` に記録し、その記録を添えて完成品を見せる。途中で止めて聞かない
- 道具は常に正しいものとする（2026-11-04 依頼者）。ただし上の `ISSUES.md` に記録済みの原因は例外で、そちらを先に適用する。それ以外で、正しい絵が道具に落ちたように見えても、道具の判定は直さず、絵を直す
- 承認済みの重なり順（`checks/<ユニット>.json` の `orders`）は、絵を直して通す対象ではない。順そのものを変えたいときは、変える前に依頼者に確認する
- 検査を通すための直しが、髪型・服・持ち物の形のような見た目のイメージを変えるときは、「絵のイメージを変えるときは、先に変える場所を赤枠の絵で見せる」（下の節）を先に守る。道具に従って直すのは、イメージを変えない直し（画素のずれ・輪郭の切れ目・部品の位置など）で、形を変える直しは依頼者の指示を受けてから描く
- 古い作り方の絵と食い違っても、部品と道具の側に従う。古い絵は依頼者が全部を見きれていない

## 重なり順で部品が隠れるのは当然。隠れることを課題にしない（2026-11-29 依頼者）

手前の部品が奥の部品（髪の根元・髪留め・武器の先の飾りなど）を隠すのは、重なり順の結果であって欠陥ではない。

- 隠れたこと自体を、課題・判断待ち・確認事項として立てない。隠れる画素の数（`compose_page.py` の赤枠、最終レビューの指摘）が多くても同じ
- 課題にするのは、依頼者が「見えるべき」と言った物が見えないとき、または確認の道具が落ちたときだけ
- 最終レビューの指摘を、そのまま依頼者の判断待ちに写さない。見えなくて困る物かを、自分で判断してから出す
- 承認済みの重なり順は変えない（上の節）。「隠れるから順を変えたい」は変える理由にならない
- 経緯（character-tactics）: 旗の布が後ろ髪の根元と髪留めを 24 コマ中 16 コマで隠すことを判断待ちに立てたところ、依頼者に「並び順で見えなくなるのは当然。パーツが見えなくなることを過剰に心配している」と指摘された

## 絵のイメージを変えるときは、先に変える場所を赤枠の絵で見せる（2026-11-25 依頼者）

髪型・服・持ち物の形のような、見た目のイメージを変える直しは、描く前に認識を合わせる。
- **まず、変えようと思う場所を、赤枠で囲んだ絵で見せる**（今の絵と、赤枠を重ねた絵を並べる。印なしの絵も添える）。何をどう変えるかの短い説明を付ける
- 依頼者の指示（もっと右・左・長く・短く など）を受けてから描く。**描く前に、確認の道具・書き出し・テストを流さない**（描くことが決まってから流す）
- 描いた後は、変えた画素の前後と差分を赤枠で見せる（変えた画素の数も書く）
- 依頼者が「戻して」と言ったときは、戻すのは直前の描画の変更だけ。まず `git status` と `git diff`（未ステージ）・`git diff --cached`（ステージ済み）で、変更の中身と、描画以外の変更・ほかの未コミットの変更が混じっていないかを確かめる。ファイルやコミットを丸ごと戻す `git checkout -- <ファイル>`・`git revert` は、描画だけの変更のときにだけ使う。混じっているときは、描画のぶんの差分だけを取り消し（`git restore -p`、ステージ済みなら `git restore --staged -p` も）、ほかの変更は残す。取り消す前に、何を戻すかを短く伝える

## 新しい機械チェックを思いついたら、まず偽陽性を数える

案の段階で良さそうに見えたチェックが、**3回とも実測して初めて撤回か下方修正に
なっている**。孤立ピクセル検査と継ぎ目チェックは撤回、`check_colors.py` は
しきい値を ΔE 22 から 10 へ。実装したら必ず既存アセット全件に掛けて
偽陽性を数えること。経緯は `docs/2026-09-23-findings.md` の「深いチェックを試して2回落としている」。

## 回帰テストに現役のアートを参照させない

`tests/` から `assets/` の生きているタイルを読むと、そのタイルを描き直したときに
テストが落ちる。実際に `river_v` の作り直しで落ちた。比較したい相手は
`tests/fixtures/` に固定する。`tests/test_no_live_assets.py` が、テストが `assets/` を読むと落とす。
わざと出荷物を確かめるテストは、そのファイルの `ALLOWED` に理由を書く（2026-12-09）。

## 残っている課題は ISSUES.md にある

作業中に見つけて直していないものは `ISSUES.md` にまとめてある。
**新しく見つけたらそこに足すこと。** 報告して終わりにしない。直したら行ごと消す。
README は「リポジトリの使い方」を書く場所なので、課題を書かない。
（将来は GitHub Issues に移す予定。今は件数が多いのでローカルで管理している）

## 部品・設定の名前にキャラクターの名前を使わない（2026-11-25 依頼者）

キャラクターの名前は変わりうるので、部品のフォルダ・ファイル名、`compose/`・`checks/`・`sheets/` の名前と中の部品名には、名前（ryuka・mira・borg のような）を使わず、ゲームの ID を使う（character-tactics の `ally07`・`ally15`・`ally05`。例 `assets/part/hair/ally15/hair_ally15_down_base.txt`、`compose/ally07.json`）。
新しいユニットの部品は ID で作る。サンプルのロランは、ゲームの ID 自体が名前（`roran`）なので付け替えていない。

## 勝手に決めないこと

`docs/HANDOFF.md` の「3. 未確定のこと」を参照。

**確定済み:** 解像度は `face` = 32x32、`item` = 16x16、`tile` = 16x16、`unit` = 32x32、`seabed` = 25x25。`toy` は物ごと（`types/toy/SPEC.md`）。
`tile` はシームレス（全周に輪郭を回さない）。
`unit` は足元 y=30・左右中央・背丈24〜26px で、シート定義は `sheets/` に置く
（`assets/` の下に置くと `validate.py` / `render.py` がグリッドとして読んで落ちる）。

**未確定:** 目指す絵柄、アセットあたりの色数上限（`# max_colors:` は実装済みだが
どのアセットでも未使用）、マスターパレットの具体的な色、
`face` / `item` / `tile` / `unit` / `toy` / `seabed` 以外の型の一覧、未定義の型の解像度、
`tile` をゲームへどう渡すか。必要になったら確認を取る。
`unit` の最小の線幅は決めない（縮小を理由に絵を変えない。倍率はゲーム側で直す。2026-11-05 依頼者）。
