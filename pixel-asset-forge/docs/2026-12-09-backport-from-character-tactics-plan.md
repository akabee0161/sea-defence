# character-tactics の写しから forge へ戻す 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

作成: 2026-12-09。**このファイルは作成時点のログ**。

**Goal:** character-tactics の写しで直した道具・規約・テストのうち、ゲームに依らないものを、順番のある PR 3 本で forge に入れる。

**Architecture:** 新しいコードは書かず、写しのファイルを持ってきて forge に合わせる作業。PR 1 でパレットを 3 つに分け、forge のサンプルを新しい色の名前へ書き換える。PR 2 で小さな直し・見る道具・item の規約を入れる。PR 3 で unit を部品で組む仕組みと確認の道具を入れ、サンプルのロランを部品で組んだものに替える。

**Tech Stack:** Python 3.14（uv の venv）、Pillow、unittest

**Spec:** `docs/2026-12-09-backport-from-character-tactics-spec.md`（必ず先に読む。【依】【私】の印と「入れないもの」の表が、何を持ってくるかの正）

## Global Constraints

- 写し: `/home/ubuntu/workspace/character-tactics/pixel-asset-forge/`（以下 `$CT`）。forge: `/home/ubuntu/workspace/pixel-asset-forge/`（以下 `$F`）。写しは読むだけで、書き換えない（Task 16 の `UPSTREAM.md` だけは例外）
- 写しのファイルは、写しで通っているテストごと持ってくる。直してよいのは、パス・説明文・サンプルの名前、テストの入力の色名（forge にある同じ種類の色へ）、`enemy_build.py` の 3 関数の移動だけ。判定は変えない
- forge のサンプルの PNG の画素を変えない（PR 1・PR 2。PR 3 のロランの差し替えだけは見た目が変わってよい）
- forge に入れないもの（spec「入れないもの」）: `anim_compare.py`・`ground_check.py`・`enemy_build.py`・`enemy_gallery.py`・`enemy/`・`layers.py`・`cut_layers.py`・`parts_export.py`・`gen/`、ロラン以外のユニット・部品・`compose/`・`checks/`、ステージのタイル・写しで足した `layouts/`・`sets/`、写しの `docs/palette-migration.json`、tile の SPEC に足した節
- 用途の色・色見本は、forge のファイルが使う分だけ（`validate.py` が「使われていない」と言わない状態）
- コミットは Conventional Commits＋日本語の要約。git の author は akabee0161（`git config user.name` で確かめる）
- PR を作る前に依頼者に確かめる。マージは依頼者の合図を待つ。PR の説明は「概要・変更点・結果・リスク・確かめたこと」
- push の前に `$F/HANDOVER.md` の `## 進捗` を今の状態に直す（`~/.claude/rules/progress.md`）
- 各タスクの終わりに、forge で次の 2 つが通ること:
  `.venv/bin/python -m unittest discover -s tests` と `.venv/bin/python tools/validate.py`

## Review Focus

1. **写しの色見本の値が forge の `master.json` と違う色:** 写しで値を変えた色見本を forge のサンプルが使うと、名前は合っても画素が変わる。Task 3 の画素の比較で必ず見つけ、forge の値に戻す
2. **パレットを絞った後に、テストが消した色を読む:** テストの一部は本物のパレットを読む。Task 3・14 で、消した色名を `grep` してテストから無くす
3. **character-tactics の名前・パスが残る:** 説明文・既定値・README に `character-tactics`・`../assets/units`・`ground-tiles`・`ines`・`gau`・`mist`・`garum`・`ally` が残ると、forge だけで読む人が迷う。各 PR の最後の Task で `grep` する
4. **forge にしか無い記述を消す:** README・CLAUDE.md・ISSUES.md を写しで上書きすると、forge の `95c2501`（uv・3.14）・`ad734ee`/`82162a5`（export の README 2.10・`probe_colors.py --pairs` の課題）が消える。上書きせず、入れる節だけを足す
5. **ロラン 1 体しか無い forge で確認の道具が他のユニットを前提にする:** `checks/roran.json`・`unit_rules.py`・テストが、他のユニットの部品・敵の素体のパスを指していると forge で落ちる。Task 13・14 で `unit_rules.py checks/roran.json` を forge で通す

