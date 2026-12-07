"use strict";

globalThis.AssistSegments = (() => {
  async function wav(source, start, end, signal) {
    const Audio = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Audio || !source.file || source.file.size > 32 * 1024 * 1024) {
      throw new Error("WAV出力には32 MiB以下のローカル素材と音声デコード機能が必要です。");
    }
    const context = new Audio(1, 1, 22050);
    const bytes = await source.file.arrayBuffer();
    signal.throwIfAborted();
    const decoded = await context.decodeAudioData(bytes);
    signal.throwIfAborted();
    const from = Math.min(decoded.length, Math.floor(start * decoded.sampleRate));
    const to = Math.min(decoded.length, Math.ceil(end * decoded.sampleRate));
    if (to <= from) throw new Error("指定範囲に音声データがありません。");
    const count = Math.min(2, decoded.numberOfChannels), stride = count * 2;
    const pcm = new ArrayBuffer((to - from) * stride);
    const sample = new DataView(pcm);
    const channels = Array.from({ length: count }, (_, index) => decoded.getChannelData(index));
    for (let offset = from; offset < to; offset += 16384) {
      signal.throwIfAborted();
      for (let i = offset; i < Math.min(to, offset + 16384); i++) {
        for (let channel = 0; channel < count; channel++) {
          const value = Math.min(1, Math.max(-1, channels[channel][i]));
          sample.setInt16((i - from) * stride + channel * 2, value * (value < 0 ? 32768 : 32767), true);
        }
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    const header = new ArrayBuffer(44), data = new DataView(header);
    const code = (position, word) => [...word].forEach((character, index) => data.setUint8(position + index, character.charCodeAt(0)));
    code(0, "RIFF"); code(8, "WAVE"); code(12, "fmt "); code(36, "data");
    data.setUint32(4, pcm.byteLength + 36, true);
    data.setUint32(16, 16, true);
    data.setUint16(20, 1, true);
    data.setUint16(22, count, true);
    data.setUint32(24, decoded.sampleRate, true);
    data.setUint32(28, decoded.sampleRate * stride, true);
    data.setUint16(32, stride, true);
    data.setUint16(34, 16, true);
    data.setUint32(40, pcm.byteLength, true);
    signal.throwIfAborted();
    return new Blob([header, pcm], { type: "audio/wav" });
  }

  async function video(media, start, end, signal, wait) {
    if (!media.captureStream || typeof MediaRecorder !== "function" || !MediaRecorder.isTypeSupported("video/webm")) {
      throw new Error("このブラウザはWebM区間録画に対応していません。");
    }
    await AssistAnalyzer.seek(media, start, wait, signal);
    if (!media.videoWidth) throw new Error("映像トラックがありません。");
    const stream = media.captureStream();
    try {
      const recorder = new MediaRecorder(stream, { mimeType: "video/webm", videoBitsPerSecond: 4000000 });
      return await new Promise((resolve, reject) => {
        const chunks = [];
        const finish = () => {
          if (recorder.state !== "inactive") recorder.stop();
          media.pause();
        };
        const complete = (error) => {
          clearInterval(timer);
          clearTimeout(timeout);
          signal.removeEventListener("abort", finish);
          finish();
          if (error) reject(error);
          else if (signal.aborted) reject(new Error("停止しました。"));
          else if (!chunks.length) reject(new Error("映像データがありません。"));
          else resolve(new Blob(chunks, { type: "video/webm" }));
        };
        const timer = setInterval(() => {
          if (media.currentTime >= end - 0.02 || media.ended) finish();
        }, 20);
        const timeout = setTimeout(() => complete(new Error("区間録画がタイムアウトしました。")), (end - start + 15) * 1000);
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = () => complete(new Error("WebM録画に失敗しました。"));
        recorder.onstop = () => complete();
        signal.addEventListener("abort", finish, { once: true });
        try {
          recorder.start(250);
          media.play().catch(complete);
        } catch (error) { complete(error); }
      });
    } finally {
      stream.getTracks().forEach(track => track.stop());
    }
  }

  return { wav, video };
})();
