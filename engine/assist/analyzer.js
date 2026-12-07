"use strict";

globalThis.AssistAnalyzer = (() => {
  function rpc(worker, signal, data, transfers = []) {
    return new Promise((resolve, reject) => {
      function cleanup() {
        worker.removeEventListener("message", message);
        worker.removeEventListener("error", failure);
        signal.removeEventListener("abort", abort);
      }
      function abort() { cleanup(); reject(new Error("停止しました。")); }
      function failure() { cleanup(); reject(new Error("解析ワーカーを実行できません。HTTP経由で開いてください。")); }
      function message(event) {
        cleanup();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.value);
      }
      if (signal.aborted) { abort(); return; }
      worker.addEventListener("message", message);
      worker.addEventListener("error", failure);
      signal.addEventListener("abort", abort, { once: true });
      try { worker.postMessage(data, transfers); } catch (error) { cleanup(); reject(error); }
    });
  }

  async function seek(media, time, wait, signal) {
    signal.throwIfAborted();
    if (Math.abs(media.currentTime - time) > 0.0001) {
      await wait(media, "seeked", signal, () => { media.currentTime = time; });
    }
    if (media.readyState < 2) await wait(media, "loadeddata", signal, null, () => media.readyState >= 2);
    signal.throwIfAborted();
  }

  function crop(media, region) {
    return [media.videoWidth * region.x, media.videoHeight * region.y,
      media.videoWidth * region.width, media.videoHeight * region.height];
  }

  async function analyze(media, source, config, range, { signal, wait, checkpoint, progress, sampleLimit }) {
    if (typeof Worker !== "function" || location.protocol === "file:") {
      throw new Error("Web Workerを利用できるブラウザで、HTTP経由で開いてください。");
    }
    const worker = new Worker("engine/assist/feature-worker.js");
    const warnings = [];
    let audioContext;
    try {
      const duration = range.sourceEnd - range.sourceStart;
      const step = Math.max(config.interval, duration / sampleLimit);
      const count = Math.min(sampleLimit, Math.ceil(duration / step));
      if (step > config.interval) warnings.push("サンプル上限に合わせて取得間隔を広げました。");
      const rows = Array.from({ length: count }, (_, i) => {
        const sourceTime = range.sourceStart + i * step;
        return { time: AssistModel.time(range, sourceTime),
          end: Math.min(range.sourceEnd, sourceTime + step), visual: null, audio: null, ocr: null };
      });
      let tracks = [];
      if (media.videoWidth && media.videoHeight) {
        let provider;
        const observations = [];
        if (config.ocr) {
          try { provider = AssistOCR.detector(); } catch (error) { warnings.push(error.message); }
        }
        const canvas = document.createElement("canvas");
        canvas.width = config.resolution;
        canvas.height = Math.max(2, Math.round(canvas.width * 9 / 16));
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas 2Dを利用できません。");
        const region = crop(media, config.region);
        const maxHistory = Math.min(120, rows.length, Math.ceil(config.comparison / step) + 2);
        const history = new Array(maxHistory);
        const lag = Math.max(1, Math.round(config.comparison / step));
        for (const [i, row] of rows.entries()) {
          await checkpoint();
          let reference = i >= lag && lag <= maxHistory ? history[(i - lag) % maxHistory] : null;
          if (i >= lag && !reference) {
            await seek(media, rows[i - lag].time.source, wait, signal);
            ctx.drawImage(media, ...region, 0, 0, canvas.width, canvas.height);
            reference = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          }
          await seek(media, row.time.source, wait, signal);
          ctx.drawImage(media, ...region, 0, 0, canvas.width, canvas.height);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          history[i % maxHistory] = pixels.slice();
          row.visual = await rpc(worker, signal, { kind: "visual", pixels, width: canvas.width, reference }, [pixels.buffer]);
          if (provider) {
            try { observations[i] = await AssistOCR.observe(provider, media, config.region); }
            catch { provider = null; warnings.push("画面内文字認識を継続できませんでした。"); }
          }
          progress(0.8 * (i + 1) / rows.length);
        }
        if (observations.length) tracks = AssistOCR.aggregate(rows, observations, range);
        if (rows.some(row => row.ocrIncomplete)) warnings.push("OCRの4,000区間上限に達しました。既存文字の追跡は継続しますが、一部の新規文字は未記録です。");
        const historyMetrics = await rpc(worker, signal, { kind: "rarity", frames: rows.map(row => row.visual.colors) });
        rows.forEach((row, i) => {
          row.visual.colorRarity = historyMetrics[i].rarity;
          row.visual.colorChange = historyMetrics[i].change;
          if (i) row.visual.brightnessChange = Math.abs(row.visual.brightness - rows[i - 1].visual.brightness);
        });
      }
      await checkpoint();
      const Audio = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
      if (!Audio || !source.file || source.file.size > 32 * 1024 * 1024 || media.duration > 300) {
        warnings.push("音響解析は対応ブラウザで32 MiB・300秒以下のローカルファイルに対応します。");
      } else {
        try {
          progress(0.85);
          audioContext = new Audio(1, 1, 22050);
          const bytes = await source.file.arrayBuffer();
          signal.throwIfAborted();
          const decoded = await audioContext.decodeAudioData(bytes);
          await checkpoint();
          const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i).slice());
          const features = await rpc(worker, signal, { kind: "audio", channels,
            rate: decoded.sampleRate, times: rows.map(row => row.time.source), ends: rows.map(row => row.end) },
          channels.map(channel => channel.buffer));
          rows.forEach((row, i) => { row.audio = features[i]; });
        } catch (error) {
          signal.throwIfAborted();
          warnings.push("音響データを取得できませんでした。音声トラックとコーデックを確認してください。");
        }
      }
      if (!rows.some(row => row.visual || row.audio)) throw new Error(warnings.join(" ") || "解析できるトラックがありません。");
      return { range, duration: media.duration, step, rows, tracks, warnings,
        ocrRegion: rows.some(row => row.ocr != null) ? { ...config.region } : null,
        ocrScoringVersion: AssistOCR.scoringVersion };
    } finally {
      worker.terminate();
      audioContext = null;
    }
  }

  return { analyze, seek, crop };
})();
