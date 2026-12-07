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
    if (!["files", "clip"].includes(input.scope)) throw new Error("解析対象を確認してください。");
    return { scope: input.scope, start, end, interval, region: { x, y, width, height } };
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

  function manifest() {
    return { schema, timeUnit: "seconds", regionSpace: "normalized-source-top-left", rangeEnd: "exclusive" };
  }

  return { schema, maxSamples, number, settings, range, time, manifest };
})();
