# 分析連携仕様 v0.45.1 (experimental)

既存の素材単体分析の analysis.json / timeline.json / subtitles.srt / project.ymmp / thumbnails を保持。区間解析が現在のシーンと一致する場合、同一ZIPに highlight_analysis.json, frame_analysis.json, audio_analysis.json, scene_analysis.json と interval_thumbnails/ を収録する。素材単体の audio/scene データが同時にある場合は sourceAnalysis にも保持する。manifest は収録状態を明示する。タイムライン変更後の古い結果は出力しない。

音声: 固定版 Mediabunny の BlobSource / Input / AudioSampleSink を利用し、音声トラックを順次デコード、PCMを蓄積せず約20ms（長時間は間隔を拡張、最大約60000区間）ごとの統計にする。CDNはライブラリのみで素材は外部送信しない。失敗時は32MiB/300秒以下の素材だけ Web Audio 全体デコードを試行する。対応コンテナ・コーデックは端末依存。未解析、デコード失敗、トラックなし、部分解析、実測無音、解析済みを区別する。部分解析は自動カット候補の根拠にしない。RMS、ピーク、dBFS、近似3帯域、音量急変、立上り/減衰、発話・効果音候補は機械的ヒューリスティック。BPM/拍・残響分離は未実装と明示する。

frame_analysis: 段階1（最大240点）、2（最大120点）、3（最大120点）。親サンプルも保存、range start/end は選択区間の相対秒。requestedSourceTime と actualSourceTime は代表映像の元素材秒、timelineFrame は編集FPSの概算フレーム。sourceFrameEstimate は元FPS不明のため null。画像は64x36の分析用JPEG。映像変化は画素差であり、被写体運動/カメラ運動/手ブレ/接近の原因分離は未実装。意味的な感情・重要度の評価なし。

highlight_analysis: 既存UIと同じ ranked candidates, activity, details, mixed。スコアは利用可能な映像変化（細かさ補助）・音量・字幕の最大値。各候補に欠損指標・根拠・時間精度・関連画像・保護/余韻/カット候補を付す。信頼度は統計校正されていない。scene_analysis はUIの行とチェック状態、分類設定、保護区間を保持。

時間: mapping にアイテムID、素材ID、レイヤー、sceneIndex、fps、timelineStart/End、sourceOffset、rateModel、segments。現行の再生経路は等速（1）であり可変速適用は未実装。将来の区間別レート用に segments を用意。代表映像が異なる場合 visualMapping を別記。フレーム番号は編集タイムラインの0始まり、丸め値。元動画のフレーム番号は推測しない。

検証: 純粋関数の合成PCM・欠損・状態・時刻・ZIP用モデルのテストを追加。iPhone実機、MOV/MP4/AACなど実ファイル、長時間性能、速度変更、電車映像、ブラウザZIP実動作は未検証。
