# Sea Defence — CLAUDE.md

## 技術スタック

| 項目 | 内容 |
|---|---|
| 言語 | TypeScript (strict, isolatedModules: true) |
| バンドラー | Vite 5（成果物は `out/play/sea-defence/` へ出力） |
| 描画 | HTML5 Canvas API (400×700px) |
| 外部ゲームライブラリ | なし（フルスクラッチ） |

## ゲーム概要

幼児向け海テーマのタワーディフェンス。敵＝サメ、タワー＝タコ、壁＝珊瑚、守るもの＝卵。

- **マップ**：8×13 タイル（`TILE_SIZE = 50px`）。上部 50px は HUD バー（`GRID_OFFSET_Y = 50`）。canvas は 400×700px。
- **経路**：5本の独立したジグザグ経路（`REEF_MAP.paths` in mapDefs.ts）。最初は経路0のみ有効。
- **資源**：通常卵（HP）とひび割れ卵（建設コスト）の2種。Wave クリアでひび割れ卵が増える。
- **タワー**：Octopus（射撃・弾丸使用）/ Crab（パトロール＋爪攻撃）/ HermitCrab（出現＋攻撃）/ Eel（伸び噛み）の4種。Crab/HermitCrab/Eel は弾丸不使用（近接攻撃）。
- **CoralWall**：`TowerKind` に含まれない独立エンティティ。敵を**完全停止**（速度倍率 0）させ、接触ダメージを受ける（30/秒、HP 150）。Wave クリア時に自動復活。
- **プレイヤー**：画面下中央のソードフィッシュ（カジキ）。海のタップで移動、サメのタップでそのサメへ突進（威力50、クールダウン2秒）。
- **設置**：空いている置き場所は白い点。カジキが 75px 以内に来た 1 か所だけ影絵になり、影絵をタップすると置く。白い点のタップはそこへ近づくだけ。1秒で仲間が生まれる（コスト: ひび割れ卵1個）。タップの優先順はサメ → 置き場所 → 移動（`core/tapAction.ts`）。
- **フロー**：ビルドフェーズ → Wave → Wave クリア後に下の端のゴールをタップして経路追加 → 繰り返し（最後の Wave でクリア）。卵の場所がもう無いステージでは場所選びを飛ばす。
- **ステージ**：1〜6。ステージ選択から入り、クリアすると次が開く（`?stage=N` で題と話を飛ばして始める）。
- **画面の流れ**：題 → 話 → ステージ選択 → ステージ → 終わりの画面 → 話 → 選択（順番は `core/screenFlow.ts`）。
- **記録**：`localStorage` のキー `sea-defence-progress` に、クリアしたステージと見た話（`core/progress.ts`）。

## 開発コマンド

```bash
npm run dev      # 開発サーバー → http://localhost:5173
npm test         # Vitest
npm run build    # 本番ビルド（out/play/sea-defence/ へ出力）
npm run preview  # 本番ビルドのプレビュー
npm run lint     # Biome lint チェック（src/ 対象）
npm run format   # Biome フォーマット自動修正（src/ 対象）
```

## 拡張時の注意

