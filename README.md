# Space Slime Mold ｜ Wave Lab

電磁波の分布を設計し、その波が物体を押す力を調べ、宇宙で軌道を維持できるかを試すシミュレーションゲーム。初代 Wave Lab から LUNA 60 3D の設計工房までを収録しています。

**[最新のゲーム本体](WaveLab-Studio/LUNA60-Studio.html)**　·　[操作ガイド](WaveLab-Studio/LUNA60-Studio-Report.md)　·　[約53秒の縦動画](WaveLab-Studio/LUNA60-Studio-iPhone.mp4)　·　[自然光と軌道の実験](NATURAL-FLIGHT.md)

GitHub の「Code」→「Download ZIP」で取得して展開し、WaveLab-Studio 内の LUNA60-Studio.html を WebGL 2 対応ブラウザーで開きます。HTML 単体でもオフラインで動作します。GitHub のコード表示やスマートフォンのファイルプレビューでは JavaScript が動かない場合があります。

## 月周回と光熱応答の研究　Phase 097〜107

最新の [Phase 107](WaveLab-AL/arena/studies/mesh107/README.md) では、光の向きを熱として記憶する受光網を試しました。[設計Cの3D表示と月周回試験](WaveLab-AL/arena/studies/mesh107/LUNA60-Mesh107.html) はダウンロード後にブラウザーで開けます。数値モデルの結果で、実機での動作は未検証です。

[実験一覧とテスト手順](WaveLab-AL/arena/studies/README.md) ／ [Phase 106の身体構造](WaveLab-AL/arena/studies/body106/README.md) ／ [Phase 097のフィードバック比較](WaveLab-AL/arena/studies/scales097/film/v2/README.md)

## 太陽周回 #097　自由回転

「光の実験場」から「太陽周回 #097　自由回転」を開きます。双峰型 D0805 と祖先を比較し、許容を1,000 kmへ変更するか、初速差を反転して失敗条件を確認できます。「夜間読込」で追加探索の best.json も再計算できます。長期は軌道面内の回転、3軸の外乱は別途1時間の数値試験です。

[実験条件と追加探索](WaveLab-AL/arena/sun097.md) ／ [操作動画](WaveLab-AL/arena/LUNA60-Sun097-iPhone.mp4) ／ [3,653日までの試験](WaveLab-AL/arena/sunLong.md)

## Evolution Lab　太陽光で進化

「光の実験場」→「Evolution Lab　太陽光で進化」→「▶ 進化を再生」で4系統の親子と周回結果をたどれます。「＋ 自動探索」から自分の系統も作れます。太陽の四角錐は姿勢制御を仮定した条件で30周を維持し、初速差の符号を逆にすると約0.34周で離脱しました。材料の応答を固定した対照も比較できます。

[操作と再現手順](WaveLab-AL/arena/evolution.md) ／ [iPhone用の操作動画](WaveLab-AL/arena/LUNA60-Evolution-iPhone.mp4) ／ [116件の検証記録](WaveLab-AL/arena/evoValidation.csv)

## 光で位置を知る　外部測位を減らす実験

[光の実験場](WaveLab-AL/arena/LUNA60-Arena.html)　·　[73秒の縦動画](WaveLab-AL/arena/LUNA60-Navigation-iPhone.mp4)　·　[単体の手順と成績](WaveLab-AL/arena/mapNav.md)　·　[立体・紐の視差](WaveLab-AL/arena/arrayNav.md)　·　[自然光での軌道推定](WaveLab-AL/arena/sunNav.md)

「光の実験場」→「光で位置を知る」→「実例を選ぶ」→「明暗＋記憶で達成」で試験615を再生できます。「太陽で10周を維持」と「太陽で初速を反転」も比較できます。軌道試験では初期位置・時計・姿勢を既知とし、自然光から進行方向の初速差を推定します。

## 場を読む飛行　単体の適応実験

[光の実験場](WaveLab-AL/arena/LUNA60-Arena.html)　·　[縦画面の実演](WaveLab-AL/arena/LUNA60-Field-iPhone.mp4)　·　[14,000飛行の結果と手順](WaveLab-AL/arena/fieldFlight.md)

「場を読む飛行」→「場を学習する」→ ▶ で、2層の間にできる明暗から入射条件を推定し、飛行中に第2層を切り替える実験を再生できます。7形態の単体を用意しました。「途中で横から衝撃」を選び、場だけを読む場合と測位も使う場合を比べてください。センサーや可変層は仮定した装置です。