---

## 準備

### Task 0: venv を 3.14 にし、書き換え前の PNG を取っておく

**Files:** なし（`$F/.venv` は git 管理外）

- [ ] **Step 1:** forge の venv が 3.12 なので、README のとおり 3.14 で作り直す。
  Run: `cd $F && rm -rf .venv && uv python install 3.14 && uv venv --python 3.14 .venv && uv pip install --python .venv/bin/python -r requirements.txt && .venv/bin/python --version`
  Expected: `Python 3.14.x`
- [ ] **Step 2:** ブランチを最新の main に載せる。
  Run: `git switch feat/backport-from-character-tactics && git rebase main`
  （このブランチを PR 1 に使う。仕様と計画のコミットも PR 1 に入る）
- [ ] **Step 3:** 書き換え前の PNG を取っておく。
  Run: `.venv/bin/python tools/render.py && .venv/bin/python tools/sets.py && .venv/bin/python tools/sheet.py sheets/roran.txt && mkdir -p $SCRATCH/before && cp -r build/. $SCRATCH/before/`
  （`$SCRATCH` はセッションの scratchpad。PNG はコミットしない）
- [ ] **Step 4:** テストが通る出発点を確かめる。
  Run: `.venv/bin/python -m unittest discover -s tests 2>&1 | tail -3`
  Expected: `OK`

---

## PR 1: パレット（ブランチ `feat/backport-from-character-tactics`）

### Task 1: パレットの読み込みと道具を持ってくる

**Files:**
- Create: `palette/swatches.json`・`palette/kinds.json`・`palette/uses/{common,face,item,tile,unit}.json`（まず `$CT/palette/` から丸ごと写す。Task 3 で絞る）
- Create: `tools/palette.py`・`tools/palette_migrate.py`、`tests/test_palette.py`・`tests/test_palette_migrate.py`
- Modify: `tools/gridfile.py`・`tools/validate.py`・`tools/check_colors.py`・`tools/probe_colors.py`、`tests/test_check_colors.py`・`tests/test_probe_colors.py`、`tests/test_validate.py`（新規）

**Interfaces:**
- Produces: `palette.load(root: Path = PALETTE_DIR) -> Palette`（`Palette.swatches`・`uses`・`rgb(name)`・`kind_of(name)`・`allowed(type)`）。`gridfile.load_palette(root=PALETTE_DIR) -> dict[str, tuple[int,int,int]]`（用途の色の名前 → RGB。呼び出し側は今までどおり）。`validate.unused(pal, used) -> (set, set)`

- [ ] **Step 1:** `$CT` の上の各ファイルを写す。次のものは入れない:
  - `gridfile.py` の `load_colours()`（`enemy_build` 専用）と、unit の派生の禁止の 3 行（A5。Task 7 で入れる）
  - `validate.py` の `palette_rules()` のうち `assets/part/` と `types/unit/base` に掛ける分岐（部品の色の決まり。Task 12 で入れる）。型の検査（`pal.allowed(grid.type)`）と `unused()` は入れる
  - `tests/test_validate.py` のうち、上の 2 つを確かめるテスト（`test_weapon_part_*`・`test_shield_part_*`・`test_head_part_*`・`test_unit_base_*`・`test_composed_unit_frame_may_use_weapon`）は、Task 12 まで写さない
