# YMM4 AI Workspace

YMM4用の動画量産ワークスペース。

## 目的

台本・声コード・素材パスを使って、YMM4のYMMPプロジェクトをテンプレートから生成し、YMM4で確認・書き出しする。

## 構成

- `templates/` — 再利用するYMMPテンプレート
- `scripts/` — YMMP生成・変換スクリプト
- `data/` — 台本や生成設定（CSV / JSON）
- `output/` — 生成したYMMPや動画の出力先

## 想定フロー

```text
台本・声コード・素材
        ↓
生成スクリプト
        ↓
テンプレートYMMPから新規YMMPを生成
        ↓
YMM4で開いて確認・編集
        ↓
動画出力
```

## Pythonで一括編集（v0.6.0）

YMMPを開き、「コードで一括編集」のPythonタブを選択します。ブラウザ内のPyodide 0.29.4をWeb Workerで実行し、`commands` に既存のJSON編集命令のリストを設定します。

```python
commands = [
    {
        "match": {"kind": "text"},
        "set": {"props": {"fontSize": 56, "bold": True}}
    }
]
print("字幕の書式を統一する命令を生成")
```

「Pythonを実行」→生成結果を確認→「結果をJSONへ移す」→「検証して適用」の順に操作します。Pythonの実行だけではプロジェクトは変更されません。既存の一括編集検証・確認・Undo/Redo・YMMP別名保存を使用します。

`scene` にはシーン番号、FPS、画面サイズ、レイヤー数、再生位置、全体時間が入ります。「現在のシーンの字幕本文・アイテム設定をPythonに渡す」を選ぶと、`scene["items"]` にアイテム情報も入ります。素材の実ファイルやパス、元のYMMP全体は渡しません。

初回はCDNへの通信が必要です。標準ライブラリを基本とし、外部パッケージの自動インストール機能はありません。ロードは120秒、実行は30秒で停止し、手動停止も可能です。毎回新しいWorkerを起動します。Workerはメイン画面を直接操作しませんが、ネットワークやブラウザAPIにアクセスできるため、完全なセキュリティサンドボックスではありません。信頼できるコードのみを実行してください。スマートフォンでの動作とメモリ使用量は実機で確認が必要です。

## コードで一括編集

YMMPを開いた後、上部の「コードで一括編集」からJSONコマンドを入力できます。各コマンドは `match` で対象を絞り、`set` で複数アイテムをまとめて変更します。任意のJavaScriptは実行せず、許可された項目だけを検証して適用します。

```json
[
  {
    "match": { "kind": "text" },
    "set": { "props": { "fontSize": 56, "bold": true } }
  },
  {
    "match": { "textIncludes": "こんにちは" },
    "set": { "start": 2, "length": 3, "layer": 2 }
  }
]
```

条件は `kind`（video / image / text / unsupported）、`textIncludes`、`nameIncludes`、`layer`、`layerRange`、`startRange`、`voiceOnly`。範囲は `[最小値, 最大値]` の両端を含みます。`startRange` はアイテムの開始時刻で絞り込みます。変更項目は `start`、`shiftStart`、`length`、`shiftLength`、`layer`、`shiftLayer`、`text`、`name`、`offset`、`fadeIn`、`fadeOut`、`visible`、`volume` と `props` 内の描画・文字設定です。`shiftStart` と `shiftLength` は秒単位で相対調整し、`shiftLayer` は整数トラック分の相対移動です。絶対値を指定する `start` / `length` / `layer` と、対応する相対値を同時には指定できません。長さを短くしてフェード時間を超える場合や、時間・レイヤーが範囲外になる場合は適用を止めます。

字幕だけをまとめて直すときは `replaceText` を使うと、条件に合うテキストアイテム内の文字列をすべて置換できます。置換は正規表現ではなく、指定した文字列そのものが対象です。

```json
[
  {
    "match": { "kind": "text", "textIncludes": "おはよ" },
    "set": { "replaceText": { "find": "おはよ", "replace": "おはよう" } }
  }
]
```

相対移動は次のように指定します。時間のずれやレイヤーを戻す場合は、符号を反転して適用できます。

```json
[
  {
    "match": { "kind": "text" },
    "set": { "shiftStart": -0.25, "shiftLayer": 1 }
  }
]
```

時間・レイヤーの範囲を組み合わせて対象を絞り、字幕の表示時間だけを調整する例です。

```json
[
  {
    "match": { "kind": "text", "startRange": [10, 30], "layerRange": [2, 3] },
    "set": { "shiftLength": 0.25 }
  }
]
```