- エンティティ間の参照は `Game` クラスが仲介（Mediator パターン）。
- `Game` はステージ 1 回分だけを受け持ち、画面のことは知らない。「もういちど」は、未クリアなら `restart()`（終えた案内は繰り返さない）、クリア済みなら案内なしの新しい `Game`。画面の移動は `main.ts` の `go()` を通し、順番は `core/screenFlow.ts` が決める。
- ステージ以外の画面は canvas にかぶせる DOM（`index.html` の `.overlay`）。`ui/overlays.ts` が「出すのは 1 枚だけ」と、開いた直後の連打よけを守る。画面を足すときは `OverlayId` と `.overlay` の `id` をそろえる。
- ステージの中のボタンは 44px 以上にする。
- 話を足すときの決まり：`defs/storyDefs.ts` の `StoryId` に足し、`STORIES` に文、`STORY_BEFORE` / `STORY_AFTER` に出す場所を書く。文字はひらがな・カタカナ・記号だけ、1 場面 1〜3 枚、1 枚 2 行まで、1 行 14 文字まで（`storyDefs.test.ts` が確かめる）。話の絵は 1 枚ごとに名前（`StoryArt`）があり、`art/scenes.ts` の `SCENES` に組み立てを足す（同じ場面を 2 枚に使わない。`scenes.test.ts` が確かめる）。
- `GameObject.active === false` のオブジェクトはループ末尾で除去。ただし `CoralWall` は Wave 間の復活のため `active` でなく `broken` フラグで破壊状態を管理する。
- 新エンティティは `ObjectPool` を使い GC 負荷を抑える（既存の管理対象: `Bullet`, `Particle`）。
- `TileType` は `enum`（`const enum` 不可、isolatedModules: true のため）。
- ピクセル座標はタイル座標に `GRID_OFFSET_Y` を加算すること（Tower・CoralWall 参照）。
- `noUnusedLocals` / `noUnusedParameters` が有効。未使用の変数・引数はビルドエラーになる。
- **デプロイパス**：Vite `base` は `/play/sea-defence/` 固定(ankardo.com上でCloudflare Workersがこのパスにルーティング)。静的アセット参照時に注意。
- ゲームループは固定タイムステップ（`FIXED_TIMESTEP = 1000/60`）。`update()` は常に `dt = 1/60` で呼ばれる。
- ステージのデータは `defs/stageDefs.ts`（マップ・ウェーブ・最初のひび割れ卵・案内）。経路・出口・ゴール列・置き場所は `mapDefs.ts`、ウェーブは `waveDefs.ts`。8×13 の並びは全ステージ共通の `GRID`。データの正しさは `level/validateStage.ts` のテストで確かめる。
- ステージを足すときの決まり：
  - 道（`paths`）の始点が出口。終わりはどれかの卵の場所（`goalCols`, `goalRow`）に着けばよく、1 対 1 でなくてよい。`goalCols` に同じ列は書かない。サメの出ない「つなぎの道」を足してもよい
  - サメは折れ線でなく、道のマスを通る最短の経路を進む。道どうしを隣り合わせると近道になる
  - `tutorial` の `spot` は `placementSpots` にある場所にする
  - 難しさは `level/stagePlay.test.ts` の自動プレイで守る（5 秒に 1 回突進する人がクリアできる、など）。新しいステージはこのテストの一覧にも足す
- 案内の進み方は `core/Tutorial.ts`。`Game` は「この操作を受け付けてよいか」「サメを止めるか」「▶ を押せるか」を聞くだけ。突進の案内で止めている間は突進の待ち時間も進まないので、止める前にした突進も「できた」とみなす
- `Game.ts`（約1300行）は意図的に大きい。グローバルの800行制限の例外として扱う。
- テスト：ルール（タップの判定・孵化・ステージのデータ・`Game` の操作）は Vitest。`Game` のテストは `test/fakeCanvas.ts` を使う。描画はテストせず、ブラウザで目で見て確かめる。

## 絵の決まり

- 絵の元は `pixel-asset-forge/assets/**/*.txt`。直し方と書き出しは docs/development.md「絵の作り方」。描く前に `pixel-asset-forge/CLAUDE.md` を読む
- `pixel-asset-forge/` は forge 本体の写し。道具・型・色を直したら `pixel-asset-forge/UPSTREAM.md` に 1 行足す
- 1 画素は 2×2px、位置は 2px の格子にそろえる（`art/sprites.ts` の `drawSprite`・`drawTile` がそろえる）。例外は話の大写しと題の字の 4px だけ。絵を `rotate` で回したり、整数倍でなく伸ばしたりしない
- 向きは反転と、傾けて描いた絵で表す（`art/facing.ts`）。カジキとウツボの頭は 5 つ、サメは 3 つの傾き
- `toy` の絵は中心、`seabed` の絵は左上の座標で描く。`toy` は幅も高さも偶数にする
- コマは `update()` で進めた時間から選ぶ。`Date.now()` で選ぶと、ひとやすみの間も動いてしまう
- どの道のタイル・飾りを使うかは `art/seabedTiles.ts` がマスの番号だけで決める。飾りは道・卵の場所・置き場所とその隣に置かない
- 倒したサメは `position` を動かさず、見た目だけ（`Enemy.fleeOffset`）が画面の外へ逃げる。消えるまでの 0.7 秒は次のウェーブと得点に効くので変えない
- 画面の地の色は `#1b2340`、字は白と `#ffc94a`、ボタンは `#2c3866`（主ボタンは `#2fae62`）
- 明るい砂の上に重ねる物（点・影絵・輪・字）には、濃い縁を付ける

## ブランチとプレビュー

- 機能ブランチから `develop` への PR を最初に作る。`develop` にマージすると、Cloudflare Access の受付の後ろに確認用のプレビューが固定の URL に自動で上がる（`.github/workflows/preview.yml`）
- 本番に出すときは、`develop` から `main` への PR をマージする（`deploy.yml` が本番に出す）
- `preview.yml` は `develop` への push だけで動き、`wrangler deploy` は書かない。`wrangler.toml` の `preview_urls = true` は確認用プレビューのためで、本番の `workers.dev` は開かない
- `preview.yml` と `deploy.yml` は、どちらも `lint` → `test` → `build` の順に流す
- `develop` ができるまでの最初の PR（プレビューの導入そのもの）だけは `main` に向ける
