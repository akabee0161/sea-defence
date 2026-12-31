# UPSTREAM

このフォルダは pixel-asset-forge のコピーで、このゲーム専用に自由に直してよい。

- コピー元: https://github.com/akabee0161/pixel-asset-forge.git
- commit: 5965c7d386f6baf285691b4d0aec69006adf02ba
- コピーした日: 2026-12-27

forge 本体も並行して開発が続く。forge の改善をこちらへ取り込む仕組みは無く、要るものはその都度手で持ってくる。

## forge に戻す候補

ここでエンジン・規約・道具を直したら、何を・なぜ直したかを1行足す。
候補の各行の末尾に、forge での扱いを書く（2026-12-31、PR #15〜#19）。「戻さない（ゲームの絵）」は、forge の `docs/2026-12-30-backport-from-games-spec.md`「入れないもの」による。

- `toy` 型（`types/toy/`・`palette/uses/toy.json`・`tools/palette.py` の `TYPES`）を足した。1 マス 25 画素のゲームの登場する物を描くため（2026-12-27） → 戻さない（1 マス 25 画素のゲーム専用。forge の仕様の「入れないもの」）
- `seabed` 型（`types/seabed/`・`palette/uses/seabed.json`・`tools/palette.py` の `TYPES`）を足した。海底と道のタイルが 25×25 で、`tile` 型の 16×16 と合わないため（2026-12-27） → 戻さない（1 マス 25 画素のゲーム専用。forge の仕様の「入れないもの」）
- パレットに色見本 `sd_*`・種類 `toy`・`seabed` を足し、`tools/check_colors.py` の輪郭の色見本に `sd_outline` を足した。画風の見本の色で描くため（2026-12-27） → 輪郭の色見本は、名前を足さなくても種類 `outline` から決まるように forge に戻した（PR #15）。色見本と種類は戻さない（ゲームの絵）
- `tools/toy_check.py` と輪郭の例外の一覧 `checks/toy_open.json` を足した。`toy` 型の大きさ・輪郭・余白を機械で落とすため（2026-12-27） → 戻さない（1 マス 25 画素のゲーム専用。forge の仕様の「入れないもの」）
- `tools/tilemap.py` に `--type`（読む型を選ぶ）と、1 マスに重ねる書き方 `a+b` を足した。`seabed` 型の飾りと曲がり角のふちを、海底・道に重ねて並べるため（2026-12-27） → forge に戻した（PR #15。重ねる絵を 4 分の 1 だけ置く `a+b@nw` も足した）
- `tools/tilemap.py` の `--repeat` に入れ子のタイル（`set/rock_nw`）を渡すと保存で落ちるのを直した。保存先のフォルダを作っていなかったため（2026-12-27） → forge に戻した（PR #15）

## ゲームの開発が終わったら

上の候補と、このフォルダを足したコミットからの差分を材料に、forge の issue を出す。
差分は `git diff $(git log --format=%H --diff-filter=A -1 -- pixel-asset-forge/UPSTREAM.md) -- pixel-asset-forge/` で見られる。
取り込むときに、そのまま採用するか、抽象化してから入れるかを1件ずつ決める。