「内部をスローで見る」では等速から1/20倍まで選べます。停止すると1周期を24分割したコマ送りも使えます。

## 何周も飛ばして、個体の内部を観察する

[光の実験場](WaveLab-AL/arena/LUNA60-Arena.html)　·　[縦画面の実演](WaveLab-AL/arena/LUNA60-Continuous-iPhone.mp4)　·　[100周までの記録](WaveLab-AL/arena/orbitSeries.md)　·　[電場と力の計算](WaveLab-AL/arena/waveProbe.md)

「地球周回」または「太陽周回」の「総周回数」に整数を入力するか「連続」を選びます。許容範囲から離脱しても飛行は続きます。再生中は周回表示から目標の周回数を変更し、姿勢を選んだ場合と固定した場合の最大偏差を比較できます。

「個体の詳細」→「60 GHzで別試験」（追尾照射ありなら「電磁波・入射角」）から「透過 ON」「断面」を試してください。入射角を0〜360°で変えると、層間を進む電場の近似と力の矢印を見比べられます。角度の操作はこの比較試験だけに反映します。

## 紐の再投入と失敗の分析

「紐の設計室」で形を直したら、左下の「地球へ投入」で編集したままの姿勢を試せます。再学習は不要です。「失敗の原因」で最初の超過と各個体の力を調べ、「この形で学習」から3,000回の飛行データを使って初期姿勢を学習できます。学習の評価は1/12周です。地球・太陽への投入では初期設定で1周を計算し、「周回数」から[複数周や連続再生](WaveLab-AL/arena/loomSeries.md)を選べます。重心の軌道を自動で修正する機能はありません。

[1周の比較と計算結果](WaveLab-AL/arena/loomLong.md)　·　[約41秒の操作動画](WaveLab-AL/arena/LUNA60-FullOrbit-iPhone.mp4)

[約74秒の操作動画](WaveLab-AL/arena/LUNA60-Forces-iPhone.mp4)　·　[7体の再現手順](WaveLab-AL/arena/training.md)　·　[力の内訳](WaveLab-AL/arena/loomForces.md)　·　[姿勢の学習](WaveLab-AL/arena/loomFit.md)

## 紐の試験室　複数の設計を学習し、地球と太陽で比較する

[ゲーム単体版](WaveLab-AL/arena/LUNA60-Arena.html) ／ [6段階のガイド](WaveLab-AL/arena/training.md) ／ [約78秒の操作動画](WaveLab-AL/arena/LUNA60-Training-iPhone.mp4) ／ [計算条件と失敗例](WaveLab-AL/arena/loomSearch.md)

「紐の設計室」→「ガイド」から始めます。「試験に追加」で案を並べ、試験室で1案あたり60〜3,000回の探索を実行。学習結果を版ごとに残し、最大32案を一斉に再生できます。学習対象は初期姿勢と個体の配置です。周回中に配置がどこまで保たれるかを各案で独立に計算します。

## 紐の設計室　3Dでつないで、軌道上で飛ばす

[ゲーム単体版](WaveLab-AL/arena/LUNA60-Arena.html) ／ [約75秒の縦動画](WaveLab-AL/arena/LUNA60-Loom-iPhone.mp4) ／ [設計室の操作](WaveLab-AL/arena/loom.md) ／ [運動方程式・失敗例](WaveLab-AL/arena/loomPhysics.md)

「光の実験場」→「紐の設計室」。白紙から個体をつなぐか、直線・三角形・四角形・円形・立方体を編集できます。「全体の姿勢」で軌道に対する向きを変え、「張力を見る」で張力やたるみを比較します。地球と太陽の基準円軌道に沿う視点で、公転周期の 1/12 時点の短期判定とその後の変化を比較できます。

## 紐の群れと軌道のずれ

[実験場を開く](WaveLab-AL/arena/LUNA60-Arena.html) ／ [紐の群れの動画](WaveLab-AL/arena/LUNA60-Strings-iPhone.mp4) ／ [張力・測距の152条件](WaveLab-AL/arena/bundle.md) ／ [周回と通信の動画](WaveLab-AL/arena/LUNA60-Orbits-iPhone.mp4) ／ [光圧と軌道修正](WaveLab-AL/arena/orbital.md)