- [ ] **Step 2:** テストを流す（この時点ではサンプルがまだ古い色の名前なので、`validate.py` は落ちてよい）。
  Run: `.venv/bin/python -m unittest tests.test_palette tests.test_palette_migrate tests.test_validate tests.test_check_colors tests.test_probe_colors`
  Expected: `OK`。落ちるテストがあれば、テストが本物のパレット・`assets/` を読んでいないかを見る
- [ ] **Step 3:** Commit: `feat: パレットを色見本・種類・用途の色に分けて読む palette.py と、色の名前を書き換える palette_migrate.py を足す（character-tactics から）`

### Task 2: forge のサンプルを用途の色の名前に書き換える

**Files:**
- Modify: `assets/**/*.txt`・`types/face/reference/knight.txt`・`types/unit/base/male_*.txt`・`tests/fixtures/*.txt`、テストのコードの中の色名
- Delete: `palette/master.json`
- 対応表: `$SCRATCH/forge-palette-migration.json`（コミットしない）

**Interfaces:**
- Consumes: `palette_migrate.py MAPPING.json [--write] [targets ...]`（Task 1）。対応表の形は `palette_migrate.load_mapping()` の docstring と `$CT/docs/palette-migration.json`

- [ ] **Step 1:** forge 用の対応表を作る。古い色名ごとに、写しの表で同じ古い名前がどの用途の色になったかを手本に、forge のパス（`assets/tile/`・`assets/item/`・`assets/unit/roran/`・`types/`・`tests/fixtures/`）の規則を書く。剣・兜・盾など装備の色は、A2 のとおり `steel_*`・`gold_*` を指す用途の色にする
- [ ] **Step 2:** 書き換えずに流して、決まらない名前が無いことを確かめる。
  Run: `.venv/bin/python tools/palette_migrate.py $SCRATCH/forge-palette-migration.json assets types tests/fixtures`
  Expected: 決まらない名前の報告が 0 件
- [ ] **Step 3:** `--write` で書き換え、`palette/master.json` を消す。テストのコードに古い色名が残っていれば同じ用途の色に替える（`grep -rn "master.json\|stone_hi\|metal_base" tools tests` で 0 件）
- [ ] **Step 4:** Run: `.venv/bin/python tools/validate.py` → Expected: 終了コード 0
- [ ] **Step 5:** Commit: `refactor: サンプルとテストの色を用途の色の名前に移し替え、master.json を消す`

### Task 3: パレットを forge が使う分に絞り、画素が変わらないことを確かめる

**Files:** Modify: `palette/swatches.json`・`palette/kinds.json`・`palette/uses/*.json`

- [ ] **Step 1:** `validate.py` が出す「使われていない用途の色・色見本」をすべて消す。テストが読む色が消えたら、テストの色名を forge にある同じ種類の色に替える（Global Constraints）
- [ ] **Step 2:** 書き換え後の PNG を作り、Task 0 の PNG と画素で比べる。
  Run: `rm -rf build && .venv/bin/python tools/render.py && .venv/bin/python tools/sets.py && .venv/bin/python tools/sheet.py sheets/roran.txt`、続けて `$SCRATCH/before/` と `build/` の同じパスの PNG を Pillow で全部比べる小さなスクリプト（`$SCRATCH` に置く）
  Expected: 違う PNG が 0 枚、片方にしか無い PNG が 0 枚
- [ ] **Step 3:** 違う PNG があれば、その色見本の値を forge の `master.json`（`git show main:palette/master.json`）の値に戻し、Step 2 をやり直す（Review Focus 1）
- [ ] **Step 4:** Run: `.venv/bin/python tools/check_colors.py; echo $?` → Expected: `0`（knight の瞳孔は輪郭の色見本を指す用途になったので、hard failure が消える）。unittest と `validate.py` も通す
- [ ] **Step 5:** Commit: `refactor: パレットを forge のサンプルが使う色だけにする`

### Task 4: パレットの説明と課題（PR 1 の締め）

