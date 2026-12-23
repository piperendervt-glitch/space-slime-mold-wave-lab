# 宇宙モジホコリ 106　光で姿勢を戻す身体

月周回の数値シミュレーションを紹介する13章の短編。JAは日本語の合成音声・画面、ENは英語の合成音声・画面。字幕はSRTとして別に保存した。音声の長さに合わせて編集したため再生時間は異なる。いずれも順序と試験条件は同じ。

## 英語のElevenLabs版

`LUNA60-Body106-EN-ElevenLabs.mp4` は音声をKinako（eleven_v4、英語）で新規生成した版。全13章、4,711フレーム、約2分37秒。従来版と同じ26本の英語原稿と計算データを使い、各章・BGM・効果音・字幕の時刻を録音の長さに合わせて調整した。読み上げの速度変更は行っていない。SRTは映像とは別ファイル。WAVとMP3はBGM・効果音を含まない、ElevenLabs版の映像と同じタイムラインのナレーション。

比較は0分43秒、外乱は0分56秒、姿勢復元は1分07秒、配光再生との比較は1分31秒、32条件の集計は1分45秒、限界の説明は2分10秒から。各章の正確な開始位置はMP4のチャプターに記録した。

既存の収録ファイルはリポジトリ内の `verify-sun097/body106-film/eleven/voice` にある。音声の確認には `python retime_eleven.py --dry-run` を使用する。再編集には `python retime_eleven.py`、軽量版とMP3の作成には `python eleven_mobile.py` を使う。いずれも既存の成果物を上書きしない。新規の音声合成が必要な場合のみ `python eleven_voice.py --generate` で従来のElevenLabsクライアントを利用する。未生成の英文を外部APIへ送り、クレジットを消費する。引数なしでは件数の確認のみ。

## 初版の目次

| 内容 | 日本語 | English |
|---|---:|---:|
| 月周回の目標点と投入条件 | 0:10 | 0:09 |
| 60枚の反射鱗、前後の質量球、受光網 | 0:24 | 0:20 |
| 光圧の作用点を熱で変える仮説 | 0:39 | 0:31 |
| 受光中心を固定した対照との比較 | 0:50 | 0:39 |
| 速度・角速度の外乱 | 1:05 | 0:50 |
| 姿勢の復元 | 1:19 | 1:00 |
| 月影の時刻と配光 | 1:33 | 1:10 |
| 無外乱の配光を再生する対照との比較 | 1:45 | 1:22 |
| 別の32条件、熱記憶の対照、失敗例 | 2:03 | 1:35 |
| 次の実験 | 2:44 | 2:09 |

## 数値との対応

- 主試験は上位フォルダーの viewer.csv の spinKick_24_2000_live。瞬間の傾き、角速度、鱗の開き、蓄熱から算出した受光中心の変位は trajectory.cjs が同じ運動方程式・初期値から再計算する。手前側の負荷球が太陽側。初期1°の傾きと、40周時点に与える速度・角速度の外乱は異なる。遮光状態では網の光圧はゼロ。
- 左右比較は centerLock を切り替えた独立の2試行。姿勢表示は角度を7倍、外乱後のグラフ横の身体表示は42倍に拡大し、角度の数字は元の計算値。受光中心の移動を示す点は55倍表示。この点は網の実効受光面積の変化を模式化してあり、網全体が並進したものではない。カメラ、部材の太さ、支持材の光沢、明るさ、月周回図での個体の大きさ・間隔・軌道幅や時間の流れは演出。身体の角度を比較する場面以外には構造を見せるためのカメラ運動を含む。
- 姿勢の判定は太陽軸の傾き0.1°以下、軸の向きの変化速度0.0001°/s以下。軌道の判定は最終10周で位置差1 km以下、速度差50 mm/s以下。速度差のグラフは各周の最大値を結んだ。80周目の瞬間値からは判定していない。対照の replay は同じ出影番号で無外乱時の配光を読み出す。
- 32条件の点と棒は stress.csv の24 mm・baseline と silent から作図。軌道用の蓄熱素子の読取りを止めても、網の熱応答、理想時計、前回の位置推定値は残す。0.288 mmはこの公称32条件の最大受光中心移動量であり、材料の測定値や実現に必要な最小量は不明。姿勢の回復はモデル内の2方向に限る。ロールと160周の長期試験は別の試行。
- 実験の全条件と近似は親フォルダーの README.md、geometry.md、memory.md に記載。実機の光学機構やニューラルネットの動作を実証する映像ではない。

## このPCでの再出力

元の出力を更新する。中間データはリポジトリ直下の verify-sun097/body106-film に置く。旧作の OpenGL 描画コード、月面テクスチャ（WaveLab-Flight/assets/moon.jpg、Three.js examples、同フォルダーのライセンスを参照）、旧作のローカル制作データ（verify-sun097/orbit-film-en の音楽、voice/localvoice.py、trace.json）とローカルに保存済みのKokoroの重みを使用。日本語はWindowsのMicrosoft Ayumi、英語はKokoro af_heart。生成済みの音声がある場合は speak.py と english.py を省ける。Python、Node.js、OpenGL、FFmpegとNVENCを使う。

```powershell
node trajectory.cjs
python speak.py --rate 1.115
python english.py
python score.py
python film.py ja
python film.py en
python verify.py
```

verify.py は映像と音声を全編復号し、フレーム数、字幕の時刻、チャプター、音声の長さ、先頭からの再生に必要なMP4の構造を検査する。日本語の軽量版は日本語マスターから作成した。

```powershell
ffmpeg -i LUNA60-Body106-JA.mp4 -map 0:v:0 -map 0:a:0 -map_chapters 0 -vf "scale=1280:720:flags=lanczos,format=yuv420p" -c:v libx264 -threads 6 -crf 22 -preset veryfast -maxrate 3400k -bufsize 6800k -profile:v high -level:v 3.1 -g 60 -c:a aac -b:a 128k -movflags +faststart LUNA60-Body106-JA-720p.mp4
```
