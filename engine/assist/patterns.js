"use strict";

globalThis.AssistPatterns = (() => {
  const metricNames = { colors: "色彩分布", layout: "明度配置", spectrum: "周波数比" };
  const lengths = { colors: 64, layout: 16, spectrum: 7 };
  const maxReferences = 16;

  function sample(row) {
    return { colors: row.visual?.colors ?? null, layout: row.visual?.layout ?? null, spectrum: row.audio?.spectrum ?? null };
  }

  function reference(result, sourceTime) {
    AssistModel.number(sourceTime, result.range.sourceStart, result.range.sourceEnd, "参照時刻");
    const best = result.rows.reduce((nearest, row) =>
      Math.abs(row.time.source - sourceTime) < Math.abs(nearest.time.source - sourceTime) ? row : nearest);
    return { name: result.name, time: best.time.source, values: sample(best) };
  }

  function load(input) {
    if (!Array.isArray(input) || input.length > maxReferences) throw new Error("参照データは16件以下にしてください。");
    return input.map(entry => {
      if (typeof entry.name !== "string" || entry.name.length > 4096) throw new Error("参照データの名前が不正です。");
      return { name: entry.name, time: AssistModel.number(entry.time, 0, 86400, "参照時刻"),
        values: Object.fromEntries(Object.entries(lengths).map(([key, size]) => {
          const vector = entry.values[key];
          if (vector === null) return [key, null];
          if (!Array.isArray(vector) || vector.length !== size) throw new Error("参照特徴量の形式が不正です。");
          return [key, vector.map(value => AssistModel.number(value, 0, 1, "参照特徴量"))];
        })) };
    });
  }

  function similarity(reference, row, weights) {
    const input = sample(row);
    let total = 0, sum = 0;
    for (const key of Object.keys(metricNames)) {
      const a = reference.values[key], b = input[key];
      if (!weights[key] || !a || !b) continue;
      const divisor = key === "layout" ? a.length : 2;
      const difference = a.reduce((value, x, index) => value + Math.abs(x - b[index]), 0) / divisor;
      sum += Math.max(0, 1 - difference) * weights[key];
      total += weights[key];
    }
    return total ? sum / total : null;
  }

  return { metricNames, maxReferences, reference, load, similarity };
})();