**Files:** Modify: `README.md`（2.1 と色の説明）・`CLAUDE.md`（原則のパレットの行・グリッドファイル形式）・`docs/HANDOFF.md`・`ISSUES.md`・`HANDOVER.md`

- [ ] **Step 1:** 写しの README 2.1・CLAUDE.md「グリッドファイル形式」のパレットの説明を、forge の文に**足す・差し替える**（上書きしない。Review Focus 4）。部品の色の決まりの文（武器の部品は〜）は Task 15 まで入れない
- [ ] **Step 2:** ISSUES.md: 「剣が `stone_*`、盾が `metal_*`」「`knight` の瞳孔が輪郭に同化」「`check_colors.py` が既定の実行で毎回失敗する」を消し、「パレットを差し替えられない」を写しの文にする。写しの「色見本 `hair_hi` と `cloth_hi` が同じ値」の行は、forge のパレットに両方が残っていれば足す
- [ ] **Step 3:** 確かめる: `grep -rn "master.json" README.md CLAUDE.md docs/HANDOFF.md tools tests` が 0 件（`docs/` の日付付きのログは除く）。`grep -n "uv\|3.14\|2.10" README.md CLAUDE.md` で forge の記述が残っている
- [ ] **Step 4:** `HANDOVER.md` の進捗を「2. パレット（PR 1） ← 今ここ」「段階: 実装（17 タスク中 4）」に直す
- [ ] **Step 5:** Commit: `docs: パレットの新しい構成を README・CLAUDE.md に書き、解けた課題を消す`
- [ ] **Step 6:** 依頼者に PR 1 の作成を確かめ、push して `main` 向けの PR を作る。マージは依頼者の合図を待つ

---

## PR 2: 小さな直しと見る道具・item の規約（ブランチ `feat/backport-small-tools`、PR 1 のマージ後の `main` から）

### Task 5: `export.py` の 2 つの直し（A3）

**Files:** Modify: `tools/export.py`・`tests/test_export.py`

- [ ] **Step 1:** `$CT/tests/test_export.py` の `test_a_symbolic_link_in_the_destination_is_not_followed` を写し、`build/` を消せないときに `FAIL` で止まり終了コード 1 のテストを足す（写しに無ければ、`shutil.rmtree` を `OSError` にする mock で）
- [ ] **Step 2:** Run: `.venv/bin/python -m unittest tests.test_export` → Expected: 新しいテストが FAIL
- [ ] **Step 3:** `$CT/tools/export.py` の 2 か所（`destination.is_symlink()` の検査、`rmtree` の `try`）を入れる。`import enemy_build` と敵のシートの `lambda` は入れない
- [ ] **Step 4:** 同じコマンドで PASS
- [ ] **Step 5:** Commit: `fix: export.py で書き出し先のシンボリックリンクを拒み、build/ を消せないときは描き直す前に止める`

### Task 6: `sheet.py` の列数の検査・48px・idle2（A4）

**Files:** Modify: `tools/sheet.py`・`tests/test_sheet.py`・`sheets/roran.txt`。Rename: `assets/unit/roran/{down,up,left,right}_breathe.txt` → `*_idle2.txt`

**Interfaces:** Produces: `sheet.read_frames_declaration(path) -> dict[str,int] | None`、`sheet.check_columns(rows, declared) -> list[str]`、`sheet.foot_y(frame: int) -> int`（`frame - 2`）

