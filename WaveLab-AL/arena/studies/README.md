# 宇宙モジホコリの数値実験

最新の研究対象は **Phase 107 の受光網・設計C** です。[LUNA60-Mesh107.html](mesh107/LUNA60-Mesh107.html) をダウンロードしてブラウザーで開くと、入射角の反転に対する吸収板と受光中心の動き、月周回の記録を確認できます。表示倍率と実寸、単体で行う計算と保存済みの飛行結果を区別してください。

| 段階 | 主な問い | 資料 |
|---|---|---|
| 097 | 月影の時刻から軌道のずれを推定し、鏡への配光を更新するとどうなるか | [光熱応答](scales097/README.md)・[外乱を加える48試験](scales097/film/v2/README.md) |
| 098〜105 | 観測や制御の物理的な前提、3軸の剛体運動、群体、試作条件は何か | [研究記録](research098/README.md)・[剛体](research098/rigid101/README.md)・[群体](research098/groups102/README.md) |
| 106 | 前後の質量と後方の受光網を使うと姿勢は安定するか | [身体構造](body106/README.md)・[表示](body106/LUNA60-Body106.html) |
| 107 | 熱回路と可動吸収板で受光中心の移動を説明できるか | [設計と試験条件](mesh107/README.md)・[熱収支](mesh107/thermal-budget.md)・[回折](mesh107/diffraction.md) |

## 設計Cを確認する

Node.js 24でリポジトリのルートから実行します。単体試験と代表飛行の計算には音声サービスやGPUは不要です。

```powershell
node --test WaveLab-AL/arena/studies/mesh107/mass107.test.cjs WaveLab-AL/arena/studies/mesh107/mesh107.test.cjs
```

全研究のテストをまとめて実行する場合は、PowerShellで次のように指定します。

```powershell
$tests = Get-ChildItem -LiteralPath WaveLab-AL/arena/studies -Recurse -File -Filter '*.test.cjs'
node --test --test-concurrency=4 $tests.FullName
```

- [fit-result.json](mesh107/fit-result.json) の `variants.C` が設計Cです。[network.cjs](mesh107/network.cjs) の既定値は比較用の設計Aです。設計の選定には仮定した目標応答を使っており、実測した材料特性への適合ではありません。
- [trial.cjs](mesh107/trial.cjs) は最後の10周での傾き、傾き速度、位置差、速度差を判定します。姿勢判定は太陽方向を軸とするロールを含みません。[64条件の比較](mesh107/stress-C.csv) と [別の32条件](mesh107/validation.csv) は、与えた入力に対する結果です。
- 全試験を再生成するスクリプトは集計ファイルを上書きします。再計算する場合は別の作業コピーで [Phase 107の再計算手順](mesh107/README.md) を実行してください。
- [Phase 097 のフィードバック動画](scales097/film/v2/extended/README.md) は、太陽を向く姿勢を仮定した平面内の試験を扱います。Phase 107 の6自由度試験とは条件が異なります。

## ファイルの範囲

`film` には動画の制作コード、図表、原稿、字幕と公開用説明文を収録しました。MP4や音声、BGM、認証用クライアント、作業用キャッシュは含みません。映像の再生成には各制作環境の素材が必要です。

`return097` と `noon097` は当時の太陽周回や編隊の探索用です。日時や停止条件を持つ実行管理コードがあり、過去の探索フォルダーと入力データを前提にしています。通常のテストで探索を再開する必要はありません。`noon097/view.test.cjs` は探索レポートがない場合、途中記録から表示に必要な項目を抜き出した `fixtures/view.json` とテンプレートで動作を確認します。このデータは画面テスト用です。