適用前に対象を検証し、既存アイテムの編集数と新規字幕数を分けて確認します。変更後のシーン全体について、同じレイヤーで先行字幕が表示中に始まるTextItemの数も注意表示します。VoiceItemは対象外で、重なりがあっても編集は止めません。直前に適用した一括編集は、コード編集ダイアログの「一括編集を取り消す」「やり直す」から1回分戻せます。対象アイテムやタイムライン構成がその後に変わっているときは、内容を上書きしないよう履歴操作を止めます。履歴は現在のページ内だけで保持され、新しいYMMPを読み込むかページを再読み込みすると消えます。フェード時間は秒で、選択中アイテムのアニメーション設定からも変更できます。

新しい字幕は `add` で複数行をまとめて追加できます。`fadeIn` と `fadeOut` は秒で指定できます。

```json
[
  {
    "add": [
      { "text": "テスト成功！", "start": 0, "length": 3, "layer": 2, "fadeIn": 0.4, "fadeOut": 0.4 },
      { "text": "次の字幕", "start": 3, "length": 2.5, "layer": 2, "props": { "fontSize": 56, "bold": true } }
    ]
  }
]
```

SRT形式の字幕も `addSrt` でまとめて追加できます。`content` にSRT本文を入れ、時刻はカンマまたはピリオドのミリ秒表記を指定します。複数行字幕に対応し、読み込み時に時間をプロジェクトのフレームへ合わせます。1回の適用で最大2000字幕まで追加できます。

```json
[
  {
    "addSrt": {
      "layer": 2,
      "fadeIn": 0.2,
      "content": "1\n00:00:00,000 --> 00:00:02,500\nテスト成功！\n\n2\n00:00:02,500 --> 00:00:05,000\n次の字幕"
    }
  }
]
```

時刻をまだ決めていない台本は `addLines` で追加できます。空行を飛ばし、各行を1つの字幕にします。`length` なら全字幕を同じ秒数で表示し、`secondsPerCharacter` なら文字数に応じて秒数を計算します。文字数方式では `minLength` / `maxLength` で表示秒数を調整できます。`gap` は字幕間の秒数です。

```json
[
  {
    "addLines": {
      "content": "最初のセリフ\n次のセリフ\n最後のセリフ",
      "start": 0,
      "layer": 2,
      "secondsPerCharacter": 0.12,
      "minLength": 1.2,
      "maxLength": 4,
      "gap": 0.15,
      "fadeIn": 0.1
    }
  }
]
```

`length` と `secondsPerCharacter` はどちらか一方を指定します。字幕は1回の適用で最大2000件までで、合計時間やフェードが範囲外になる内容は適用前に止めます。

新しい字幕の見た目を既存字幕に合わせるには、`add` の各字幕、または `addSrt` / `addLines` の設定に `styleFrom` を指定します。現在のシーンのTextItemを検索し、条件に合うものが1件だけなら、位置・フォント・色などの対応済み設定を引き継ぎます。`textEquals`、`textIncludes`、`nameIncludes`、`layer` で選べます。アニメーション付き、またはアニメーション情報の形式を確認できないTextItemはテンプレートにできません。`props` を併記すると明示した設定が優先されます。

```json
[
  {
    "addLines": {
      "content": "最初のセリフ\n次のセリフ",
      "start": 0,
      "length": 2.5,
      "layer": 2,
      "styleFrom": { "textEquals": "テンプレート字幕" },
      "props": { "fontSize": 60 }
    }
  }
]
```

テンプレートからは画面に見える書式だけを引き継ぎます。キーフレームや未知のYMMP項目はコピーしません。

上部の「SRTを書き出す」は現在開いているシーンの字幕をSRTで保存します。表示中のTextItemとVoiceItemを開始時刻順（同時刻ならレイヤー順）に並べ、時間をミリ秒に丸めます。改行は保持され、非表示アイテムは除外します。SRTには文字と時間だけを書き出すため、フォントやフェードなどの見た目設定は含まれません。

編集後は「YMMPを別名保存」で `-edited.ymmp` をダウンロードできます。元ファイルは変更しません。未対応アイテムは元データを保持し、キーフレームなど安全に書き戻せない設定や字幕以外の新規アイテムがある場合は保存を止めて理由を表示します。

## 開発メモ

まずはMinecraftショート用に、1本のセリフと字幕をテンプレートへ差し込む最小構成から始める。
