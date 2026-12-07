"use strict";

globalThis.AssistHighlights = (() => {
  function plan(results, candidates, { before, after, order, merge }) {
    const spans = results.flatMap((result, index) => {
      if (!result.rows.some(row => row.visual)) return [];
      const items = candidates[index].map(hit => ({ result, index,
        start: Math.max(result.range.sourceStart, hit.start - before),
        end: Math.min(result.range.sourceEnd, hit.end + after), score: hit.score }));
      items.sort((a, b) => a.start - b.start || b.score - a.score);
      if (!merge) return items;
      const merged = [];
      for (const item of items) {
        const previous = merged.at(-1);
        if (previous && item.start <= previous.end) {
          previous.end = Math.max(previous.end, item.end);
          previous.score = Math.max(previous.score, item.score);
        } else merged.push(item);
      }
      return merged;
    });
    const chronological = (a, b) => a.index - b.index || a.start - b.start;
    return spans.sort(order === "score" ? (a, b) => b.score - a.score || chronological(a, b) : chronological);
  }

  return { plan };
})();
