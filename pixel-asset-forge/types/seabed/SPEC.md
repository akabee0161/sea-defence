# seabed 型

Sea Defence（ゲーム）の海底・道・飾り。`tile` 型（16×16）とは大きさと決まりが違うので、型を分ける。
ゲームは 1 画素を 2×2px で描く（1 マス 50px = 25 画素）。

## 確定している規約

| 項目 | 値 |
|---|---|
| 大きさ | 25×25 |
| 原点 | 左上 |
| 背景 | 海底 `sea_*` と道 `sand_*` は、マスを全部塗る（`.` を使わない）。上に重ねる飾り（`weed_*`・`stone_*`）と `corner_*` は `# bg: transparent` にして、下を見せる所を `.` にする |
| 輪郭 | 付けない |
| 余白 | 飾りはマスの中に収める（外周 1 画素は透明） |
| 光 | 上から（`# light: top`）。1 色につき明・中・暗の 3 段。ただし `sand_*` は回転で作るので、陰影を付けず、砂の粒だけにする |
| 色 | `palette/uses/seabed.json` の用途の色 |

## 道

- 名前は、つながる向きを `n` `e` `s` `w` の順に並べる（`sand_n`・`sand_ns`・`sand_nesw` など 15 枚）
- つながらない辺に、ふち `seabed_edge` を 1 画素。つながらない辺どうしの角は 4 画素丸め、外を海底の色にする
- 描くのは `sand_n`・`sand_ns`・`sand_ne`・`sand_nes`・`sand_nesw` の 5 枚。残りは `# from` と回転で作る
- `corner_ne`・`corner_se`・`corner_sw`・`corner_nw` は、曲がり角の内側（その斜めのマスが道でない角）に重ねる 1 画素のふち

## 目視

`tools/tilemap.py --type seabed` で並べて見る。締めは `layouts/sea_stage*.txt`（6 ステージの地図）。
