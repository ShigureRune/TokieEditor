"use strict";

globalThis.AssistTranscript = (() => {
  const schema = "ai-workspace-assist-transcript/1";

  function validate(segments, range) {
    if (!Array.isArray(segments) || segments.length > 1000) throw new Error("発話区間は1,000件以下にしてください。");
    return segments.map(segment => {
      const start = AssistModel.number(segment.start, range.sourceStart, range.sourceEnd, "発話開始");
      const end = AssistModel.number(segment.end, start, range.sourceEnd, "発話終了");
      const { text, speaker, language } = segment;
      const confidence = segment.confidence == null ? null : AssistModel.number(segment.confidence, 0, 1, "認識信頼度");
      if (end <= start || typeof text !== "string" || !text.trim() || text.length > 5000) throw new Error("発話区間の時刻・文字列が不正です。");
      if (speaker != null && (typeof speaker !== "string" || speaker.length > 200) ||
          language != null && (typeof language !== "string" || language.length > 50)) throw new Error("話者または言語の値が不正です。");
      return { start, end, text, speaker: speaker ?? null, language: language ?? null, confidence };
    }).sort((a, b) => a.start - b.start || a.end - b.end);
  }

  function stamp(time, separator) {
    const ms = Math.round(time * 1000);
    const pad = (value, width = 2) => String(value).padStart(width, "0");
    return pad(Math.floor(ms / 3600000)) + ":" + pad(Math.floor(ms / 60000) % 60) + ":" +
      pad(Math.floor(ms / 1000) % 60) + separator + pad(ms % 1000, 3);
  }

  function format(segments, kind, offset = 0) {
    if (kind === "json") return JSON.stringify({ schema, timeBase: "source-seconds", segments }, null, 2);
    if (kind === "txt") return segments.map(row => row.text).join("\n");
    if (kind === "csv") {
      const cell = value => {
        const literal = String(value ?? "");
        return '"' + (/^[=+@\-\t\r]/u.test(literal) ? "'" : "") + literal.replaceAll('"', '""') + '"';
      };
      return "start_seconds,end_seconds,text,speaker,language,confidence\r\n" + segments.map(row =>
        [row.start, row.end, row.text, row.speaker, row.language, row.confidence].map(cell).join(",")).join("\r\n");
    }
    const vtt = kind === "vtt", separator = vtt ? "." : ",";
    const cues = segments.map((row, i) => {
      let text = row.text.trim().replace(/\r\n?/g, "\n").replace(/\n[ \t]*\n+/g, "\n");
      if (vtt) text = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      return (i + 1) + "\n" + stamp(row.start + offset, separator) + " --> " + stamp(row.end + offset, separator) + "\n" + text + "\n";
    });
    return (vtt ? "WEBVTT\n\n" : "") + cues.join("\n");
  }

  return { schema, validate, format };
})();