- [ ] **Step 1:** `$CT/tests/test_sheet.py` の差分（`# frames:` の宣言・列数・48px の足の行）を写す。Run: `.venv/bin/python -m unittest tests.test_sheet` → FAIL
- [ ] **Step 2:** `$CT/tools/sheet.py` を写す。説明文のゲームのパス（`character-tactics src/render/sprites.ts`）は「ゲーム側も同じ余白で描く想定」のような一般の言い方に直す
- [ ] **Step 3:** `git mv` で 4 ファイルを改名し、`sheets/roran.txt` の名前を直し、`# frames:` の行（写しの `sheets/roran.txt` と同じ値）を足す
- [ ] **Step 4:** Run: unittest 全部・`.venv/bin/python tools/sheet.py sheets/roran.txt` → 通る。シートの PNG が Task 0 と画素で同じ
- [ ] **Step 5:** ISSUES.md の「`sheet.py` が列数を検査しない」「`breathe` という名前と中身が合っていない」を消す
- [ ] **Step 6:** Commit: `feat: sheet.py が # frames: の宣言で列数を検査し、48px のコマに対応する。待機の 2 コマ目を idle2 に改名`

### Task 7: unit の派生の禁止と `tilemap.py --unplaced`（A5）

**Files:** Modify: `tools/gridfile.py`（Task 1 で外した 3 行）・`tools/tilemap.py`、`tests/test_validate.py` か `tests/test_tools.py`・`tests/test_tilemap.py`

- [ ] **Step 1:** 写しのテスト（unit の `# from:` が落ちる、`--unplaced` が置かれていないタイルを出して終了コード 1）を写す → FAIL を確かめる
- [ ] **Step 2:** 写しのコードを入れる → PASS
- [ ] **Step 3:** Run: `.venv/bin/python tools/tilemap.py --unplaced` → Expected: ISSUES.md の 11 点（`bridge_v` `dirt` `fence_v` `mountain_{ne,nw,se,sw}` `path_sw` `path_t_{n,s,w}`）と終了コード 1
- [ ] **Step 4:** CLAUDE.md の「機械では検査していない」を写しの文（unit の派生は `validate.py` が落とす）に、コマンドに `--unplaced` を足す。ISSUES の 11 点の行に `--unplaced` の一文を足す
- [ ] **Step 5:** Commit: `feat: validate が unit の派生を落とし、tilemap.py --unplaced で置かれていないタイルを出す`

### Task 8: テストが現役のアセットを読まない（A6）

**Files:** Create: `tests/test_no_live_assets.py`、`tests/fixtures/river_{ne,nw,se,sw}.txt` など写しの fixtures。Modify: `tests/test_tools.py` ほか

- [ ] **Step 1:** `$CT/tests/test_no_live_assets.py` を写す。Run: `.venv/bin/python -m unittest tests.test_no_live_assets` → forge の `RiverDerivationTest` が `assets/` を読むので FAIL
- [ ] **Step 2:** 写しのとおり、川のテストの入力を `tests/fixtures/` に移す（出荷する川の派生の宣言の検査は残し、`ALLOWED` に理由を書く）。ほかに落ちるテストも同じに
- [ ] **Step 3:** unittest 全部が PASS
- [ ] **Step 4:** CLAUDE.md「回帰テストに現役のアートを参照させない」に写しの最後の 2 文を足す。ISSUES の `RiverDerivationTest` の行を消す
- [ ] **Step 5:** Commit: `test: テストが assets/ を読むと落とす test_no_live_assets を足し、川のテストの入力を fixtures に固定する`

### Task 9: 見る道具 `sheet_gif.py`・`present.py`・`face_down.py`（B1・B3）

**Files:** Create: `tools/sheet_gif.py`・`tools/present.py`・`tools/face_down.py`、`tests/test_sheet_gif.py`・`tests/test_present_face_down.py`。Modify: `README.md` 2.7・`CLAUDE.md` のコマンド

- [ ] **Step 1:** テストを写す → FAIL（モジュールが無い）
- [ ] **Step 2:** 道具を写す。`sheet_gif.py` の速さの既定値（待機 4fps・歩き 8fps・攻撃 6fps）はそのまま、「character-tactics がロランを再生する速さ」の説明を「既定値。ゲームの速さに合わせて `--fps` で替える」に直す
- [ ] **Step 3:** PASS。`.venv/bin/python tools/sheet_gif.py sheets/roran.txt` が GIF を 3 つ作る
- [ ] **Step 4:** README 2.7・CLAUDE.md のコマンドに 3 つの道具の行を足す
- [ ] **Step 5:** Commit: `feat: シートの動きを GIF にする sheet_gif.py と、案を並べる present.py・顔を元の画素に戻す face_down.py を足す`