「光の実験場」→「紐の群れ」で、最大64本に各101体を配置できます。地球・太陽を切り替え、紐の長さ、隣の紐との間隔、個体数と本数を変更できます。「交互に半径を変える」→「▶」で、同じ列にいた紐が公転速度の違いで分離する様子を確認できます。重力と張力が釣り合う定常円運動を使い、柔らかい紐の振動や衝突は計算しません。

## 光の実験場　個体を投入してスキルを育てる

**[3Dゲーム単体版](WaveLab-AL/arena/LUNA60-Arena.html)** ／ [操作動画](WaveLab-AL/arena/LUNA60-Arena-iPhone.mp4) ／ [遊び方とスキルツリー](WaveLab-AL/arena/README.md) ／ [物理モデル](WaveLab-AL/arena/physics.md) ／ [通信の比較](WaveLab-AL/arena/radio.md)

「光の実験場」または「プリセット」→「光の実験場」。課題01で通信型を×10で投入し、最初の失敗を観察してから「全個体を学習」を選びます。通過した個体を右クリックして重みを保存し、層を固定して別のお題に挑めます。無重力・姿勢固定での数値実験です。

## 造形ラボ　手で形を変えて遊ぶ

**[すぐに遊べる単体版](WaveLab-AL/clay/LUNA60-Clay.html)** ／ [43秒の縦動画](WaveLab-AL/clay/LUNA60-Clay-iPhone.mp4) ／ [7つのお題と操作ガイド](WaveLab-AL/clay/README.md) ／ [群れの物理](WaveLab-AL/clay/swarm-validation.md) ／ [個体の物理](WaveLab-AL/clay/plate-validation.md)

「造形ラボ」または「プリセット」→「造形ラボ」。最初は橙の1体をつかんで、緑の仲間のすぐ右まで引いてみてください。手を離すとその配置で24時間分を計算し、間隔・通信・速度差から判定します。個体モードでは2層の位相板をなぞって彫り、入射と出射の運動量から横推力を求めます。群れと個体は別の試験です。自由造形、直近24案の履歴、比較、JSON保存にも対応しています。

## 環境に応じて変わる群れ SW37〜44

[3D 実験室](WaveLab-AL/adaptive/LUNA60-Adaptive.html) ／ [縦動画 56 秒](WaveLab-AL/adaptive/LUNA60-Adaptive-iPhone.mp4) ／ [比較結果・失敗例・再現方法](WaveLab-AL/adaptive/README.md) ／ [1,000 体への拡張](WaveLab-AL/adaptive/scale_up.md) ／ [太陽周回](WaveLab-AL/adaptive/orbit.md)

「プリセット」→「環境に応じて変わる群れ」で 53 例を再生。SW38 は左右に分かれて危険域を避け、SW41 は通信網を二つに分けた後に共通の合図で合流する。SW43 は散開した低応答の三軸交差型 8 体で、飛行中の学習により 17/32 から 26/32 に改善した。SW44 は継承した群れがまとまっていても、共通の初速ずれで全 8 例が目標の 100 km 圏を出た。理想的な姿勢拘束と近傍観測を置いたシミュレーション。公転の共通誤差を自律的に修正する能力は未達。

## 小型機の学習と群れ SW30〜36

[3D 実験室](WaveLab-AL/compact/LUNA60-Compact.html) ／ [縦動画 57 秒](WaveLab-AL/compact/LUNA60-Compact-iPhone.mp4) ／ [条件と再現方法](WaveLab-AL/compact/README.md) ／ [独立検算](WaveLab-AL/compact/audit.md) ／ [太陽周回](WaveLab-AL/compact/heliocentric.md) ／ [60 GHz での集団行動](WaveLab-AL/compact/school.md)

「プリセット」→「小型機の学習と群れ」。一辺 25 mm の三軸交差と 6 面立方体を中心に 62 例を再生できます。SW33 では光の履歴を使うと通常外乱からの姿勢復元が 28/32 件と 19/32 件。SW35 では相対的な隊形を保っても重心が目標軌道を離れます。SW36 は担当位置を与えない 8 体の相互通信と速度合わせを試し、学習後の基準条件で両形状とも 24/32 件に合格しました。光学応答と送受信器を理想化したシミュレーションです。

## 複合個体の光圧実験 SW29

