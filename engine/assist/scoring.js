"use strict";

globalThis.AssistScoring = (() => {
  const labels = {
    visual: { colorVariety: "色数", colorComplexity: "色の複雑さ", saturation: "彩度", brightness: "明度",
      contrast: "コントラスト", edgeDensity: "輪郭密度", sharpness: "鮮明度", change: "比較フレームとの差", colorRarity: "色の希少性",
      colorChange: "隣接サンプルの色分布差", brightnessChange: "隣接サンプルの明度差" },
    audio: { rms: "RMS", peak: "ピーク", frequencyComplexity: "周波数の複雑さ", spectrumChange: "スペクトル変化", rarity: "音の希少性",
      volumeChange: "隣接サンプルのRMS差", stereoDifference: "左右チャンネル差" },
    ocr: AssistOCR.metrics,
  };
  const extraMetrics = new Set(["colorChange", "brightnessChange", "volumeChange", "stereoDifference"]);
  const defaults = { visual: 70, audio: 20, ocr: 10 };

  function normalize(weights) {
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    return Object.fromEntries(Object.entries(weights).map(([key, weight]) => [key, sum ? weight / sum : 0]));
  }

  function weighted(weights, get) {
    let sum = 0, used = 0;
    for (const [key, weight] of Object.entries(weights)) {
      const value = get(key);
      if (!weight || !Number.isFinite(value)) continue;
      sum += weight * value;
      used += weight;
    }
    return used ? Math.min(1, Math.max(0, sum / used)) : null;
  }

  function evaluate(result, config) {
    const weights = normalize(config.weights);
    const scores = result.rows.map(row => weighted(weights, key => weighted(config.details[key], metric => row[key]?.[metric])));
    return { weights, scores, candidates: extract(result.rows, scores, config.candidates) };
  }

  function extract(rows, scores, options) {
    const threshold = options.minimum / 100;
    const groups = [];
    for (const [i, row] of rows.entries()) {
      if (scores[i] === null || scores[i] < threshold) continue;
      const previous = groups.at(-1);
      if (previous && row.time.source - previous.end <= options.merge + 0.000001) {
        previous.end = row.end;
        if (scores[i] > previous.score) Object.assign(previous, { score: scores[i], time: row.time });
      } else {
        groups.push({ start: row.time.source, end: row.end, time: row.time, score: scores[i] });
      }
    }
    const candidates = [];
    groups.sort((a, b) => b.score - a.score || a.start - b.start);
    for (const group of groups) {
      if (group.end - group.start + 0.000001 < options.duration) continue;
      if (candidates.some(existing => Math.abs(existing.time.source - group.time.source) < options.spacing)) continue;
      candidates.push(group);
      if (candidates.length >= options.limit) break;
    }
    return candidates;
  }

  return { labels, defaults, extraMetrics, normalize, evaluate, extract };
})();
