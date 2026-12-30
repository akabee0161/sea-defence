# Sea Defence (sea-defence)

サメから卵を守る、海のタワーディフェンスです。タコやサンゴなどの仲間を置き、カジキを動かして、ステージを守りきります。5〜8歳を対象にしています。

*A tower defence game for ages 5 to 8: place octopuses, coral, and other friends, steer a swordfish, and protect the eggs from sharks, stage after stage. → [English README](README.en.md)*

▶ [遊ぶ](https://ankardo.com/play/sea-defence/)（スマホの縦向き・PC。無料で、広告も登録もありません）

<img src="https://ankardo.com/screenshots/sea-defence/01.png" width="280" alt="Sea Defenceの画面">

## 遊び方

- 海を押すと、カジキがそこへ泳ぐ。サメを押すと突進する
- 白い点に近づくと、置ける仲間の影が出る。影を押すと仲間を置ける
- ▶ を押すと、サメがやって来る
- 守れた卵の数だけ、次に置ける仲間が増える

## 開発

TypeScript と Vite で書いています。Node.js 22 以上を使います。

```bash
npm ci
npm run dev     # 開発サーバ
npm test        # テスト
npm run lint    # 書き方の検査
npm run build   # 型の検査とビルド
```

| 場所 | 中身 |
|---|---|
| `src/defs/`・`src/level/` | ステージ・仲間・サメのデータと、地図 |
| `src/core/` | ゲームの進行、案内、記録 |
| `src/entities/` | 仲間・サメ・卵の動き |
| `src/ui/`・`src/art/` | 画面と絵 |
| `pixel-asset-forge/` | ドット絵の元と、書き出す道具 |

`develop` へのマージで確認用のプレビュー、`main` へのマージで本番に、GitHub Actions が公開します。

## 詳しい文書

- [開発の手引き](docs/development.md)：遊びの細かい決まりと、作り方・確かめ方
- [`CLAUDE.md`](CLAUDE.md)：Claude が守る決まり
