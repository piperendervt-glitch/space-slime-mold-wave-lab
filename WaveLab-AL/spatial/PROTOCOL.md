# SW22〜28 再生データの読み方

[records.json](records.json) の stages は実験番号順。各段階は id、name、metric、unit と、再生候補の配列 cases を持つ。各候補の key は段階内で一意。label は表示名、description は条件、criterion は合否基準、passed は真偽値、reason は短い判定理由、stats は試験全体の集計。候補に metric または unit がある場合はそれを優先する。coords は座標系の説明で、threshold はグラフの補助線。

## frames の単位

| キー | 内容 |
|---|---|
| t | 再生開始からの秒数。単調増加し、一定間隔とは限らない |
| value | グラフに表示する測定量。単位は unit で指定 |
| p | 各機の局所位置 [X, Y, Z] の配列、m。原点と軸は coords に従う |
| alive | 各機の稼働状態。故障機も位置を持つ |
| links | 通信可能な機体の組。添字は 0 始まり |
| n、f | 各機の法線と重力以外の力。力の単位は nN |
| ref | 局所座標での基準位置、m |
| stars、orb | 恒星位置の配列と群体の代表位置。単位は au |
| note | 再生時刻に表示する補足 |

t、value、p 以外は試験ごとに異なる。表示されない観測量をゼロとして扱わない。成績は数値積分時に判定し、表示用に間引いた frames から再判定しない。段階ごとの全試験は各計算の CSV に記録し、[summary.csv](summary.csv) は再生対象のみを収録する。
