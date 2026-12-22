# 群体実験のデータ形式

[results.json](results.json) は UTF-8 で、ビルド時に全体を HTML に埋め込む。トップレベルは stages、scale、grid、ranges。scale と grid は 25% 停止時の円環と格子の集計。ranges は 1 倍の日射での到達距離（m）。

## 再生

- stages の各要素が SW01〜10 の一つ。id は 1〜10。name、description、criterion、metric、unit は課題名、説明、合格条件、主指標、単位。
- cases の 3 要素は off（通信なし）、passive（反射光の変調）、active（60 GHz）の順。passed は表示した試験の合否。ただし SW05 は 3 体を止める全組み合わせでの判定。reason は結果の説明、stats は数値の要約。主指標の終点だけで合否は決まらない。
- frames は計算時系列を間引いた表示用データ。測定値の比較と採点は各 Python ファイルおよび CSV を参照。各フレームの内容を下表に示す。配列の添字は 0 から、画面と画面からのダウンロードは 1 から数える。

| キー | 内容 |
| --- | --- |
| t | 経過秒。SW01 は 1 秒ごとに試験距離を 0.25 m ずつ変える |
| p | 各機体の x、y、z 座標（m）。SW07〜09 は等加速度で前進する共通原点、SW10 は稼働中の重心からの変位 |
| alive | 各機体が稼働中か。停止後も座標は記録する |
| links | その時点で双方向に到達可能なペア。伝送中の実際のパケット数ではない |
| value | 主指標の現在値 |
| signals | 機体の発光表現に用いる 0〜1 の値。受信電力の共通目盛りではない |
| note | イベント説明 |
| lightPeak | SW08・09 の帯中心の Y 座標（m） |
| stars、center | SW10 の星と群れの中心の座標（主星原点、au） |

signals は SW01 では発信と到達、SW02 は温度ビットと受信側の応答、SW03 は信号の保持、SW04 は共有済み、SW05 は 1 号から到達可能、SW06 は最新情報の保持、SW07〜09 は横力の利用率、SW10 は双方向に届く相手数を 4 で割った値（最大 1）を示す。

## 計算と検証

[run.py](run.py) は [experiments.py](experiments.py)、[scale.py](scale.py)、[motion.py](motion.py)、[triple.py](triple.py) の順に計算する。SW09 の係数は同じ出力先の motion-winners.csv を経由して SW10 に渡す。[build.py](build.py) でデータ長、座標、接続ペア、時刻の順序などを検証し、[viewer.in](viewer.in) に埋め込む。ビューアーの制御 API は window.swarm。再生位置を 0〜1 で指定する seek、実験番号と方式の添字を指定する select、再生中かを指定する play、表示状態を読む state などの利用例を [qa.py](qa.py) に収めた。
