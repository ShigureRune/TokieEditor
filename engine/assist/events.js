"use strict";

globalThis.AssistEvents = (() => {
  const fields = {
    "visual.change": "映像の画素差", "visual.colorRarity": "色の希少性", "visual.brightness": "明度",
    "audio.rms": "音量RMS", "audio.rarity": "音の希少性", "audio.silence": "無音",
    "ocr.text": "画面内文字", "transcript.text": "発話内容",
  };
  const regions = {
    entire: [0, 0, 1, 1], coordinates: [0, 0, 0.32, 0.32], boss: [0.25, 0, 0.5, 0.2],
    toast: [0.63, 0, 0.37, 0.32], chat: [0, 0.38, 0.52, 0.62],
    inventory: [0.2, 0.73, 0.6, 0.27], center: [0.18, 0.18, 0.64, 0.64],
  };
  const labels = {
    entire: "全面", coordinates: "左上・座標", boss: "上中央・ボスバー", toast: "右上・通知",
    chat: "左下・チャット", inventory: "下中央・HPと持ち物", center: "中央・メイン映像",
  };

  function validate(input) {
    const { mode, window, conditions } = input;
    if (!["all", "any", "sequence"].includes(mode) || !Array.isArray(conditions) || !conditions.length || conditions.length > 8) {
      throw new Error("検索条件は1〜8件で組み立ててください。");
    }
    return {
      mode, window: AssistModel.number(window, 0, 3600, "条件間の秒数"),
      conditions: conditions.map(condition => {
        if (!Object.hasOwn(fields, condition.field) || typeof condition.not !== "boolean") throw new Error("検索条件が不正です。");
        if (!condition.field.endsWith(".text")) {
          return { field: condition.field, not: condition.not,
            threshold: AssistModel.number(condition.threshold, 0, 100, "条件のしきい値") };
        }
        const { query, region } = condition;
        if (typeof query !== "string" || !query.trim() || query.length > 200 || !Object.hasOwn(regions, region)) {
          throw new Error("文字条件の検索語または領域が不正です。");
        }
        return { field: condition.field, not: condition.not, region, query: query.trim() };
      }),
    };
  }

  // Coverage is independent of whether OCR detected any text.
  function ocrCoverage(result, region) {
    const area = result.ocrRegion;
    if (!area || !result.rows.some(row => row.ocr != null)) return "none";
    const [x, y, width, height] = regions[region];
    const epsilon = 1e-9;
    if (area.x + area.width <= x + epsilon || x + width <= area.x + epsilon ||
        area.y + area.height <= y + epsilon || y + height <= area.y + epsilon) return "none";
    return area.x <= x + epsilon && area.y <= y + epsilon &&
      area.x + area.width >= x + width - epsilon &&
      area.y + area.height >= y + height - epsilon ? "full" : "partial";
  }

  function coverageWarnings(result, rule) {
    return [...new Set(rule.conditions.filter(condition => condition.field === "ocr.text")
      .map(condition => {
        const coverage = ocrCoverage(result, condition.region);
        if (coverage === "none") return labels[condition.region] + "：OCR未解析または認識データなし";
        if (coverage === "partial") return labels[condition.region] + "：一部のみOCR解析済み（NOT判定不可）";
        return null;
      }).filter(Boolean))];
  }

  function conditionMatches(result, condition) {
    const [category, metric] = condition.field.split(".");
    if (metric !== "text") {
      return result.rows.map(row => {
        const value = row[category]?.[metric];
        return Number.isFinite(value) && ((value * 100 >= condition.threshold) !== condition.not);
      });
    }
    const coverage = category === "ocr" ? ocrCoverage(result, condition.region) : null;
    if (category === "ocr" && (coverage === "none" || (condition.not && coverage !== "full"))) {
      return result.rows.map(() => false);
    }
    const tracks = category === "ocr" ? result.tracks : result.transcript;
    const query = condition.query.normalize("NFKC").toLocaleLowerCase();
    const [x, y, width, height] = regions[condition.region];
    const textMatches = tracks.filter(track => {
      if (!track.text.normalize("NFKC").toLocaleLowerCase().includes(query)) return false;
      if (category !== "ocr") return true;
      const cx = track.x + track.width / 2, cy = track.y + track.height / 2;
      const area = result.ocrRegion;
      return cx >= x && cy >= y && cx <= x + width && cy <= y + height &&
        cx >= area.x && cy >= area.y && cx <= area.x + area.width && cy <= area.y + area.height;
    });
    const timeOrder = [...textMatches].sort((a, b) => a.start - b.start);
    let index = 0, activeEnd = -Infinity;
    return result.rows.map(row => {
      const known = category === "ocr" ? row.ocr != null : tracks.length > 0;
      while (index < timeOrder.length && timeOrder[index].start < row.end) {
        activeEnd = Math.max(activeEnd, timeOrder[index].end);
        index++;
      }
      return known && ((row.time.source < activeEnd) !== condition.not);
    });
  }

  function evaluate(result, rule, options) {
    const matches = rule.conditions.map(condition => conditionMatches(result, condition));
    if (rule.mode !== "sequence") {
      const scores = result.rows.map((_, i) => {
        const pass = rule.mode === "all" ? matches.every(values => values[i]) : matches.some(values => values[i]);
        return pass ? 1 : null;
      });
      return AssistScoring.extract(result.rows, scores, { ...options, minimum: 100 });
    }

    const latest = matches.map(() => -Infinity);
    const hits = [];
    for (const [i, row] of result.rows.entries()) {
      const time = row.time.source;
      for (let condition = matches.length - 1; condition >= 0; condition--) {
        if (!matches[condition][i]) continue;
        const start = condition ? latest[condition - 1] : time;
        if (time - start > rule.window) continue;
        latest[condition] = start;
        if (condition === matches.length - 1 && row.end - start >= options.duration) {
          const prior = hits.at(-1);
          if (prior && start - prior.end <= options.merge) prior.end = row.end;
          else if (!prior || time - prior.time.source >= options.spacing) hits.push({ start, end: row.end, time: row.time, score: 1 });
        }
      }
      if (hits.length >= options.limit) break;
    }
    return hits;
  }

  return { fields, regions, labels, validate, evaluate, coverageWarnings };
})();
