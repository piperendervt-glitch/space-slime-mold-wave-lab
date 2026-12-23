# LUNA 60 3D｜光を記憶する小さな帆

月周回軌道で姿勢を戻そうとする帆を扱った解説動画。題材は[受光網の数値実験 107](../README.md)の設計C。日本語版と英語版の図中表記と音声、チャプターを別々に編集している。

| 資料 | 日本語 | English |
|---|---|---|
| 本編 | `LUNA60-Mesh107-JA.mp4` | `LUNA60-Mesh107-EN.mp4` |
| 再生時間 | 10分17.60秒 | 9 min 17.87 s |
| 字幕 | [LUNA60-Mesh107-JA.srt](LUNA60-Mesh107-JA.srt) | [LUNA60-Mesh107-EN.srt](LUNA60-Mesh107-EN.srt) |
| 表紙用の本編フレーム | [LUNA60-Mesh107-JA-Cover.jpg](LUNA60-Mesh107-JA-Cover.jpg) | [LUNA60-Mesh107-EN-Cover.jpg](LUNA60-Mesh107-EN-Cover.jpg) |
| タイトルと概要欄の案 | [YouTube-JA.md](YouTube-JA.md) | [YouTube-EN.md](YouTube-EN.md) |

本編は1920 × 1080、毎秒30フレーム、H.264、BT.709、AACステレオ48 kHz。音声はElevenLabsのKinakoで収録した。ナレーションは速度を変えず、音声ごとに映像を調整した。図中の名称、数値、要点は映像に含まれる。ナレーションの字幕は別のSRTなので同じ言語の本編と組み合わせる。MP4には13章のチャプターを収録し、投稿用の説明文にも開始時刻を記載した。

## 計算との対応

- 最初のドア、二層材、光の粒子、ブランコは原理を示す図。構造物の線幅や梁の曲げ方は模式表現で、製造図ではない。太陽や月と機体も同じ縮尺ではない。
- 単体試験では、母材を250 Kに保った[反転時系列](../reversal-C.csv)を使用。90分で光の角度が＋1°から−1°に変わる。網上の点は実際の移動の30倍で表示。単体で1°を維持したときの平衡値は熱回路を再計算した[応答の調整結果](../fit-result.json)に基づく。
- 221件を示す明暗図は[調整記録](../fit.csv)で各設計の目標曲線に対する誤差を読み込む。表示の明るさは比較用。軌道計算の合否や実測精度を表さない。
- 月周回試験は[代表計算](../trace-C.csv)の太陽方向に対する符号付き傾きを使用。標準例は軌道面内で傾くため入射角の符号を反転して表示した。姿勢の動きは15倍、グラフは拡大前の値。吸収板固定との比較は[各周の最大傾き](../orbits-C.csv)を使用。160周の延長例は同じプログラムで再実行し、終盤の最大速度差と姿勢、位置、網の最大変位を[保存値](../qualified.csv)と照合した。
- 64マスの各マスは、[初期条件を変えた試験](../stress-C.csv)と[製造誤差を加えた比較試験](../ablation.csv)の各ケースに対応する。前者で比較した合否は姿勢と軌道、後者は姿勢のみ。失敗5件の速度差の棒は保存された最大値から求めた。
- 軌道補正には時計と推定器が残る。網が測れる傾きは太陽方向に対する2成分。太陽の方向を軸にした回転は測れない。実機試験、耐久性の実証、自律学習は含まない。

## 再編集

このフォルダーで次のコマンドを実行する。既存の動画、字幕、投稿用テキストを同名で再出力する。録音済みの音声ファイルを使う限り、音声の再生成は不要。

~~~powershell
node extract.cjs
python edit107.py --lang ja
python edit107.py --lang en
python film107.py ja check
python film107.py en check
python film107.py ja movie
python film107.py en movie
python verify107.py ja en
~~~

`story.json` が日英の原稿、`cards.tsv` が図中の表記。音声の読み方を調整した箇所は `ja_read` も使う。音声の確認のみなら `python voice107.py both` を使う。新しい原稿を送信し、ElevenLabsのクレジットを消費するのは `--generate` または `--preview` を明示した場合。ローカルの既存クライアント `C:/workspace/Raider-1220/film13` を使用する。

Node.js、Python、NumPy、SciPy、OpenCV、Pillow、soundfile、glfw、PyOpenGL、FFmpeg、NVENCを使用。素材と生成途中のデータはリポジトリ内の `verify-sun097/mesh107-film` に保存している。レンダラーは既存の `scales097/film` と `body106/film`、月面は `WaveLab-Flight/assets/moon.jpg`（three.js examples、[ライセンス](../../../../../WaveLab-Flight/LICENSE-Three.txt)）に基づく。音楽はシリーズ用に以前作成されたインストゥルメンタル `verify-sun097/orbit-film-en/music-123s-952d8e0ddcbc.wav` を小さくミックスした。同フォルダーの `trace.json` は旧レンダラーの初期化に必要。動画で使用する数値は107の実験から読み込む。