### Task 10: item の規約（D1）と課題（PR 2 の締め）

**Files:** Create: `types/item/SPEC.md`・`tools/item_check.py`・`tests/test_item_check.py`・`assets/item/sword.txt`・`assets/item/bow.txt`。Modify: `palette/*`（剣・弓が使う色だけ足す）・`README.md`（型の表）・`CLAUDE.md`・`ISSUES.md`・`HANDOVER.md`

- [ ] **Step 1:** `tests/test_item_check.py`（と要る fixtures `tip_item_*.txt` のうち item_check が使うもの）を写す → FAIL。道具を写す → PASS
- [ ] **Step 2:** `sword.txt`・`bow.txt` を写し、`validate.py` が通るまで、2 点が使う用途の色・色見本だけを写しから足す。`item_check.py` が 2 点で通る
- [ ] **Step 3:** `types/item/SPEC.md` を写し、character-tactics の issue 番号などの経緯を「経緯」の節にまとめる
- [ ] **Step 4:** ISSUES.md: 「item の SPEC・reference が無い」を写しの文に。写しの「行の長さがそろわないグリッドを回転すると `IndexError`」「テストが一時ファイルを /tmp に残す」の 2 行を足す
- [ ] **Step 5:** 確かめる（Review Focus 3）: `grep -rnE "character-tactics|\.\./assets/units|ground-tiles|\b(ines|gau|mist|garum|ally[0-9]+)\b" tools tests types README.md CLAUDE.md` で、PR 2 で入れたものに残っていない
- [ ] **Step 6:** `HANDOVER.md` の進捗を工程 3・「実装（17 タスク中 10）」に直す
- [ ] **Step 7:** Commit: `feat: item の規約 SPEC と、長い持ち物の対称を見る item_check.py、剣と弓のサンプルを足す`
- [ ] **Step 8:** 依頼者に PR 2 の作成を確かめ、push して PR を作る。マージは合図を待つ

---

## PR 3: unit を部品で組む仕組みと確認の道具（ブランチ `feat/backport-unit-parts`、PR 2 のマージ後の `main` から）

### Task 11: コマの読み書きを共通のファイルへ移す

**Files:** Create: `tools/frame_io.py`

**Interfaces:**
- Produces: `frame_io.Frame`（写しの `enemy_build.Frame` そのまま）、`frame_io.EnemyError(Exception)`、`frame_io.read_frame(path: Path) -> Frame`、`frame_io.serialize_frame(frame: Frame, note: str) -> str`。中身は `$CT/tools/enemy_build.py` の同名のものをそのまま移す（名前も変えない）

- [ ] **Step 1:** `$CT/tools/enemy_build.py` から 3 つと、それが使う型・定数だけを `tools/frame_io.py` に移す
- [ ] **Step 2:** Run: `.venv/bin/python -c "import sys; sys.path.insert(0,'tools'); import frame_io; print(frame_io.read_frame)"` → 通る
- [ ] **Step 3:** Commit: `refactor: unit のコマの読み書きを frame_io.py に置く（character-tactics の enemy_build.py から、入れる道具が使う分だけ）`

（Task 14 で `weapon_check.py`・`hand_outline.py`・`test_weapon_check.py` の `from enemy_build import ...` を `from frame_io import ...` に替える）

### Task 12: 組み立ての道具・素体・部品の色の決まり

