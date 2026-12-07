"use strict";

globalThis.AssistOCR = (() => {
  const metrics = { novelty: "新規性", rarity: "希少性", size: "相対文字高", center: "中央への近さ",
    duration: "表示時間", emphasis: "強調記号", hud: "非常駐度" };

  function detector() {
    if (typeof globalThis.TextDetector !== "function") {
      throw new Error("このブラウザにはローカル画面内文字認識（TextDetector）がありません。");
    }
    return new globalThis.TextDetector();
  }

  async function observe(provider, media, region) {
    const canvas = document.createElement("canvas");
    const rect = AssistAnalyzer.crop(media, region);
    const scale = Math.min(1, 960 / Math.max(rect[2], rect[3]));
    canvas.width = Math.max(1, Math.round(rect[2] * scale));
    canvas.height = Math.max(1, Math.round(rect[3] * scale));
    canvas.getContext("2d").drawImage(media, ...rect, 0, 0, canvas.width, canvas.height);
    const detections = await provider.detect(canvas);
    return detections.slice(0, 40).flatMap(item => {
      const text = String(item.rawValue || "").trim().slice(0, 500);
      const box = item.boundingBox;
      if (!box || !text) return [];
      const clamp = n => Math.min(1, Math.max(0, n));
      const x = clamp(box.x / canvas.width), y = clamp(box.y / canvas.height);
      const right = clamp((box.x + box.width) / canvas.width);
      const bottom = clamp((box.y + box.height) / canvas.height);
      if (!(right > x && bottom > y)) return [];
      return [{ text, x: region.x + x * region.width, y: region.y + y * region.height,
        width: (right - x) * region.width, height: (bottom - y) * region.height }];
    });
  }

  const scoringVersion = 2;
  const keyFor = text => text.normalize("NFKC").toLocaleLowerCase().replace(/\p{N}+/gu, "#").replace(/\s+/g, "");
  const emptyMetrics = () => Object.fromEntries(Object.keys(metrics).map(key => [key, 0]));

  // Missing OCR samples are unknown, not evidence that a persistent label disappeared.
  function scoreTracks(rows, tracks, range) {
    const known = rows.map(row => row.ocr != null);
    const observed = rows.reduce((sum, row, i) => sum + (known[i] ? row.end - row.time.source : 0), 0);
    rows.forEach((row, i) => { if (known[i]) row.ocr = emptyMetrics(); });
    if (!(observed > 0) || !(range.sourceEnd > range.sourceStart)) return;

    // Group equal normalized text at similar positions; union interrupted intervals.
    const groupsByKey = new Map(), groups = [], trackGroups = new Map(), counts = new Map();
    for (const track of tracks) {
      const key = keyFor(track.text);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      let candidates = groupsByKey.get(key);
      if (!candidates) groupsByKey.set(key, candidates = []);
      let group = candidates.find(g => Math.abs(g.x - track.x) <= 0.045 && Math.abs(g.y - track.y) <= 0.035);
      if (!group) {
        group = { x: track.x, y: track.y, intervals: [], factor: 0 };
        candidates.push(group); groups.push(group);
      }
      group.intervals.push([track.start, track.end]);
      trackGroups.set(track, group);
    }
    function firstRow(start) {
      let lo = 0, hi = rows.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (rows[mid].time.source < start) lo = mid + 1; else hi = mid;
      }
      return lo > 0 && rows[lo - 1].end > start ? lo - 1 : lo;
    }
    function visit(start, end, callback) {
      for (let i = firstRow(start); i < rows.length && rows[i].time.source < end; i++) {
        if (!known[i]) continue;
        const overlap = Math.min(end, rows[i].end) - Math.max(start, rows[i].time.source);
        if (overlap > 0) callback(i, overlap);
      }
    }
    for (const group of groups) {
      const merged = [];
      for (const interval of group.intervals.sort((a, b) => a[0] - b[0])) {
        const previous = merged.at(-1);
        if (previous && interval[0] <= previous[1]) previous[1] = Math.max(previous[1], interval[1]);
        else merged.push(interval.slice());
      }
      let covered = 0;
      for (const [start, end] of merged) visit(start, end, (_, overlap) => { covered += overlap; });
      // The 30-second scale is a heuristic for long-running text, not confidence.
      group.factor = Math.max(0, 1 - Math.min(1, covered / observed)) * Math.min(1, 30 / Math.max(covered, 1e-9));
    }
    for (const track of tracks) {
      const key = keyFor(track.text), factor = trackGroups.get(track).factor;
      const length = track.end - track.start, centerX = track.x + track.width / 2, centerY = track.y + track.height / 2;
      const features = { rarity: 1 / counts.get(key), size: Math.min(1, track.height * 5),
        center: Math.max(0, Math.min(1, 1 - Math.hypot(centerX - 0.5, centerY - 0.5) / Math.SQRT1_2)),
        duration: Math.min(1, length / 5), emphasis: /[!！?？]/u.test(track.text) ? 1 : 0 };
      let first = true;
      visit(track.start, track.end, index => {
        const score = rows[index].ocr;
        score.hud = Math.max(score.hud, factor);
        if (first && track.occurrence === 1) score.novelty = Math.max(score.novelty, factor);
        first = false;
        for (const [key, value] of Object.entries(features)) score[key] = Math.max(score[key], value * factor);
      });
    }
  }

  function aggregate(rows, observations, range) {
    const tracks = [], history = new Map();
    let active = [];
    for (const [index, boxes] of observations.entries()) {
      if (!boxes) { active = []; continue; }
      const row = rows[index], next = [];
      row.ocrIncomplete = false;
      for (const box of boxes) {
        const key = keyFor(box.text);
        const match = active.find(track => !next.includes(track) && track.key === key &&
          Math.abs(track.x - box.x) <= 0.045 && Math.abs(track.y - box.y) <= 0.035);
        if (match) {
          const previous = match.textRuns.at(-1);
          if (previous.text === box.text) previous.end = row.end;
          else match.textRuns.push({ text: box.text, start: row.time.source, end: row.end });
          match.end = row.end;
          match.samples++;
          next.push(match);
          continue;
        }
        if (tracks.length >= 4000) {
          row.ocrIncomplete = true;
          continue;
        }
        const seen = history.get(key) ?? 0;
        history.set(key, seen + 1);
        const track = { ...box, key, start: row.time.source, end: row.end, samples: 1,
          occurrence: seen + 1, lastIndex: index, confidence: null,
          textRuns: [{ text: box.text, start: row.time.source, end: row.end }] };
        tracks.push(track);
        next.push(track);
      }
      row.ocr = emptyMetrics();
      active = next;
    }

    scoreTracks(rows, tracks, range);
    return tracks.map(({ key, lastIndex, ...track }) => track);
  }

  const normalizeSearch = text => text.normalize("NFKC").toLocaleLowerCase();
  const textSpans = track => track.textRuns ?? [track];
  const legacyNumeric = track => !track.textRuns && track.samples > 1 && /\p{N}/u.test(normalizeSearch(track.text));
  function editText(track, span, text) {
    if (typeof text !== "string" || text.length > 500) throw new Error("OCR文字列が不正です。");
    span.text = text;
    if (span === track || span === track.textRuns?.[0]) track.text = text;
  }

  function importTracks(input, range) {
    if (!Array.isArray(input) || input.length > 4000) throw new Error("OCR表示区間の形式が不正です。");
    const field = (value, min, max) => AssistModel.number(value, min, max, "OCR表示区間");
    let totalRuns = 0;
    return input.map(track => {
      const { text, confidence } = track;
      if (typeof text !== "string" || text.length > 500) throw new Error("OCR文字列が不正です。");
      const x = field(track.x, 0, 1), y = field(track.y, 0, 1);
      const start = field(track.start, range.sourceStart, range.sourceEnd);
      const end = field(track.end, start, range.sourceEnd);
      const samples = field(track.samples, 1, AssistModel.maxSamples);
      let textRuns;
      if (Object.hasOwn(track, "textRuns")) {
        if (!Array.isArray(track.textRuns) || !track.textRuns.length || track.textRuns.length > samples ||
            (totalRuns += track.textRuns.length) > AssistModel.maxSamples * 40) throw new Error("OCR文字履歴の件数が不正です。");
        let previousEnd = start;
        textRuns = track.textRuns.map(run => {
          if (typeof run.text !== "string" || run.text.length > 500) throw new Error("OCR文字履歴が不正です。");
          const from = field(run.start, start, end), to = field(run.end, from, end);
          if (to <= from || Math.abs(from - previousEnd) > 1e-8) throw new Error("OCR文字履歴の時刻が不正です。");
          previousEnd = to;
          return { text: run.text, start: from, end: to };
        });
        if (Math.abs(previousEnd - end) > 1e-8 || textRuns[0].text !== text) throw new Error("OCR文字履歴と表示区間が一致しません。");
      }
      return { text, x, y, width: field(track.width, 0, 1 - x + 1e-9),
        height: field(track.height, 0, 1 - y + 1e-9),
        start, end, occurrence: field(track.occurrence, 1, 4000), samples,
        ...(textRuns ? { textRuns } : {}),
        confidence: confidence === null ? null : field(confidence, 0, 1) };
    });
  }

  return { metrics, scoringVersion, detector, observe, aggregate, importTracks, scoreTracks, normalizeSearch, textSpans, legacyNumeric, editText };
})();
