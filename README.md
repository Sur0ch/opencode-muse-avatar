# opencode-muse-avatar（試作）

OpenCode デスクトップ版（2.5 系）のサイドパネルに、アバターの動画を出すプラグインです。
AI の状態に合わせて動きを切り替えます。

| 状態 | 流す動画 |
| --- | --- |
| 待機中 | `idle` |
| 考え中 | `working` |
| ツール実行中 | `making`（なければ `working`） |
| 返事が終わった | `levelup` を1回 → `idle` |

パネルには、このセッションのトークン数（入力・出力）も出ます。アバターが2人以上いるときは「⇄ 着替え」で切り替えられます。

> OpenCode の GUI プラグイン API は experimental です。OpenCode の更新で動かなくなることがあります。
> ターミナル版（TUI）には対応していません（TUI のプラグインは画像を描けないため）。

## 動画の置き場所

```
~/.config/opencode/muse-avatar/
  <名前>/
    idle.mp4      ← 必須
    working.mp4
    making.mp4
    levelup.mp4
    name.txt      ← あれば、1行目をパネルに出す名前にする
```

- `.webm` でも構いません。
- 正方形（512×512 くらい）で、最初と最後が同じポーズだと、つなぎ目がきれいです。
- フォルダ名の順に並び、最初のフォルダが最初に出ます。フォルダが2つ以上あると、パネルの「⇄ 着替え」で切り替えられます。
- パネルとタブに出る名前は、`name.txt`（UTF-8）の1行目です。なければフォルダ名を出します。

## 入れ方

```powershell
cd opencode
npm install
npm run build
```

できた `dist/gui-experimental.cjs` を、`~/.config/opencode/plugins/muse-avatar/` に置きます。同じフォルダに次の `package.json` も置きます。

```json
{ "name": "opencode-muse-avatar", "version": "0.1.0" }
```

`~/.config/opencode/opencode.json` に、次のように書き足します。

```json
"plugins": [
  { "package": "./plugins/muse-avatar", "options": { "autoOpen": true } }
]
```

OpenCode デスクトップを起動し直すと、セッションを開いたときにサイドパネルにアバターが出ます。
アバターは固定タブで、タブ単体では閉じられません。邪魔なときはサイドパネルごと閉じてください。開き直すには、サイドパネルのボタン、コマンドパレットの「（名前）を表示」、または `/avatar` を使います。

サイドバーから1回クリックで開いたセッションは「お試し表示」で、上のタブ列に正式なタブがありません。OpenCode はプラグインからのサイドパネル操作を正式なタブにしか当てないため、`autoOpen` が有効なときは、そのセッションを正式なタブにしてからアバターを出します（開いたセッションはタブ列に残ります）。

## 設定（options）

| キー | 意味 | 既定 |
| --- | --- | --- |
| `name` | アバターが1つも見つからないときに、タブに出す名前 | `Po` |
| `autoOpen` | セッションを開いたら自動でアバターを出す（お試し表示のセッションは正式なタブにする） | `true` |
| `folder` | 動画を置くフォルダ | `~/.config/opencode/muse-avatar` |

## 作り

- `src/gui.tsx`：ウィンドウ側。`Panel`（side）にタブを足し、サーバーのイベント（`session.execution.*`、`session.tool.*`）で動きを切り替えます。動画を2枚重ねて 0.4 秒でクロスフェードし、同じ動きは最低 2.5 秒続けます。
- `src/main.ts`：メインプロセス側。動画ファイルを読んでウィンドウに渡します。決めたフォルダの中の、一覧に出た名前だけを読みます。
- `src/contract.ts`：2つの間の取り決め（Ipc）。

## 元にしたもの

アイデア（状態ごとに動画を切り替える、動画の名前の付け方）は [arjkul/claude-code-muse-avatar](https://github.com/arjkul/claude-code-muse-avatar)（Claude Code デスクトップ用、MIT）から借りています。コードは OpenCode のプラグイン API に合わせて新しく書いたもので、元のコードは含みません。

## ライセンス

MIT（`LICENSE` を参照）。アバターの動画は含みません。
