# LUNA 60 3D｜光で姿勢を戻す身体

[Phase 106の数値計算](../../README.md)を初めて見る方向けに解説する、全16章・50場面の映像です。短編の日本語版 (`../LUNA60-Body106-JA.mp4`)と短編の英語版 (`../LUNA60-Body106-EN.mp4`)も元の場所に残しています。

| 内容 | 日本語 | English |
|---|---|---|
| 本編 | `LUNA60-Body106-Extended-JA.mp4` | `LUNA60-Body106-Extended-EN.mp4` |
| 再生時間 | 11分24.93秒 | 10 min 02.87 s |
| 字幕 | [LUNA60-Body106-Extended-JA.srt](LUNA60-Body106-Extended-JA.srt) | [LUNA60-Body106-Extended-EN.srt](LUNA60-Body106-Extended-EN.srt) |
| 本編からの表紙カット | [LUNA60-Body106-Extended-JA-Cover.jpg](LUNA60-Body106-Extended-JA-Cover.jpg) | [LUNA60-Body106-Extended-EN-Cover.jpg](LUNA60-Body106-Extended-EN-Cover.jpg) |
| 投稿タイトル・概要欄・章の開始時刻 | [YouTube-JA.md](YouTube-JA.md) | [YouTube-EN.md](YouTube-EN.md) |

1920 × 1080、毎秒30フレーム、H.264、BT.709、AACステレオ48 kHz。ElevenLabsのKinakoで日英別に音声を生成し、各クリップの長さに合わせて映像を編集しました。数字や図の見出しは映像に含まれます。字幕は同じ言語のSRTを組み合わせてください。

## 映像の読み方

- **第1〜6章**　月を回る目標は高度100 kmの円軌道上にあります。帆は同じ軌道上で前方2 km、初期の傾きは1°です。比較するのは同じ時刻の位置と速度です。トラック、鏡、慣性、風見鶏、振り子の図は原理を説明するためのたとえです。月と帆の縮尺や網の線幅、発色は説明用です。
- **第7〜9章**　熱の偏りに応じて受光中心が移る仕組みは仮説です。受光中心の変位は55倍、2機の比較では傾きを7倍、外乱を与える単機表示では24倍に拡大しました。グラフや表示値は拡大前の値です。月影では光圧が消えるので、変位のグラフではその区間をゼロで示します。
- **第10〜11章**　月影の境界、太陽側の通過検出、正確な時計を仮定します。無外乱飛行の配光を再生する対照も、試験時には40周後に速度と回転の外乱を受けます。記録再生の速度差は最終10周に最大78.41 cm/s、観測に合わせて配光を更新すると最大4.02 cm/sでした。影の時刻を比べる図は模式例です。
- **第12〜14章**　[16条件の比較](../../contrast.csv)と[別の32条件](../../stress.csv)を分けて表示します。後者の24 mm案は姿勢32件、姿勢と軌道の両方30件が合格しました。軌道用の蓄熱部の読取りを止めても同じ30件が合格します。受光網の蓄熱と前周の推定値は残っています。
- **第15〜16章**　ロールは判定の対象外です。160周への延長試験は速度だけを乱した別の条件です。受光中心の最大変位0.288 mmは32条件の計算値で、実材料での達成や必要最小量を示すものではありません。試験片は今後の実験案です。

## 再現と検査

このフォルダー内の [story.json](story.json) がナレーションと章名、[cards.tsv](cards.tsv) が図中の文言です。[trajectory.cjs](trajectory.cjs) は既存の運動方程式と試験条件を使い、[viewer.csv](../../viewer.csv) の結果と照合します。[vehicle.py](vehicle.py) が3D構造、[concepts.py](concepts.py) と [insights.py](insights.py) が模式図、[evidence.py](evidence.py) が集計図を描きます。

Windows、Node.js、Python、FFmpeg、NVIDIA NVENCと既存の描画環境を使用します。音声キャッシュ、既存のBGM、月のテクスチャ、Windowsのフォントが必要です。中間データと検査結果はリポジトリ内の `verify-sun097/body106-extended` に置きます。既存キャッシュを使用する場合は次の順で実行できます。

```powershell
node trajectory.cjs
python edit106.py --lang ja
python edit106.py --lang en
python movie106.py ja movie
python movie106.py en movie
python verify106.py ja en
```

ナレーションを更新する場合は、既存の認証済みクライアントが使える環境で `python voice106.py both` を実行すると未生成分を確認できます。`--generate` を付けると未生成分をElevenLabsで合成し、利用枠を消費します。音声を変更した場合は編集と映像作成もやり直してください。

[verify106.py](verify106.py) は全編をデコードし、フレーム数、音声の一致、チャプター、各場面の字幕本文と時刻、概要欄の章名と時刻を検査します。表紙画像は冒頭カットから抽出します。
