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

  function aggregate(rows, observations, range) {
    const tracks = [], history = new Map();
    let active = [];
    const span = range.sourceEnd - range.sourceStart;
    const keyFor = text => text.normalize("NFKC").toLocaleLowerCase().replace(/\p{N}+/gu, "#").replace(/\s+/g, "");
    for (const [index, boxes] of observations.entries()) {
      if (!boxes) { active = []; continue; }
      const row = rows[index], next = [];
      for (const box of boxes) {
        const key = keyFor(box.text);
        if (tracks.length >= 4000) break;
        const match = active.find(track => !next.includes(track) && track.key === key &&
          Math.abs(track.x - box.x) <= 0.045 && Math.abs(track.y - box.y) <= 0.035);
        if (match) {
          match.end = row.end;
          match.samples++;
          next.push(match);
          continue;
        }
        const seen = history.get(key) ?? 0;
        history.set(key, seen + 1);
        const track = { ...box, key, start: row.time.source, end: row.end, samples: 1,
          occurrence: seen + 1, lastIndex: index, confidence: null };
        tracks.push(track);
        next.push(track);
      }
      row.ocr = { novelty: 0, rarity: 0, size: 0, center: 0, duration: 0, emphasis: 0, hud: 0 };
      active = next;
    }

    for (const track of tracks) {
      const length = track.end - track.start, centerX = track.x + track.width / 2, centerY = track.y + track.height / 2;
      const features = { novelty: track.occurrence === 1 ? 1 : 0, rarity: 1 / history.get(track.key),
        size: Math.min(1, track.height * 5), center: 1 - Math.hypot(centerX - 0.5, centerY - 0.5) / Math.SQRT1_2,
        duration: Math.min(1, length / 5), emphasis: /[!！?？]/u.test(track.text) ? 1 : 0,
        hud: 1 - Math.min(1, length / span) };
      for (let index = track.lastIndex; index < track.lastIndex + track.samples; index++) {
        const score = rows[index].ocr;
        for (const key of Object.keys(features)) score[key] = Math.max(score[key], features[key]);
      }
    }
    return tracks.map(({ key, lastIndex, ...track }) => track);
  }

  function importTracks(input, range) {
    if (!Array.isArray(input) || input.length > 4000) throw new Error("OCR表示区間の形式が不正です。");
    const field = (value, min, max) => AssistModel.number(value, min, max, "OCR表示区間");
    return input.map(track => {
      const { text, confidence } = track;
      if (typeof text !== "string" || text.length > 500) throw new Error("OCR文字列が不正です。");
      const x = field(track.x, 0, 1), y = field(track.y, 0, 1);
      const start = field(track.start, range.sourceStart, range.sourceEnd);
      return { text, x, y, width: field(track.width, 0, 1 - x + 1e-9),
        height: field(track.height, 0, 1 - y + 1e-9),
        start, end: field(track.end, start, range.sourceEnd),
        occurrence: field(track.occurrence, 1, 4000), samples: field(track.samples, 1, AssistModel.maxSamples),
        confidence: confidence === null ? null : field(confidence, 0, 1) };
    });
  }

  return { metrics, detector, observe, aggregate, importTracks };
})();
