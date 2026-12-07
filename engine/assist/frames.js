"use strict";

globalThis.AssistFrames = (() => {
  const maxPixels = 3840 * 2160;

  function draw(media, maxWidth = media.videoWidth) {
    if (!media.videoWidth) throw new Error("画面を持つ素材を選択してください。");
    const scale = Math.min(1, maxWidth / media.videoWidth);
    const width = Math.max(1, Math.round(media.videoWidth * scale));
    const height = Math.max(1, Math.round(media.videoHeight * scale));
    if (width * height > maxPixels) throw new Error("原寸画像は約830万画素以下に対応します。");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(media, 0, 0, width, height);
    return canvas;
  }

  function blob(canvas, type = "image/png") {
    return new Promise((resolve, reject) => canvas.toBlob(image => {
      if (image) resolve(image);
      else reject(new Error("画像を生成できません。"));
    }, type, 0.75));
  }

  async function capture(media, range, interval, limit, waitForMedia, signal, checkpoint) {
    if (!media.videoWidth) return [];
    const duration = range.sourceEnd - range.sourceStart;
    const step = Math.max(interval, duration / limit);
    const count = Math.min(limit, Math.ceil(duration / step));
    const frames = [];
    for (let i = 0; i < count; i++) {
      await checkpoint();
      const time = range.sourceStart + i * step;
      await AssistAnalyzer.seek(media, time, waitForMedia, signal);
      const thumbnail = await blob(draw(media, 160), "image/jpeg");
      signal.throwIfAborted();
      frames.push({ time, thumbnail });
    }
    return frames;
  }

  function compare(first, second, mode, amount, dx, dy) {
    const canvas = document.createElement("canvas");
    canvas.width = mode === "side" ? first.width * 2 : first.width;
    canvas.height = first.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: mode === "heat" });
    ctx.drawImage(first, 0, 0);
    if (mode === "side") {
      ctx.drawImage(second, first.width, 0, first.width, first.height);
    } else if (mode === "overlay") {
      ctx.globalAlpha = amount;
      ctx.drawImage(second, dx, dy, first.width, first.height);
    } else if (mode === "wipe") {
      ctx.beginPath();
      ctx.rect(0, 0, first.width * amount, first.height);
      ctx.clip();
      ctx.drawImage(second, dx, dy, first.width, first.height);
    } else {
      const left = ctx.getImageData(0, 0, first.width, first.height);
      ctx.clearRect(0, 0, first.width, first.height);
      ctx.drawImage(second, dx, dy, first.width, first.height);
      const right = ctx.getImageData(0, 0, first.width, first.height);
      for (let i = 0; i < left.data.length; i += 4) {
        const diff = Math.max(Math.abs(left.data[i] - right.data[i]),
          Math.abs(left.data[i + 1] - right.data[i + 1]), Math.abs(left.data[i + 2] - right.data[i + 2]));
        left.data[i] = right.data[i + 3] ? diff : 0;
        left.data[i + 1] = right.data[i + 3] ? Math.max(0, 2 * diff - 255) : 0;
        left.data[i + 2] = 0;
      }
      ctx.putImageData(left, 0, 0);
    }
    return canvas;
  }

  return { draw, blob, capture, compare };
})();
