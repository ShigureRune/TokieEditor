"use strict";

globalThis.AssistModel = (() => {
  const schema = "ai-workspace-assist/1";
  const maxSamples = 7200;

  function number(value, min, max, label) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      throw new Error(label + "の範囲を確認してください。");
    }
    return value;
  }

  function settings(input) {
    const start = number(input.start, 0, 86400, "開始秒");
    const end = input.end === null ? null : number(input.end, start, 86400, "終了秒");
    if (end === start) throw new Error("終了秒は開始秒より後にしてください。");
    const interval = number(input.interval, 0.1, 3600, "取得間隔");
    const { x, y, width, height } = input.region;
    number(x, 0, 1, "領域X");
    number(y, 0, 1, "領域Y");
    number(width, 0.01, 1, "領域幅");
    number(height, 0.01, 1, "領域高さ");
    if (x + width > 1 || y + height > 1) throw new Error("領域を画面内に収めてください。");
    if (!["files", "clip", "clips", "timeline"].includes(input.scope)) throw new Error("解析対象を確認してください。");
    const resolution = input.resolution ?? 64;
    if (![32, 64, 128].includes(resolution)) throw new Error("解析解像度を確認してください。");
    const comparison = number(input.comparison ?? 0, 0, 3600, "比較間隔");
    const screenshotInterval = number(input.screenshotInterval ?? 10, 0.1, 3600, "定点撮影間隔");
    return { scope: input.scope, start, end, interval, resolution, comparison, screenshotInterval, ocr: input.ocr === true, region: { x, y, width, height } };
  }

  function range(config, duration, clip) {
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("素材の長さを取得できません。");
    const offset = clip?.offset ?? 0;
    const limit = Math.min(clip?.length ?? duration, duration - offset);
    const end = config.end ?? limit;
    if (config.start >= limit || end > limit + 0.000001) throw new Error("解析範囲が素材の長さを超えています。");
    return {
      sourceStart: offset + config.start,
      sourceEnd: offset + Math.min(end, limit),
      timelineStart: clip ? clip.start + config.start : null,
      timelineEnd: clip ? clip.start + Math.min(end, limit) : null,
    };
  }

  function time(range, source) {
    return { source, timeline: range.timelineStart === null ? null : range.timelineStart + (source - range.sourceStart) };
  }

  function scoring(input = {}) {
    const weights = {}, details = {};
    for (const [key, metrics] of Object.entries(AssistScoring.labels)) {
      weights[key] = number(input.weights?.[key] ?? AssistScoring.defaults[key], 0, 100, "重み");
      details[key] = Object.fromEntries(Object.keys(metrics).map(metric =>
        [metric, number(input.details?.[key]?.[metric] ?? (input.details && AssistScoring.extraMetrics.has(metric) ? 0 : 1), 0, 100, "詳細重み")]));
    }
    const c = input.candidates ?? {};
    const limit = number(c.limit ?? 30, 1, 200, "最大候補数");
    if (!Number.isInteger(limit)) throw new Error("最大候補数は整数で指定してください。");
    return { weights, details, candidates: {
      minimum: number(c.minimum ?? 25, 0, 100, "最低スコア"), limit,
      spacing: number(c.spacing ?? 1, 0, 3600, "最小候補間隔"),
      duration: number(c.duration ?? 0, 0, 3600, "最低継続時間"),
      merge: number(c.merge ?? 0, 0, 3600, "結合する最大間隔"),
    } };
  }

  function importOcrRegion(region) {
    if (region == null) return null;
    const { x, y, width, height } = region;
    number(x, 0, 1, "OCR領域X"); number(y, 0, 1, "OCR領域Y");
    number(width, 0.01, 1, "OCR領域幅"); number(height, 0.01, 1, "OCR領域高さ");
    if (x + width > 1 + 1e-9 || y + height > 1 + 1e-9) throw new Error("OCR領域が画面外です。");
    return { x, y, width, height };
  }

  function importResults(data, legacyRegion = null) {
    if (!Array.isArray(data) || data.length > 32) throw new Error("解析結果の形式が不正です。");
    let count = 0;
    return data.map(result => {
      const { range } = result;
      const value = (n, lo, hi) => number(n, lo, hi, "解析結果");
      value(range.sourceStart, 0, 86400);
      value(range.sourceEnd, range.sourceStart, 86400);
      if (range.sourceEnd <= range.sourceStart) throw new Error("解析範囲が空です。");
      if (range.timelineStart !== null) {
        value(range.timelineStart, 0, 86400);
        value(range.timelineEnd, range.timelineStart, 86400);
        if (Math.abs((range.timelineEnd - range.timelineStart) - (range.sourceEnd - range.sourceStart)) > 1e-6) {
          throw new Error("元素材とタイムラインの範囲長が一致しません。");
        }
      } else if (range.timelineEnd !== null) throw new Error("時刻の形式が不正です。");
      value(result.step, 0.1, 86400);
      if (typeof result.name !== "string" || result.name.length > 4096 || !Array.isArray(result.rows) ||
          !result.rows.length || (count += result.rows.length) > maxSamples) {
        throw new Error("解析結果の形式が不正です。");
      }
      let previous = -1;
      const rows = result.rows.map(row => {
        const source = value(row.time.source, range.sourceStart, range.sourceEnd);
        if (source <= previous || row.end <= source) throw new Error("解析時刻の順序が不正です。");
        previous = source;
        const metrics = { visual: null, audio: null, ocr: null };
        for (const category of ["visual", "audio", "ocr"]) {
          if (row[category] === null) continue;
          metrics[category] = {};
          for (const key of Object.keys(AssistScoring.labels[category])) {
            const n = row[category][key] === undefined && AssistScoring.extraMetrics.has(key) ? null : row[category][key];
            metrics[category][key] = n === null ? null : value(n, 0, 1);
          }
          if (category === "ocr") continue;
          for (const [key, length] of category === "visual" ? [["colors", 64], ["hue", 12]] : [["spectrum", 7]]) {
            const values = row[category][key];
            if (values === null && category === "audio") metrics[category][key] = null;
            else {
              if (!Array.isArray(values) || values.length !== length) throw new Error("分布データの形式が不正です。");
              metrics[category][key] = values.map(n => value(n, 0, 1));
            }
          }
          if (category === "visual" && row.visual.layout != null) {
            if (!Array.isArray(row.visual.layout) || row.visual.layout.length !== 16) throw new Error("明度配置が不正です。");
            metrics.visual.layout = row.visual.layout.map(n => value(n, 0, 1));
          }
          if (category === "audio") metrics.audio.silence = value(row.audio.silence, 0, 1);
        }
        if (row.ocrIncomplete !== undefined && typeof row.ocrIncomplete !== "boolean") throw new Error("OCR欠損フラグが不正です。");
        return { time: time(range, source), end: value(row.end, source, range.sourceEnd), ...metrics,
          ...(row.ocrIncomplete !== undefined ? { ocrIncomplete: row.ocrIncomplete } : {}) };
      });
      const source = result.identity;
      const identity = source ? {
        version: typeof source.version === "string" ? source.version.slice(0, 100) : null,
        size: source.size == null ? null : value(source.size, 0, Number.MAX_SAFE_INTEGER),
        lastModified: source.lastModified == null ? null : value(source.lastModified, 0, Number.MAX_SAFE_INTEGER),
        sha256: typeof source.sha256 === "string" && /^[a-f0-9]{64}$/.test(source.sha256) ? source.sha256 : null,
      } : null;
      const tracks = AssistOCR.importTracks(result.tracks ?? [], range);
      // Legacy aggregation stopped matching after reaching its cap; those rows cannot prove absence.
      if (tracks.length === 4000) {
        const capTime = tracks.at(-1).start;
        for (const row of rows) if (row.ocr != null && row.ocrIncomplete === undefined && row.end > capTime) row.ocrIncomplete = true;
      }
      const warnings = Array.isArray(result.warnings) ? result.warnings.filter(item => typeof item === "string").slice(0, 12) : [];
      if (result.ocrScoringVersion !== AssistOCR.scoringVersion && rows.some(row => row.ocr != null)) {
        if (result.ocrScoringVersion != null && result.ocrScoringVersion !== 1) throw new Error("未対応のOCRスコア形式です。");
        AssistOCR.scoreTracks(rows, tracks, range);
        warnings.unshift("旧OCRスコアを保存済み文字区間から再計算しました。修正済み文字列も使用します。");
      }
      return { name: result.name, range, identity, ocrScoringVersion: AssistOCR.scoringVersion, ocrRegion: rows.some(row => row.ocr != null) ?
        importOcrRegion(Object.hasOwn(result, "ocrRegion") ? result.ocrRegion : legacyRegion) : null, duration: value(result.duration ?? range.sourceEnd, range.sourceEnd, 1e7), step: result.step, rows, tracks,
        transcript: AssistTranscript.validate(result.transcript ?? [], range), warnings: warnings.slice(0, 12) };
    });
  }

  function manifest() {
    return { schema, timeUnit: "seconds", regionSpace: "normalized-source-top-left", rangeEnd: "exclusive", score: "available-feature weighted mean in [0,1], null for missing" };
  }

  return { schema, maxSamples, number, settings, range, time, manifest, scoring, importResults };
})();