**Files:**
- Create: `tools/compose.py`・`compose_page.py`・`unit_picker.py`・`unit_picker.html`・`reorder.py`・`phone_sheet.py`・`unit_scale.py`、各 `tests/test_<道具>.py`、要る fixtures
- Modify: `tools/validate.py`（`palette_rules()` の部品・素体の分岐）・`tests/test_validate.py`（Task 1 で外したテスト）
- Replace/Create: `types/unit/base/male_*`・`female_*`（`.txt` と生成済みの `.png`・`_x8.png`。写しが PNG も管理しているならそれに合わせる）

**Interfaces:**
- Produces: `compose.load_config(path) -> Config`、`compose.ComposeError`、`compose.py CONFIG [--out DIR] [--check]`（`--check` は全コマが部品から再現できないと非 0）。`unit_scale` の 32px/48px の表

- [ ] **Step 1:** テストを写す → FAIL
- [ ] **Step 2:** 道具と `validate.py` の分岐を写す。テストが forge に無い色を読むなら、forge にある同じ種類の色名に替える
- [ ] **Step 3:** 素体を写し、使う色を写しから足す。`validate.py` が通る
- [ ] **Step 4:** unittest 全部が PASS
- [ ] **Step 5:** Commit: `feat: 素体と部品を重なり順で重ねて unit のコマを組む compose.py と、組み合わせを選ぶ・確かめるページの道具、女性形の素体を足す`

### Task 13: サンプルのロランを部品で組んだものに替える

**Files:**
- Create: `compose/roran.json`、そこから参照される部品（`assets/part/body/roran/`・`hair/roran/`・`fist/roran/`、`assets/part/equip/{sword,shield}/` のうち `compose/roran.json` に出てくるファイルだけ）
- Replace: `assets/unit/roran/*.txt`（写しの 24 コマ）・`sheets/roran.txt`（写しのもの）
- Modify: `palette/*`（ロランが使う色だけ足す）

- [ ] **Step 1:** 写しの `compose/roran.json` を写し、`"part"` と `"body"` に出てくるパスを全部数えて、そのファイルだけを写す（`python -c` で JSON から抜き出す）
- [ ] **Step 2:** 今の `assets/unit/roran/` を消し、写しの 24 コマと `sheets/roran.txt` を写す
- [ ] **Step 3:** Run: `.venv/bin/python tools/compose.py compose/roran.json --check` → 終了コード 0。`validate.py`（足りない色を写しから足す。使われない色が出ないこと）・`sheet.py sheets/roran.txt`・unittest が通る
- [ ] **Step 4:** Commit: `feat: サンプルのロランを、部品と compose/roran.json で組んだものに替える（character-tactics の写しのロラン）`

### Task 14: 確認の道具

**Files:**
- Create: `tools/unit_rules.py`・`unit_config.py` と、`$CT/tools/unit_rules.py` が呼ぶ道具すべて（`order_check`・`blade_height`・`still_check`・`height_check`・`tip_check`・`tip_rule`・`part_chars`・`eye_check`・`part_outline`・`fist_check`・`far_fist_check`・`head_cover_check`・`grip_centre_check`・`body_check`・`weapon_check`・`weapon_mirror`・`unit_check` など。`unit_rules.py` の import を数えて漏らさない）、`hand_mirror.py`・`hand_outline.py`
- Create: `checks/roran.json`・`checks/items.json`、各 `tests/test_<道具>.py`・`tests/unit_fixture.py`、要る fixtures（`tip_item_*.txt` など）
- Modify: `weapon_check.py`・`hand_outline.py`・`test_weapon_check.py` の import を `frame_io` に