[3D 実験室](WaveLab-AL/assembly/LUNA60-Assembly.html) ／ [縦動画 約 41 秒](WaveLab-AL/assembly/LUNA60-Assembly-iPhone.mp4) ／ [全方向の比較と再現手順](WaveLab-AL/assembly/README.md) ／ [6 自由度の運動](WaveLab-AL/assembly/dynamic.md)

「プリセット」→「複合個体の光圧実験」。最初は 6 枚で閉じた立方体です。左上の寸法表示または「詳細設定」で板の一辺と 1 枚の質量を変更できます。「分解」で構造を見て、「形状比較」で同じ光を受ける単板、L 字、十字、三面角、三軸交差と比べます。「L 字」で「＋Z」を選んで再生すると、約 277 秒でトルクが反転します。板は 50 mm 角・10 g で、鏡面反射と吸収を仮定しました。物理ニューラルネットワークの回折計算はこの試験には含めていません。

## 群体と星の実験室 SW22〜28

[単体版](WaveLab-AL/spatial/LUNA60-Spatial.html) ／ [縦動画 60 秒](WaveLab-AL/spatial/LUNA60-Spatial-iPhone.mp4) ／ [試験条件と再現手順](WaveLab-AL/spatial/README.md) ／ [再生できる 49 例](WaveLab-AL/spatial/summary.csv)

「プリセット」→「群体と星の実験室」。SW22 は微小な偏心による回転、SW23 は遮光と反射、SW24 は担当位置を与えない 5 体の集合を扱います。SW25〜26 の太陽周回と SW27〜28 の連星・階層三重星では、姿勢保持を理想化しています。重心が目標に残るか、群れの形が残るか、停止機も含めて安全かを分けて読みます。

## 3D 群体実験 SW17〜21 と学習の継承

[単体版](WaveLab-AL/volume/LUNA60-Volume.html) ／ [縦動画 62.5 秒](WaveLab-AL/volume/LUNA60-Volume-iPhone.mp4) ／ [実験計画 SW17〜36](WaveLab-AL/volume/ROADMAP.md) ／ [条件と再現手順](WaveLab-AL/volume/README.md) ／ [39 条件の成績](WaveLab-AL/volume/summary.csv)

「プリセット」→「3D 群体実験」。SW19 は初期の高さと上下速度がゼロの 8 体が、光圧を調整して立方体の頂点に向かう過程を再生します。SW21 では故障後に漂流する 9 号を 10 号が避けて測位の役割を引き継ぎます。個体の移動を 3 軸で計算し、姿勢は固定しています。

[学習済みの版を固定する仕組みと結果](WaveLab-AL/volume/LEARNING.md) ／ [学習の比較動画 40 秒](WaveLab-AL/volume/LUNA60-Learning-iPhone.mp4)

SW20 では同じ初期値で「V0 固定版」「V1 効率補正」「V2 効率補正＋Z制動」「対照 Z制動のみ」を比較できます。個体ごとの効率を既知と仮定して追加の制御係数を探索した数値実験です。

## 群体の育成と太陽周回 SW11〜16

[単体版](WaveLab-AL/formation/LUNA60-Formation.html) ／ [縦動画 約 79 秒](WaveLab-AL/formation/LUNA60-Formation-iPhone.mp4) ／ [結果・条件・再現手順](WaveLab-AL/formation/README.md) ／ [45 条件の成績表](WaveLab-AL/formation/summary.csv) ／ [測位機の故障・引き継ぎ](WaveLab-AL/formation/robust.md)

「プリセット」→「群体の育成と太陽周回」。SW11〜15 の自由空間で隊形を学習したあと、SW16A〜J で 12 体を太陽周回軌道に投入します。SW16B は隊形を維持しても目標から離れる例、G は 1 体だけが目標との角度差を測る例です。I は測位の引き継ぎ、J は 10 年間の追試です。通信と測位、光圧の切り替えを理想化した数値実験です。

## 群体実験 SW01〜10

[単体版](WaveLab-AL/swarm/LUNA60-Swarm.html) ／ [縦動画 59 秒](WaveLab-AL/swarm/LUNA60-Swarm-iPhone.mp4) ／ [実験結果と再現手順](WaveLab-AL/swarm/README.md) ／ [全 30 条件の集計](WaveLab-AL/swarm/summary.csv) ／ [三重星系](WaveLab-AL/swarm/triple.md)

