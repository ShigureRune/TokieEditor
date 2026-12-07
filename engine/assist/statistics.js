"use strict";

globalThis.AssistStatistics = (() => {
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

  function correlate(rows, left, right) {
    const pairs = rows.map(row => [left(row), right(row)]).filter(pair => pair.every(Number.isFinite));
    const n = pairs.length;
    if (n < 3) return { n, r: null };
    const x = mean(pairs.map(pair => pair[0])), y = mean(pairs.map(pair => pair[1]));
    let dx2 = 0, dy2 = 0, xy = 0;
    for (const [a, b] of pairs) {
      const dx = a - x, dy = b - y;
      dx2 += dx * dx;
      dy2 += dy * dy;
      xy += dx * dy;
    }
    const scale = Math.sqrt(dx2 * dy2);
    return { n, r: scale > 0 ? Math.min(1, Math.max(-1, xy / scale)) : null };
  }

  function summarize(result, hits) {
    const duration = result.range.sourceEnd - result.range.sourceStart;
    const times = [...hits].sort((a, b) => a.start - b.start);
    const gaps = times.slice(1).map((hit, i) => hit.start - times[i].start);
    const gapMean = mean(gaps);
    const bins = Array(12).fill(0);
    for (const hit of times) {
      const index = Math.min(bins.length - 1, Math.floor((hit.start - result.range.sourceStart) / duration * bins.length));
      bins[index]++;
    }
    return { source: result.name, duration, count: times.length, perMinute: times.length * 60 / duration,
      meanLength: mean(times.map(hit => hit.end - hit.start)), meanGap: gapMean,
      gapDeviation: gaps.length ? Math.sqrt(mean(gaps.map(gap => (gap - gapMean) ** 2))) : null, bins,
      visualAudio: correlate(result.rows, row => row.visual?.change, row => row.audio?.rms),
      visualText: correlate(result.rows, row => row.visual?.change, row => row.ocr?.novelty),
      audioText: correlate(result.rows, row => row.audio?.rms, row => row.ocr?.novelty) };
  }

  return { summarize };
})();
