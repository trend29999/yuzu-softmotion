# Yuzu SoftMotion 2.1 と女神コレクション

**[3D デモを試す](https://trend29999.github.io/yuzu-softmotion/ja/?motion=run&load=hybrid&view=map)** · **[水星のゆずを撮影する](https://uncensorcloud.com/mercury-yuzu/?lang=ja&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run)** · [重みを入手](studio/yuzu-softmotion-studio.safetensors) · [English](README.md) · [中文](README.zh.md)

Yuzu SoftMotion は、[Goddess Collection（女神コレクション）](https://uncensorcloud.com/ja/goddess-collection/?utm_source=github&utm_medium=readme&utm_campaign=softmotion_21)の 3D キャラクターに二次動作を加えるモデルです。左右それぞれに 24 個の入力を与え、1 秒間に 60 回、81 点の三次元変位を予測します。

[![SoftMotion 2.1 の変位マップと波形](assets/preview.png)](https://trend29999.github.io/yuzu-softmotion/ja/?motion=run&load=hybrid&view=map)

**動きを止めて、条件だけを変えてみてください。** 陸上、水中、前腕で支えた状態、適応ブレンドを切り替えると、同じ動作履歴から変位を再計算します。[左右非対称の姿勢](https://trend29999.github.io/yuzu-softmotion/ja/?shape=uneven&pose=reach)や[ジャンプ](https://trend29999.github.io/yuzu-softmotion/ja/?motion=jump&load=bearing)も比較できます。

## ランウェイは彼女のもの。カメラはあなたの手に。

[水星のゆずの 3D スタジオ](https://uncensorcloud.com/mercury-yuzu/?lang=ja&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run)で、足が床を離れる瞬間を止めてみましょう。横から撮るか、ローアングルで撮るか。表情や照明、被写界深度を調整して、好きな一枚を保存できます。

2026 年 12 月 29 日時点で衣装 26 セット、ポーズと動作 68 種類、シーン 11 種類。基本操作と衣装のプレビューは無料です。衣装を編集するには、有効な Plus または Pro の契約、もしくは衣装の永久アンロックが必要です。[更新履歴](https://uncensorcloud.com/ja/goddess-collection/updates/)

## 再現できる評価

2.1 の重みは 768,016 バイト、学習パラメーターは 175,552 個です。合成シミュレーターと比較した三次元変位の RMSE は、1,024 本の動作で 2.0 の 0.292 mm から 2.1 の 0.277 mm に下がりました。実際の人体に対する測定精度は未検証です。公開デモでは簡略化した衣装と接触の制約を使います。キャラクター本体と専用リグはスタジオでのみ利用できます。

Node.js 24 で `npm ci`、`npm test`、`npm run build` を実行します。`python -m http.server 8080 --bind 127.0.0.1 --directory work/site` で[ローカル版](http://127.0.0.1:8080/ja/)を開けます。

[技術資料](docs/technical.md) · [ベンチマーク](reports/studio-benchmark.json) · [キャラクター調査](docs/roadmap.md) · [言語別の閲覧数](reports/character-interest.md)

コードと重みに個別の再利用ライセンスは設定されていません。[サードパーティーに関する表示](THIRD_PARTY.txt)。