「プリセット」→「群体実験 SW01〜10」。SW05 で「脱落を試す」を押し、03・07・11 を停止して通信方式を切り替えます。「実験条件」には 100 体・1,000 体での円環と格子の比較もあります。

通信ありで 12 時間の走光性試験に合格しましたが、24 時間では全方式で失敗しました。三重星系では停止予定の 3 体を除く 9 体が 365 日後も主星の周囲を公転し、終盤の集団維持には失敗しました。理想化した受信器と光圧制御を仮定した数値実験です。

## 物理人工生命の育成 AL15〜32

[育成実験の単体 HTML](WaveLab-AL/nursery/LUNA60-Nursery.html) ／ [50 秒の縦動画](WaveLab-AL/nursery/LUNA60-Nursery-iPhone.mp4) ／ [全課題と再学習の手順](WaveLab-AL/nursery/README.md) ／ [再試験一覧](WaveLab-AL/nursery/retests.csv)

統合版の「プリセット」→「物理人工生命の培養実験 AL15〜32」を開きます。AL26 では横から 2 度外乱を加えます。熱の履歴を利用する個体が光の強度勾配を手掛かりに、中心線へ戻る様子を再生できます。右上の「再試験」では各設計が前の課題をどれだけ維持できたかを確認できます。

各段階の選定直後は 18 課題中 14 課題で合格。最後の個体が再試験で合格したのは 5 課題です。AL29 の円軌道は 1 年の判定では 100 km 以内に収まりましたが、延長すると約 930 日で離脱。AL32 の 10 年試験は段階学習と直接学習の両方で失敗しました。

## 太陽光だけの軌道実験 AL9〜14

[単体 HTML](WaveLab-AL/sunlab/LUNA60-Solar.html) ／ [iPhone 用の縦動画](WaveLab-AL/sunlab/LUNA60-Solar-iPhone.mp4) ／ [結果・限界・再現手順](WaveLab-AL/sunlab/README.md) ／ [全 90 件の CSV](WaveLab-AL/sunlab/trials.csv)

統合版の「プリセット」→「太陽光だけの軌道実験 AL9〜14」で再生できます。初期条件を選び、「6件を比較」で反射板、線形 NN、非線形 NN、熱記憶、姿勢と軌道の同時最適化、世代進化を見比べます。50 mm 角・10 g の機体が太陽光を直接受け、独立したグレーティングカプラと人工照射は使いません。

進行方向 ＋0.7 mm/s の例では、姿勢固定と仮想的な温度応答を使った AL11・12 が 2 年間は許容 100 km 圏内に残りました。10 年まで延長すると両方とも離脱しています。自律的な長期復帰は未確認です。

## 自由に描いた格子を外部照射で試す