- [ ] **Step 1:** テストを写す → FAIL
- [ ] **Step 2:** 道具を写す。テストの色名を forge にある同じ種類の色に替える（`clothes_blue_base`・`hair_ashblue_base`・`hair_red_base`・`skin_ruddy_base`・`clothes_dark_base` など。値を確かめるテストは期待値も替える）
- [ ] **Step 3:** unittest 全部が PASS。`grep -rn "enemy_build" tools tests` が 0 件
- [ ] **Step 4:** `checks/roran.json`・`checks/items.json` を写し、ロラン以外を指すパスが無いことを確かめる（Review Focus 5）
- [ ] **Step 5:** Run: `.venv/bin/python tools/unit_rules.py checks/roran.json; echo $?` → `0`。`.venv/bin/python tools/tip_check.py --items checks/items.json; echo $?` → `0`。`hand_mirror.py compose/roran.json`・`weapon_mirror.py checks/roran.json` も 0
- [ ] **Step 6:** Commit: `feat: 部品で組んだ unit を確かめる道具（unit_rules.py と checks/<ユニット>.json）を足す`

### Task 15: unit の規約と案内（PR 3 の締め）

**Files:** Modify: `types/unit/SPEC.md`・`CLAUDE.md`・`README.md` 2.7・`ISSUES.md`・`HANDOVER.md`

- [ ] **Step 1:** `types/unit/SPEC.md` に、spec「PR 3」に挙げた汎用の節を写しから入れる。各ユニットの節はロランだけ。例に他のユニットを挙げた所はロランか一般の言い方に、直せない所は「character-tactics のイネスで決めた」と出どころを書く
- [ ] **Step 2:** CLAUDE.md に、写しの 4 つの節（確認の道具で落ちたら絵を直す・重なり順で隠れるのは当然・先に赤枠の絵で見せる・部品と設定の名前にキャラクターの名前を使わない）と、道具のコマンド（`compose.py --check` はロランだけ）を足す。原則の「手本」の行を写しに合わせ、ロランだけにする
- [ ] **Step 3:** README 2.7 に部品で組む流れ（素体→部品→`compose.py`→`unit_rules.py`→`sheet.py`）を足す
- [ ] **Step 4:** ISSUES.md: `weapon_check.py` が色名とコマ名を検査しない・眼帯の色の目を `eye_check.py` が調べない、の 2 行を足す。「`unit` が 1 体しか無い」「素体は一旦これで良いの暫定」「SPEC の胴は base のまま」「`unit` で許す最小の線幅」などを写しの状態に合わせて消すか直す
- [ ] **Step 5:** 確かめる: Task 10 Step 5 の `grep` を PR 3 で入れたものに掛け、出たものが出どころの説明だけであること。`tools/contact_sheet.py` を流して新しいロランが入ること
- [ ] **Step 6:** `HANDOVER.md` の進捗を工程 4・「実装（17 タスク中 15）」に
- [ ] **Step 7:** Commit: `docs: 部品で組む unit の規約・手順・確認の道具の案内を SPEC・CLAUDE.md・README に書く`
- [ ] **Step 8:** 依頼者に PR 3 の作成を確かめ、push して PR を作る。マージは合図を待つ

---

## 写しの記録

### Task 16: 写しの `UPSTREAM.md` に戻したものを書く

**Files:** Modify: `$CT/UPSTREAM.md`（character-tactics のブランチ `docs/upstream-backport-record`、`develop` から）

- [ ] **Step 1:** 「forge に戻す候補」の各行の末尾に「→ forge に戻した（PR #n）」か「→ 戻さない（forge の `docs/2026-12-09-backport-from-character-tactics-spec.md`「入れないもの」）」を書く。記録に無かったが戻したもの（パレットの 3 分割・`sheet.py`・素体など）を 1 行ずつ足す
- [ ] **Step 2:** 「ゲーム側だけの変更」の色見本の付け替えの行に「forge のサンプルにも入れた（PR 1）」と足す
- [ ] **Step 3:** Commit: `docs: forge に戻した候補と PR を UPSTREAM.md に書く`。依頼者に PR（`develop` 向け）の作成を確かめる

### Task 17: 締め

- [ ] **Step 1:** forge の `HANDOVER.md` の進捗を全工程（完了）・`段階: 完了`・`次にやること: - なし` にして、main へ直接 push する