[外部照射実験室](WaveLab-AL/legacy/WaveLab/LUNA60-External.html) ／ [360°照射と組合せ実験の動画](WaveLab-Studio/LUNA60-Bench-iPhone.mp4) ／ [初期版の動画](WaveLab-Studio/LUNA60-External-iPhone.mp4) ／ [全42条件の数値](WaveLab-AL/legacy/WaveLab/external-results.csv) ／ [計算方法と注意点](WaveLab-AL/legacy/WaveLab/README.md#外部照射実験室)

ダウンロードした LUNA60-External.html を WebGL 2 対応ブラウザーで開くと実験室から始まります。通常版では「一点に集める」画面の「自由造形・外部照射」から入ります。

1. **自由造形**で下絵を選ぶか、白紙から曲線、格子、テーパーなどを描きます。「拡大作図」で細い線を調整できます。物理NNは0〜3枚の位相層です。
2. **外部照射**で一方向の連続照射、または途中で切替を選びます。A・B それぞれの入射角と電力、目標の速度角を設定し、3Dで波の向きと力の向きを確かめます。
3. **直進・転向**で姿勢を固定した予測を再生します。学習しても失敗する場合は「形を直す」「照射を変える」から再試行できます。画面上の「保存・読込」で実験条件と設計の JSON、試験画面で時系列 CSV を保存できます。
4. **組合せ実験**で「詳細設定」→「移動」ON →「適用して再生」。次は「回転」も ON にして軌跡と速度を比べます。初期状態では両方 OFF で、静止したまま力とトルクを調べられます。

**入射方向の変え方**　「02 外部照射」の円をドラッグするか、スライダーまたは数値で指定します。Y–Z 面内の 0°（＋Z）から 90°（＋Y）、180°（−Z）、270°（−Y）を通り 360° で元に戻ります。板の真横からは投影面積がゼロになる近似です。3D ビュー内をドラッグするとカメラが回ります。「操作 ?」からキー操作を確認できます。

**同じ形で成功と失敗を再現**　「成功例」→「対向する弧」を選び、04 で移動を ON にします。600秒後の目標に対する速度の誤差は姿勢固定で 0.08°、X 軸回転を許すと 9.21°。後者は許容角 5° を超えます。[9例の比較](WaveLab-AL/legacy/WaveLab/preset-motion.csv) ／ [設計探索の全結果](WaveLab-AL/legacy/WaveLab/design-search-results.csv)

すぐに試すには「見本を読込」の「転向」→「目標方向を学習」。同じ円柱列を残して位相層2枚を更新すると、600秒後の目標35°に対する速度の誤差が6.34°から1.92°へ縮まります。「強さだけ変更」では転向角は0°です。見本ボタンは形状と条件の両方を切り替えます。自分の設計は先に JSON 保存してください。

## 格子と物理ニューラルネットワークで直進を試す

[波動設計を直接開く HTML](WaveLab-AL/legacy/WaveLab/LUNA60-WaveLab.html) ／ [29秒の操作動画](WaveLab-Studio/LUNA60-Couplers-iPhone.mp4) ／ [試験条件と計算方法](WaveLab-AL/legacy/WaveLab/README.md#格子と直進試験) ／ [51条件の結果](WaveLab-AL/legacy/WaveLab/recoil-results.csv)

1. 「一点に集める」の右上にある「格子・直進試験」を開きます。初代の HTML から直接、または Studio の「実験室」から波動設計に入れます。
2. 「波と構造」で12種の格子を選び、物理NNを0〜3層で重ねます。赤青は波の正負です。矢印と動く印で導波路から格子、格子から受信面への進行を追えます。「出射分布」の白い輪は出ていく波の平均方向です。
3. 「直進の見本」→「直進を学習」で ＋Y 偏向格子を保ち、位相層2枚だけを更新します。−Z 軸からの速度のずれが 17.80° から 3.93° に縮まります。「放射時間」を200秒にして惰性飛行を、「姿勢・Y 軸」を ＋0.3°/s にして失敗例も確かめてください。各条件を個別に比べるには、もう一方の設定を初期値に戻します。

この試験は機内電源で電磁波を放射したときの反作用を扱います。無重力で姿勢を固定し、静止状態から一定の力を加えると、目標からずれていても軌跡は直線になります。ここでの課題はその直線を狙った方向に合わせることです。公転中の軌道復帰は別の飛行試験で扱います。

## 電磁波で飛ぶ向きが変わる理由を見る

[32秒の操作動画](WaveLab-Studio/LUNA60-Motion-iPhone.mp4) ／ [4条件の比較データ](WaveLab-Studio/checks/motion-586.csv)

1. 飛行画面の「波の流れ」を開きます。すぐに試せる例は「プリセット」→「学習後」→「586秒の波」です。この見本を選ぶと現在の飛行が切り替わります。
2. 赤と青は人工波の位相、橙の矢印は選んだ波が機体に及ぼす力、水色の矢印は目標との速度差です。「層を開く」で回折層の前後を見比べ、ドラッグで視点を回します。「時刻を進める」で軌道上の時刻も変わります。
3. 「60 GHz」→「切って比較」→「450 秒後」で、人工波を切ると軌道の偏差がどう変わるかを予想してみてください。元の飛行はそのままです。「進む向き」からは公転速度と目標との速度差を別々に3D表示できます。

## 初めての飛行

1. 「設計工房」→「試行記録」→「設計・学習の見本」→「月・軌道復帰 格子＋NN」を選びます。
2. 「学習前から設計」で格子と回折層を確認して、そのまま軌道に投入します。失敗したら「再学習」から固定された格子を残して凹凸の高さを探索します。
3. 「候補を採用」して再投入します。600秒の判定を過ぎても時間を進め、1,071秒付近に再び範囲外へ出る様子を確認してください。見本の「電力 −15%」も試せます。
4. 「ベクトル」で力の先端の履歴と予測を、「全体マップ」で位置と偏差を観察します。「実験室」から波動設計に戻れます。

## ゲームの発展

| 収録版 | 試せること | ゲーム本体 |
|---|---|---|
| 初代 Wave Lab | 波を集める場所と避ける場所を描き、格子を逆設計する | [Wave Lab](WaveLab-AL/legacy/WaveLab/LUNA60-WaveLab.html) |
| Wave Lab AL | AL1〜AL8・実験1〜6、姿勢・熱・群体・40 kHzの地上試験準備 | [AL](WaveLab-AL/LUNA60-WaveLab-AL.html) |
| Flight | 宇宙飛行を主画面にして、自由姿勢で学習前後を比較する | [Flight](WaveLab-Flight/LUNA60-Flight.html) |
| Orbit | 天体、食、照射、判定時間を過ぎた軌道と予測を比較する | [Orbit](WaveLab-Orbit/LUNA60-Orbit.html) |
| Studio | 2層512セルの造形、照射、学習、軌道投入、再設計を反復する | [Studio](WaveLab-Studio/LUNA60-Studio.html) |

Wave Lab はゲーム全体の名前です。飛行は波動設計の成果を運動として試す機能です。各版は当時の比較試験用に独立した状態で保存しています。初代の集光スコアをそのまま推力へ変換する機能はありません。初代のソースは AL 版のビルド入力も兼ねます。AL の legacy 内には比較試験に必要な小規模な先行計算も収録しています。既存の研究リポジトリ全体やローカルの作業記録は含みません。

## 研究資料と限界

- [初代の操作と理論](WaveLab-AL/legacy/WaveLab/README.md) ／ [AL実験とソースの対応表](WaveLab-AL/README.md) ／ [AL結果](WaveLab-AL/LUNA60-AL-Report.md) ／ [各実験の動画](WaveLab-AL/video)
- [天体と物理定数](WaveLab-Studio/worlds.md) ／ [Orbitの検証](WaveLab-Orbit/LUNA60-Orbit-Report.md) ／ [Orbitの縦動画](WaveLab-Orbit/LUNA60-Orbit-iPhone.mp4)
- [工房の9例](WaveLab-Studio/checks/studio-benchmark.csv) ／ [未学習400試験](WaveLab-Studio/checks/studio-random.csv) ／ [質量変更](WaveLab-Studio/checks/studio-mass.csv)
- [3Dプリント用の試験片](WaveLab-AL/print) ／ [実測入力用CSV](WaveLab-AL/results/measure-template.csv)

学習は製造前の形状探索です。飛行中の材料は形状を保持します。工房の飛行には2層位相板の近似を使い、外部送信機が目標を追跡する条件を含みます。保存した全波解析、簡略化した飛行計算、将来の実機実験は分けて評価します。有限時間の成功から長期自律性は推定できません。

## 再現

Windows、Python 3.12、NumPy、SciPy、Numba、Node.js 24 で確認。リポジトリ直下で以下を実行すると、一時フォルダーで16版を再構築し、保存した計算と照合します。

~~~powershell
python verify.py
python verify.py --full --ui
~~~

--full は9例の形状探索、未学習400件、質量変更に加え、AL9〜32 と SW01〜28 の数値実験の再現、SW20・24 の追加学習と旧版の照合、SW29 の独立した光線追跡、SW30〜36 の学習・姿勢の独立検算・群体運動・太陽周回と SW37〜44 の環境適応・継承・3 年間の公転、造形ラボと既存の群れモデルの照合を行います。--ui は Playwright と Chrome または Chromium を使います。標準試験は保存した電磁場を使用します。GPUでの再計算と動画生成は各版の説明を参照してください。厳密な出力比較ではOS、浮動小数点演算や数値ライブラリの差が現れる場合があります。

Three.js の著作権とライセンスは [LICENSE-Three.txt](WaveLab-Studio/LICENSE-Three.txt) を参照。地球と月のテクスチャは Three.js examples の素材を使用しています。

## 配布ファイルの照合

GitHub 版の工房動画は転送用に再圧縮しています。解像度780×1688、958フレーム、再生時間53.22秒で、元の映像との全フレームの平均SSIMは0.99845です。WaveLab-Studio/checks/rebuild.txt の separate movie は初回配布動画の照合値です。各版のハッシュ一覧は当時の対象ファイルのみを収録しています。波の流れと自然光試験を含むGitHub版全体の確認にはルートの verify.py を使ってください。
