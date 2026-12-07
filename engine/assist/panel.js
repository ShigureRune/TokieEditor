"use strict";

globalThis.mountAssist = function mountAssist({ selectedSource, timelineSources, waitForMedia, jump, zipBytes, parseSrt, openSubtitles, highlightProject }) {
  const el = id => document.getElementById("assist" + id);
  const model = globalThis.AssistModel;
  const dialog = el("Dialog");
  el("OcrSupport").textContent = typeof globalThis.TextDetector === "function" ? "" :
    "このブラウザではローカル画面内文字認識を利用できません。";
  const form = el("Form");
  const regionKeys = ["X", "Y", "Width", "Height"];
  const scoring = globalThis.AssistScoring;
  const optionKeys = ["Minimum", "Limit", "Spacing", "Duration", "Merge"];
  let job = null, paused = false, resume, results = [], lastConfig = null;
  const fields = {}, detailFields = {};
  let runtime = new Map(), frameURLs = [], picks = [], comparison = null, frameJob = null;
  const frames = globalThis.AssistFrames;
  let currentCandidate = null, preview = null, previewController = null;

  function clearPreview(reset = true) {
    previewController?.abort();
    if (preview) {
      preview.media.pause();
      preview.media.removeAttribute("src");
      preview.media.load();
      if (preview.url) URL.revokeObjectURL(preview.url);
      clearInterval(preview.timer);
      preview = null;
    }
    el("Preview").replaceChildren();
    if (!reset) return;
    currentCandidate = null;
    el("PreviewInfo").textContent = "";
    for (const key of ["Play", "Jump", "CandidateFrame", "CandidatePNG", "Wav", "Webm"]) el(key).disabled = true;
  }

  function selectCandidate(result, candidate) {
    clearPreview();
    const source = runtime.get(result)?.source;
    currentCandidate = { result, candidate, source };
    const video = result.rows.some(row => row.visual);
    const audio = result.rows.some(row => row.audio);
    el("PreviewInfo").textContent = result.name + "　元素材 " + candidate.start.toFixed(2) + "–" + candidate.end.toFixed(2) + "秒";
    el("Play").disabled = !source;
    el("Jump").disabled = !source?.clip;
    el("CandidateFrame").disabled = el("CandidatePNG").disabled = !source || !video;
    el("Wav").disabled = !source || !audio;
    el("Webm").disabled = !source || !video;
    el("PreviewTools").open = true;
    el("PreviewTools").scrollIntoView({ block: "nearest" });
  }

  function selectedRange(maxLength = Infinity) {
    if (!currentCandidate?.source) throw new Error("候補の素材を再解析してください。");
    const { source, result, candidate } = currentCandidate;
    const before = model.number(el("Before").valueAsNumber, 0, 60, "候補前の秒数");
    const after = model.number(el("After").valueAsNumber, 0, 60, "候補後の秒数");
    const start = Math.max(result.range.sourceStart, candidate.start - before);
    const end = Math.min(result.range.sourceEnd, candidate.end + after);
    if (end - start > maxLength) throw new Error("出力する区間を" + maxLength + "秒以下にしてください。");
    return { source, start, end };
  }

  el("Jump").onclick = () => {
    try {
      jump(currentCandidate.source, currentCandidate.candidate.time.timeline);
      dialog.close();
    } catch (error) { status(error.message); }
  };

  el("Play").onclick = async () => {
    clearPreview(false);
    const controller = new AbortController();
    previewController = controller;
    const signal = controller.signal;
    try {
      const { source, start, end } = selectedRange();
      const media = document.createElement("video");
      const url = source.file ? URL.createObjectURL(source.file) : null;
      media.controls = true;
      media.style.cssText = "width:100%;max-height:45dvh";
      preview = { media, url, timer: 0 };
      el("Preview").append(media);
      await waitForMedia(media, "loadedmetadata", signal, () => { media.src = url ?? source.url; media.load(); }, () => media.readyState >= 1);
      await AssistAnalyzer.seek(media, start, waitForMedia, signal);
      preview.timer = setInterval(() => {
        if (media.currentTime < start || media.currentTime >= end || media.ended) {
          if (el("Loop").checked && (!media.paused || media.ended)) {
            media.currentTime = start;
            if (media.paused) media.play().catch(error => status(error.message));
          } else if (!media.paused) media.pause();
        }
      }, 30);
      await media.play();
    } catch (error) {
      if (!signal.aborted) {
        clearPreview(false);
        status(error.message);
      }
    }
  };

  el("CandidateFrame").onclick = () => withFrameJob(async signal => {
    const { source, candidate } = currentCandidate;
    const canvas = await frameAt(source, candidate.time.source, signal);
    comparison = null;
    showFrame(canvas);
  });
  el("CandidatePNG").onclick = () => withFrameJob(async signal => {
    const { source, candidate } = currentCandidate;
    const image = await frames.blob(await frameAt(source, candidate.time.source, signal));
    signal.throwIfAborted();
    download(image, "candidate.png");
  });
  el("Wav").onclick = () => withFrameJob(async signal => {
    const { source, start, end } = selectedRange(120);
    download(await AssistSegments.wav(source, start, end, signal), "candidate.wav");
  });
  el("Webm").onclick = () => withFrameJob(async signal => {
    const { source, start, end } = selectedRange(120);
    clearPreview(false);
    const blob = await withMedia(source, signal, media => AssistSegments.video(media, start, end, signal, waitForMedia));
    signal.throwIfAborted();
    download(blob, "candidate.webm");
  });
  el("CancelMedia").onclick = () => frameJob?.abort();


  function clearFrameView() {
    frameJob?.abort();
    comparison = null;
    el("ComparisonView").replaceChildren();
  }

  function showFrame(canvas) {
    canvas.style.cssText = "display:block;max-width:100%;height:auto";
    el("ComparisonView").replaceChildren(canvas);
    el("FrameTools").open = true;
    el("FrameTools").scrollIntoView({ block: "nearest" });
  }

  function compareFrames() {
    if (!comparison) return;
    const dx = Math.max(-640, Math.min(640, el("FrameDX").valueAsNumber || 0));
    const dy = Math.max(-640, Math.min(640, el("FrameDY").valueAsNumber || 0));
    showFrame(frames.compare(...comparison, el("FrameMode").value, el("FrameAmount").valueAsNumber, dx, dy));
  }

  for (const key of ["FrameMode", "FrameAmount", "FrameDX", "FrameDY"]) el(key).oninput = compareFrames;
  el("FrameClear").onclick = () => {
    picks = [];
    clearFrameView();
    for (const input of el("Results").querySelectorAll(".assist-frame-pick")) input.checked = false;
  };

  async function withFrameJob(action) {
    if (job || frameJob) return;
    const controller = new AbortController();
    frameJob = controller;
    el("CancelMedia").disabled = false;
    try { await action(controller.signal); }
    catch (error) { if (!controller.signal.aborted) status(error.message); }
    finally { frameJob = null; el("CancelMedia").disabled = true; }
  }

  function frameAt(source, time, signal, maxWidth) {
    return withMedia(source, signal, async media => {
      await AssistAnalyzer.seek(media, time, waitForMedia, signal);
      return frames.draw(media, maxWidth);
    });
  }

  el("FrameCompare").onclick = () => withFrameJob(async signal => {
    if (picks.length !== 2) throw new Error("サムネイルを2枚選択してください。");
    const pair = await Promise.all(picks.map(({ source, time }) => frameAt(source, time, signal, 640)));
    signal.throwIfAborted();
    comparison = pair;
    compareFrames();
  });

  function button(text, action) {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = text;
    control.onclick = action;
    return control;
  }

  const patterns = globalThis.AssistPatterns;
  let referenceSamples = [], patternMatches = [];

  function refreshReferences() {
    const list = el("References");
    list.replaceChildren();
    invalidateSearch("patterns");
    for (const entry of referenceSamples) {
      const row = document.createElement("div");
      row.append(entry.name + " " + entry.time.toFixed(2) + "秒 ", button("参照を解除", () => {
        referenceSamples = referenceSamples.filter(reference => reference !== entry);
        refreshReferences();
      }));
      list.append(row);
    }
  }

  function addReference(result, time) {
    if (referenceSamples.length >= patterns.maxReferences) {
      status("参照は16件まで登録できます。");
      return;
    }
    referenceSamples.push(patterns.reference(result, time));
    refreshReferences();
    el("PatternTools").open = true;
    el("PatternTools").scrollIntoView({ block: "nearest" });
  }

  el("PatternRun").onclick = () => {
    invalidateSearch("patterns");
    try {
      if (!referenceSamples.length || !results.length) throw new Error("解析済み素材と参照サンプルを用意してください。");
      const keys = ["Colors", "Layout", "Spectrum"];
      const weights = Object.fromEntries(keys.map(key => [key.toLowerCase(),
        model.number(el("Pattern" + key).valueAsNumber, 0, 100, "比較の重み")]));
      const minimum = model.number(el("PatternMinimum").valueAsNumber, 0, 100, "最低一致率");
      const options = { ...scoreSettings().candidates, minimum };
      el("Patterns").replaceChildren();
      resetHighlights();
      patternMatches = results.map(result => {
        const matches = referenceSamples.map(reference => {
          const scores = result.rows.map(row => patterns.similarity(reference, row, weights));
          return scoring.extract(result.rows, scores, options).map(hit => ({ ...hit, reference: reference.name, referenceTime: reference.time }));
        }).flat().sort((a, b) => b.score - a.score || a.start - b.start);
        const unique = [];
        for (const hit of matches) {
          if (unique.some(item => hit.start < item.end && item.start < hit.end)) continue;
          unique.push(hit);
          if (unique.length >= options.limit) break;
        }
        const group = document.createElement("details"), title = document.createElement("summary"), list = document.createElement("ol");
        title.textContent = result.name + " " + unique.length + "件";
        for (const hit of unique) {
          const row = document.createElement("li");
          row.append(hit.time.source.toFixed(2) + "秒 " + (hit.score * 100).toFixed(1) + "% " + hit.reference);
          if (runtime.has(result)) row.append(button("確認", () => selectCandidate(result, hit)));
          list.append(row);
        }
        group.append(title, list);
        el("Patterns").append(group);
        return unique;
      });
      renderStatistics();
    } catch (error) { status(error.message); }
  };

  const events = globalThis.AssistEvents;
  let eventResults = [];
  const conditionControls = [];

  function setRegionOptions(select) {
    for (const [key, label] of Object.entries(events.labels)) select.append(new Option(label, key));
  }
  setRegionOptions(el("RegionPreset"));
  el("RegionPreset").onchange = () => {
    const values = events.regions[el("RegionPreset").value];
    regionKeys.forEach((key, i) => { el(key).value = values[i]; });
  };

  function addCondition(condition = { field: "visual.change", threshold: 40, not: false }) {
    if (conditionControls.length >= 8) { status("検索条件は8件まで追加できます。"); return; }
    const group = document.createElement("fieldset"), field = document.createElement("select");
    const threshold = document.createElement("input"), query = document.createElement("input");
    const region = document.createElement("select"), invert = document.createElement("input");
    const not = document.createElement("label");
    for (const [key, label] of Object.entries(events.fields)) field.append(new Option(label, key));
    setRegionOptions(region);
    field.value = condition.field;
    field.setAttribute("aria-label", "条件の特徴量");
    threshold.type = "number";
    threshold.min = 0;
    threshold.max = 100;
    threshold.value = condition.threshold ?? 40;
    threshold.setAttribute("aria-label", "以上のしきい値 (%)");
    query.value = condition.query ?? "";
    query.placeholder = "含まれる文字列";
    query.setAttribute("aria-label", "条件の検索語");
    region.value = condition.region ?? "entire";
    region.setAttribute("aria-label", "文字領域");
    invert.type = "checkbox";
    invert.checked = condition.not;
    not.append(invert, "NOT");
    const controls = { field, threshold, query, region, invert };
    group.append(field, threshold, query, region, not, button("条件を削除", () => {
      const index = conditionControls.indexOf(controls);
      conditionControls.splice(index, 1);
      group.remove();
      invalidateSearch("events", "検索条件が変更されました。再検索してください。");
    }));
    conditionControls.push(controls);
    el("Conditions").append(group);
    field.onchange = () => {
      const text = field.value.endsWith(".text");
      threshold.hidden = text;
      query.hidden = !text;
      region.hidden = field.value !== "ocr.text";
    };
    field.onchange();
    const changed = () => invalidateSearch("events", "検索条件が変更されました。再検索してください。");
    group.addEventListener("input", changed);
    group.addEventListener("change", changed);
  }

  function readRule() {
    return events.validate({ mode: el("EventMode").value, window: el("EventWindow").valueAsNumber,
      conditions: conditionControls.map(control => ({ field: control.field.value, threshold: control.threshold.valueAsNumber,
        query: control.query.value, region: control.region.value, not: control.invert.checked })) });
  }

  // Export the current valid draft, never the previous executed rule.
  function currentRule() {
    try { return readRule(); } catch { return null; }
  }

  function applyRule(rule) {
    invalidateSearch("events");
    conditionControls.length = 0;
    el("Conditions").replaceChildren();
    el("EventMode").value = rule?.mode ?? "all";
    el("EventWindow").value = rule?.window ?? 3;
    if (rule) rule.conditions.forEach(addCondition);
    else addCondition();
  }

  addCondition();
  el("ConditionAdd").onclick = () => {
    const count = conditionControls.length;
    addCondition();
    if (conditionControls.length !== count) invalidateSearch("events", "検索条件が変更されました。再検索してください。");
  };
  for (const key of ["EventMode", "EventWindow"]) {
    const changed = () => invalidateSearch("events", "検索条件が変更されました。再検索してください。");
    el(key).addEventListener("input", changed);
    el(key).addEventListener("change", changed);
  }
  el("EventRun").onclick = () => {
    invalidateSearch("events");
    try {
      if (!results.length) throw new Error("条件検索には解析結果が必要です。");
      const rule = readRule(), options = scoreSettings().candidates;
      const groups = results.map(result => events.evaluate(result, rule, options));
      eventResults = groups;
      resetHighlights();
      el("Events").replaceChildren();
      for (const [index, result] of results.entries()) {
        const hits = groups[index], group = document.createElement("details"), summary = document.createElement("summary");
        summary.textContent = result.name + " " + hits.length + "件";
        const coverageWarnings = events.coverageWarnings(result, rule);
        if (coverageWarnings.length) {
          const warning = document.createElement("p");
          warning.textContent = coverageWarnings.join(" / ") + "。未解析部分は不明として扱います。必要なら領域を広げて再解析してください。";
          group.append(summary, warning);
        }
        const list = document.createElement("ol");
        for (const hit of hits) {
          const row = document.createElement("li");
          row.append(hit.start.toFixed(2) + "–" + hit.end.toFixed(2) + "秒");
          if (runtime.has(result)) row.append(button("確認", () => selectCandidate(result, hit)));
          list.append(row);
        }
        if (!coverageWarnings.length) group.append(summary);
        group.append(list);
        el("Events").append(group);
      }
      renderStatistics();
    } catch (error) { status(error.message); }
  };

  let highlightPlan = null;
  function resetHighlights() {
    highlightPlan = null;
    el("Highlights").replaceChildren();
    el("HighlightSave").disabled = true;
  }

  // Search results are snapshots of text, rules and candidate settings.
  // Invalidate every dependent view before allowing any further export.
  function invalidateSearch(kind, message = "") {
    const stale = kind === "events" ? eventResults : patternMatches;
    if (currentCandidate && stale.some(group => group.includes(currentCandidate.candidate))) {
      clearPreview();
    }
    if (kind === "events") eventResults = [];
    else patternMatches = [];
    // Cancel a ZIP or candidate export already in progress; it may contain the old results.
    frameJob?.abort();
    const area = el(kind === "events" ? "Events" : "Patterns");
    area.replaceChildren();
    if (message && results.length) area.textContent = message;
    resetHighlights();
    renderStatistics();
  }

  for (const key of ["PatternColors", "PatternLayout", "PatternSpectrum", "PatternMinimum"]) {
    const changed = () => invalidateSearch("patterns", "比較条件が変更されました。再検索してください。");
    el(key).addEventListener("input", changed);
    el(key).addEventListener("change", changed);
  }

  for (const key of ["HighlightMode", "HighlightOrder", "HighlightMerge", "Before", "After"]) el(key).addEventListener("input", resetHighlights);
  el("HighlightPlan").onclick = () => {
    resetHighlights();
    try {
      const mode = el("HighlightMode").value;
      const before = model.number(el("Before").valueAsNumber, 0, 60, "候補前の秒数");
      const after = model.number(el("After").valueAsNumber, 0, 60, "候補後の秒数");
      const options = scoreSettings();
      const groups = mode === "events" ? eventResults : mode === "patterns" ? patternMatches :
        results.map(result => scoring.evaluate(result, options).candidates);
      if (!results.length || groups.length !== results.length) throw new Error("先に対象の解析または検索を実行してください。");
      const spans = AssistHighlights.plan(results, groups, { before, after, order: el("HighlightOrder").value, merge: el("HighlightMerge").checked });
      if (!spans.length) throw new Error("映像付きの候補区間がありません。");
      if (spans.length > 2000) throw new Error("ハイライト区間を2,000件以下に絞ってください。");
      const doc = highlightProject(spans.map(span => ({ ...span, source: runtime.get(span.result)?.source })));
      const list = document.createElement("ol");
      for (const item of doc.items.slice(0, 100)) {
        const entry = document.createElement("li");
        entry.textContent = item.name + " " + item.offset.toFixed(2) + "秒から " + item.length.toFixed(2) + "秒";
        list.append(entry);
      }
      el("Highlights").append(doc.items.length + "区間", list);
      highlightPlan = doc;
      el("HighlightSave").disabled = false;
    } catch (error) { status(error.message); }
  };
  el("HighlightSave").onclick = () => {
    if (highlightPlan) download(JSON.stringify(highlightPlan, null, 2), "assist-highlights.aiw");
  };

  const cache = globalThis.AssistCache;

  el("CacheClear").onclick = async () => {
    if (job) return;
    try {
      await cache.clear();
      status("解析キャッシュを消去しました。");
    } catch (error) { status(error.message); }
  };

  function summarize(config, mode = el("StatisticsMode").value) {
    const groups = mode === "events" ? eventResults : mode === "patterns" ? patternMatches :
      results.map(result => scoring.evaluate(result, config).candidates);
    if (groups.length !== results.length) return [];
    return results.map((result, index) => AssistStatistics.summarize(result, groups[index]));
  }

  function renderStatistics() {
    const area = el("Statistics");
    area.replaceChildren();
    if (!results.length) return;
    let summaries;
    try { summaries = summarize(scoreSettings()); } catch { return; }
    if (!summaries.length) {
      area.textContent = "先に対象の検索を実行してください。";
      return;
    }
    const table = document.createElement("table");
    const heading = table.createTHead().insertRow(), body = table.createTBody();
    for (const column of ["素材", "件数", "件/分", "平均長（秒）", "平均間隔（秒）", "映像・音", "映像・OCR", "音・OCR", "時系列頻度"]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = column;
      heading.append(cell);
    }
    const format = value => value === null ? "—" : value.toFixed(2);
    for (const item of summaries) {
      const row = body.insertRow();
      for (const value of [item.source, item.count, format(item.perMinute), format(item.meanLength), format(item.meanGap),
        format(item.visualAudio.r), format(item.visualText.r), format(item.audioText.r)]) row.insertCell().textContent = value;
      const heat = row.insertCell(), max = Math.max(1, ...item.bins);
      heat.style.whiteSpace = "nowrap";
      heat.setAttribute("aria-label", item.bins.join(", "));
      for (const count of item.bins) {
        const tile = document.createElement("span");
        tile.style.cssText = "display:inline-block;width:0.55em;height:1em;margin-right:1px;background:rgb(80 172 255 / " + (0.12 + 0.88 * count / max) + ")";
        tile.title = count + "件";
        heat.append(tile);
      }
    }
    area.append(table);
  }

  el("StatisticsMode").oninput = renderStatistics;

  function renderTranscript(result) {
    const transcript = globalThis.AssistTranscript;
    const source = runtime.get(result)?.source;
    const panel = document.createElement("details"), title = document.createElement("summary");
    title.textContent = "音声文字起こしの取り込み";
    const help = document.createElement("p");
    help.textContent = "収録素材と同じ秒数を使うSRTまたは文字起こしJSONを読み込みます。自動認識は未接続です。";
    const input = document.createElement("input"), list = document.createElement("ol");
    input.type = "file";
    input.accept = ".srt,.json";
    input.setAttribute("aria-label", "音声文字起こしファイル");
    const query = document.createElement("input");
    query.type = "search";
    query.setAttribute("aria-label", "発話内容を検索");
    query.placeholder = "発話内容を検索";
    const format = document.createElement("select");
    format.setAttribute("aria-label", "字幕出力形式");
    for (const kind of ["txt", "srt", "vtt", "csv", "json"]) format.append(new Option(kind.toUpperCase(), kind));
    const save = button("字幕ファイルを保存", () => {
      const kind = format.value;
      download(transcript.format(result.transcript, kind), "transcript." + kind, kind === "json" ? "application/json" : "text/plain");
    });
    const add = button("字幕の追加を確認", () => {
      try {
        const offset = result.range.timelineStart - result.range.sourceStart;
        openSubtitles(source, transcript.format(result.transcript, "srt", offset));
      } catch (error) { status(error.message); }
    });
    const draw = () => {
      list.replaceChildren();
      save.disabled = !result.transcript.length;
      add.disabled = !result.transcript.length || !source?.clip;
      const matches = result.transcript.filter(segment => segment.text.toLocaleLowerCase().includes(query.value.toLocaleLowerCase()));
      for (const segment of matches.slice(0, 100)) {
        const item = document.createElement("li"), text = document.createElement("textarea");
        text.maxLength = 5000;
        text.value = segment.text;
        text.setAttribute("aria-label", "発話内容を修正");
        text.onchange = () => {
          if (!results.includes(result)) return;
          if (!text.value.trim()) { text.value = segment.text; return; }
          if (segment.text === text.value) return;
          segment.text = text.value;
          invalidateSearch("events", "発話内容が変更されました。再検索してください。");
        };
        const metadata = [segment.speaker, segment.language,
          segment.confidence === null ? null : "信頼度 " + (segment.confidence * 100).toFixed(1) + "%"].filter(Boolean);
        item.append(segment.start.toFixed(2) + "–" + segment.end.toFixed(2) + "秒 " + metadata.join(" / "), text);
        if (source) item.append(button("発話を再生", () => {
          selectCandidate(result, { start: segment.start, end: segment.end, time: model.time(result.range, segment.start) });
          el("Play").click();
        }));
        list.append(item);
      }
      if (matches.length > 100) list.append("最初の100件を表示しています。発話内容で絞り込めます。");
    };
    let transcriptImportRevision = 0;
    input.onchange = async () => {
      const revision = ++transcriptImportRevision;
      const file = input.files[0];
      input.value = "";
      if (!file || job) return;
      try {
        if (file.size > 4 * 1024 * 1024) throw new Error("字幕は4 MiB以下にしてください。");
        const text = await file.text();
        if (job || !results.includes(result) || revision !== transcriptImportRevision) return;
        let segments;
        if (/\.srt$/i.test(file.name)) {
          segments = parseSrt(text, false);
        } else {
          const data = JSON.parse(text);
          if (data.schema !== transcript.schema || data.timeBase !== "source-seconds") throw new Error("未対応の文字起こしJSONです。");
          segments = data.segments;
        }
        result.transcript = transcript.validate(segments, result.range);
        invalidateSearch("events", "文字起こしが更新されました。再検索してください。");
        draw();
      } catch (error) { status(error.message); }
    };
    query.oninput = draw;
    panel.append(title, help, input, query, format, save, add, list);
    panel.addEventListener("toggle", () => { if (panel.open) draw(); });
    return panel;
  }

  function renderOCR(result) {
    const section = document.createElement("details"), summary = document.createElement("summary");
    const search = document.createElement("input"), list = document.createElement("ol");
    const source = runtime.get(result)?.source;
    search.type = "search";
    search.placeholder = "認識文字列を検索";
    search.setAttribute("aria-label", "認識文字列を検索");
    summary.textContent = "画面内文字 " + result.tracks.length + "区間";
    section.append(summary, search, list);
    if (result.tracks.some(AssistOCR.legacyNumeric)) {
      const warning = document.createElement("p");
      warning.textContent = "旧解析：変動した数字の履歴は保存されていません。正確な時刻を調べるには再解析してください。";
      section.insertBefore(warning, list);
    }
    const draw = () => {
      list.replaceChildren();
      const query = AssistOCR.normalizeSearch(search.value);
      let count = 0;
      for (const track of result.tracks) for (const span of AssistOCR.textSpans(track)) {
        if (!AssistOCR.normalizeSearch(span.text).includes(query)) continue;
        if (++count > 100) continue;
        const row = document.createElement("li"), input = document.createElement("input");
        input.value = span.text;
        input.maxLength = 500;
        input.setAttribute("aria-label", "認識文字列を修正");
        input.onchange = () => {
          if (!results.includes(result) || span.text === input.value) return;
          AssistOCR.editText(track, span, input.value);
          invalidateSearch("events", "認識文字列が変更されました。再検索してください。");
        };
        row.append(span.start.toFixed(2) + "–" + span.end.toFixed(2) + "秒 ", input);
        if (source) {
          row.append(button("枠を表示", () => withFrameJob(async signal => {
            const canvas = await frameAt(source, span.start, signal, 640);
            const ctx = canvas.getContext("2d");
            ctx.strokeStyle = "#ffe160";
            ctx.lineWidth = 2;
            ctx.strokeRect(track.x * canvas.width, track.y * canvas.height, track.width * canvas.width, track.height * canvas.height);
            comparison = null;
            showFrame(canvas);
          })), button("文字領域PNG", () => withFrameJob(async signal => {
            const canvas = await frameAt(source, span.start, signal);
            const crop = document.createElement("canvas");
            crop.width = Math.max(1, Math.round(track.width * canvas.width));
            crop.height = Math.max(1, Math.round(track.height * canvas.height));
            crop.getContext("2d").drawImage(canvas, -track.x * canvas.width, -track.y * canvas.height);
            const image = await frames.blob(crop);
            signal.throwIfAborted();
            download(image, "ocr-region.png");
          })));
        }
        list.append(row);
      }
      if (count > 100) list.append("最初の100件を表示しています。文字列で絞り込めます。");
    };
    section.addEventListener("toggle", () => { if (section.open) draw(); });
    search.oninput = draw;
    return section;
  }

  function renderAudio(result) {
    const panel = document.createElement("details"), summary = document.createElement("summary");
    summary.textContent = "音量・周波数比と音響類似度";
    panel.append(summary);
    panel.addEventListener("toggle", () => {
      if (!panel.open || panel.children.length > 1) return;
      const rows = result.rows;
      const canvas = (label, height) => {
        const title = document.createElement("p"), image = document.createElement("canvas");
        title.textContent = label;
        image.setAttribute("role", "img");
        image.setAttribute("aria-label", label);
        image.width = 640;
        image.height = height;
        image.style.cssText = "background:#181818;width:100%;display:block";
        panel.append(title, image);
        return image.getContext("2d");
      };
      const plot = (label, metric, bipolar) => {
        const ctx = canvas(label, 80);
        if (!ctx) return;
        const width = ctx.canvas.width / rows.length;
        ctx.fillStyle = "#83c8fb";
        rows.forEach((row, index) => {
          const value = metric(row);
          if (!Number.isFinite(value)) return;
          const height = Math.max(1, value * (bipolar ? 40 : 80));
          ctx.fillRect(index * width, bipolar ? 40 - height : 80 - height, Math.max(1, width), bipolar ? 2 * height : height);
        });
      };
      plot("RMS音量の包絡", row => row.audio?.rms, true);
      const heat = canvas("周波数比の推移（上から7,000 / 4,000 / 2,000 / 1,000 / 500 / 250 / 125 Hz）", 70);
      if (heat) {
        const width = heat.canvas.width / rows.length;
        rows.forEach((row, i) => row.audio?.spectrum?.forEach((power, band) => {
          heat.fillStyle = "rgba(240,164,72," + Math.sqrt(power) + ")";
          heat.fillRect(i * width, (6 - band) * 10, Math.max(1, width), 10);
        }));
      }
      plot("解析範囲の平均周波数比との類似度", row => Number.isFinite(row.audio?.rarity) ? 1 - row.audio.rarity : null, false);
    });
    return panel;
  }

  function renderFrames(result) {
    const media = runtime.get(result);
    if (!media?.frames.length) return null;
    const section = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "定点スクリーンショット " + media.frames.length + "枚";
    section.append(summary);
    section.addEventListener("toggle", () => {
      if (!section.open || section.children.length > 1) return;
      const grid = document.createElement("div");
      grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:8px";
      for (const frame of media.frames) {
        const time = frame.time.toFixed(2) + "秒";
        const tile = document.createElement("div"), image = document.createElement("img");
        const label = document.createElement("label"), pick = document.createElement("input");
        const url = URL.createObjectURL(frame.thumbnail);
        frameURLs.push(url);
        image.src = url;
        image.loading = "lazy";
        image.width = 144;
        image.alt = result.name + " " + time;
        pick.type = "checkbox";
        pick.className = "assist-frame-pick";
        pick.checked = picks.some(entry => entry.frame === frame);
        pick.onchange = () => {
          if (!pick.checked) picks = picks.filter(entry => entry.frame !== frame);
          else if (picks.length < 2) picks.push({ frame, source: media.source, time: frame.time });
          else { pick.checked = false; status("比較用に選べる画像は2枚です。"); }
        };
        label.append(pick, time);
        tile.append(image, label, button("原寸", () => withFrameJob(async signal => {
          comparison = null;
          showFrame(await frameAt(media.source, frame.time, signal));
        })), button("PNG", () => withFrameJob(async signal => {
          const image = await frames.blob(await frameAt(media.source, frame.time, signal));
          signal.throwIfAborted();
          download(image, "frame-" + frame.time.toFixed(3) + ".png");
        })));
        grid.append(tile);
      }
      section.append(grid);
    });
    return section;
  }

  const categoryNames = { visual: "映像", audio: "音声", ocr: "画面内文字" };
  const weightField = (container, name, value) => {
    const label = document.createElement("label"), field = document.createElement("input");
    field.type = "number";
    field.min = 0;
    field.max = 100;
    field.step = "any";
    field.value = value;
    field.oninput = render;
    label.append(name + " ", field);
    container.append(label);
    return field;
  };
  for (const [category, metrics] of Object.entries(scoring.labels)) {
    const group = document.createElement("fieldset");
    fields[category] = weightField(group, categoryNames[category], scoring.defaults[category]);
    detailFields[category] = Object.fromEntries(Object.entries(metrics).map(([key, label]) => [key, weightField(group, label, 1)]));
    el("Weights").append(group);
  }

  function scoreSettings() {
    const values = group => Object.fromEntries(Object.entries(group).map(([key, field]) => [key, field.valueAsNumber]));
    return model.scoring({ weights: values(fields),
      details: Object.fromEntries(Object.entries(detailFields).map(([key, group]) => [key, values(group)])),
      candidates: Object.fromEntries(optionKeys.map(key => [key.toLowerCase(), el(key).valueAsNumber])) });
  }

  function applyScoring(config) {
    for (const [key, field] of Object.entries(fields)) field.value = config.weights[key];
    for (const [category, group] of Object.entries(detailFields)) {
      for (const [key, field] of Object.entries(group)) field.value = config.details[category][key];
    }
    for (const key of optionKeys) el(key).value = config.candidates[key.toLowerCase()];
  }

  function render() {
    if (job) return;
    let config;
    try { config = scoreSettings(); } catch { return; }
    resetHighlights();
    const normalized = scoring.normalize(config.weights);
    el("WeightSummary").textContent = Object.values(normalized).some(Boolean) ?
      Object.entries(normalized).map(([key, weight]) => categoryNames[key] + " " + (weight * 100).toFixed(1) + "%").join(" / ") :
      "重みがすべて0のため、情報量の計算を停止しています。";
    el("Export").disabled = !results.length;
    el("SummarySave").disabled = !results.length;
    el("Zip").disabled = !results.length;
    for (const url of frameURLs) URL.revokeObjectURL(url);
    frameURLs = [];
    el("Results").replaceChildren();
    const search = el("Search").value.trim().toLocaleLowerCase();
    for (const result of results) {
      if (!result.name.toLocaleLowerCase().includes(search)) continue;
      const evaluation = scoring.evaluate(result, config);
      const section = document.createElement("section"), title = document.createElement("h3");
      title.textContent = result.name;
      const info = document.createElement("p");
      info.textContent = result.rows.length + "サンプル / " + evaluation.candidates.length + "候補 / 間隔 " + result.step.toFixed(2) + "秒。 " + result.warnings.join(" ");
      const graph = document.createElement("canvas");
      graph.width = 640;
      graph.height = 90;
      graph.style.cssText = "width:100%;background:#181818";
      graph.setAttribute("role", "img");
      graph.setAttribute("aria-label", "情報量スコアの時系列グラフ");
      const ctx = graph.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#83c8fb";
        evaluation.scores.forEach((score, i) => {
          if (score === null) return;
          const width = graph.width / evaluation.scores.length;
          ctx.fillRect(i * width, graph.height * (1 - score), Math.max(1, width), Math.max(1, graph.height * score));
        });
      }
      const list = document.createElement("ol");
      const ordered = [...evaluation.candidates];
      if (el("Sort").value === "time") ordered.sort((a, b) => a.start - b.start);
      for (const candidate of ordered) {
        const item = document.createElement("li");
        item.textContent = candidate.start.toFixed(2) + "–" + candidate.end.toFixed(2) + "秒 / " + (candidate.score * 100).toFixed(1) + "%";
        if (candidate.time.timeline !== null) item.append(" / TL " + candidate.time.timeline.toFixed(2) + "秒");
        if (runtime.has(result)) item.append(button("確認", () => selectCandidate(result, candidate)));
        item.append(button("参照に登録", () => addReference(result, candidate.time.source)));
        list.append(item);
      }
      const refTime = document.createElement("input");
      refTime.type = "number";
      refTime.step = "any";
      refTime.value = result.range.sourceStart;
      refTime.setAttribute("aria-label", "参照サンプル時刻");
      section.append(title, info, graph, list, refTime, button("指定時刻を参照に登録", () => {
        try { addReference(result, refTime.valueAsNumber); } catch (error) { status(error.message); }
      }));
      const gallery = renderFrames(result);
      if (gallery) section.append(gallery);
      if (result.rows.some(row => row.audio)) section.append(renderAudio(result));
      if (result.tracks.length) section.append(renderOCR(result));
      section.append(renderTranscript(result));
      el("Results").append(section);
    }
    renderStatistics();
  }

  for (const key of optionKeys) el(key).oninput = () => {
    invalidateSearch("events", "候補抽出条件が変更されました。再検索してください。");
    invalidateSearch("patterns", "候補抽出条件が変更されました。再検索してください。");
    render();
  };
  for (const key of ["Search", "Sort"]) el(key).oninput = render;

  async function checkpoint() {
    if (paused && !job.signal.aborted) await new Promise(resolve => { resume = resolve; });
    job.signal.throwIfAborted();
  }

  function unpause() {
    paused = false;
    el("Pause").textContent = "一時停止";
    resume?.();
    resume = null;
  }

  el("Pause").onclick = () => {
    if (paused) unpause();
    else {
      paused = true;
      el("Pause").textContent = "再開";
      status("一時停止を要求しました。現在の処理後に停止します。");
    }
  };


  function readSettings() {
    return model.settings({
      ocr: el("Ocr").checked, screenshotInterval: el("ScreenshotInterval").valueAsNumber,
      scope: el("Scope").value,
      start: el("Start").valueAsNumber,
      end: el("End").value === "" ? null : el("End").valueAsNumber,
      interval: el("Interval").valueAsNumber,
      resolution: Number(el("Resolution").value), comparison: el("Comparison").valueAsNumber,
      region: Object.fromEntries(regionKeys.map(key => [key.toLowerCase(), el(key).valueAsNumber])),
    });
  }

  function updateScope() {
    el("Files").disabled = el("Scope").value !== "files";
    el("FilesLabel").hidden = el("Files").disabled;
    el("ClipsLabel").hidden = el("Scope").value !== "clips";
    el("Clips").disabled = el("ClipsLabel").hidden;
  }

  function applySettings(config) {
    el("Scope").value = config.scope;
    el("Start").value = config.start;
    el("End").value = config.end ?? "";
    el("Interval").value = config.interval;
    el("Ocr").checked = config.ocr;
    el("ScreenshotInterval").value = config.screenshotInterval;
    el("Comparison").value = config.comparison;
    el("Resolution").value = config.resolution;
    for (const key of regionKeys) el(key).value = config.region[key.toLowerCase()];
    updateScope();
  }

  function download(data, name, type = "application/json") {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const status = message => { el("Status").textContent = message; };
  el("Open").onclick = () => {
    const checked = new Set([...el("Clips").selectedOptions].map(option => option.value));
    el("Clips").replaceChildren(...timelineSources().map(source => new Option(
      source.name + " / TL " + source.clip.start.toFixed(2) + "秒",
      String(source.clip.id), false, checked.has(String(source.clip.id)))));
    render();
    dialog.showModal();
  };
  el("Close").onclick = () => dialog.close();
  function stop() { job?.abort(); frameJob?.abort(); clearPreview(); unpause(); }
  el("Stop").onclick = stop;
  dialog.addEventListener("close", stop);
  el("Scope").onchange = updateScope;
  el("SettingsSave").onclick = () => {
    if (!form.reportValidity()) return;
    try {
      download(JSON.stringify({ manifest: model.manifest(), settings: readSettings(), scoring: scoreSettings(), eventRule: currentRule() }, null, 2), "assist-settings.json");
    } catch (error) { status(error.message); }
  };
  el("SummarySave").onclick = () => {
    try {
      const config = scoreSettings();
      const data = { manifest: model.manifest(), settings: lastConfig, scoring: config,
        summary: results.map(result => ({ name: result.name, range: result.range, identity: result.identity,
          warnings: result.warnings, candidates: scoring.evaluate(result, config).candidates })),
        statistics: summarize(config) };
      download(JSON.stringify(data, null, 2), "assist-summary.json");
    } catch (error) { status(error.message); }
  };
  el("Export").onclick = () => {
    try {
      const config = scoreSettings();
      const data = { manifest: model.manifest(), settings: lastConfig, scoring: config,
        features: results, references: referenceSamples, patterns: patternMatches, eventRule: currentRule(), events: eventResults, statistics: summarize(config), evaluation: results.map(result => scoring.evaluate(result, config)) };
      const serialized = new Blob([JSON.stringify(data)], { type: "application/json" });
      if (serialized.size > 16 * 1024 * 1024) throw new Error("詳細JSONが16 MiBを超えています。解析範囲・素材数を絞ってください。");
      download(serialized, "assist-analysis.json");
    } catch (error) { status(error.message); }
  };
  el("Zip").onclick = () => withFrameJob(async signal => {
    const config = scoreSettings();
    const manifest = model.manifest(), evaluation = results.map(result => scoring.evaluate(result, config));
    const prefix = "Assist_Analysis/";
    const json = (path, value) => [prefix + path, JSON.stringify(value)];
    const entries = [
      json("manifest.json", manifest),
      json("settings.json", { manifest, settings: lastConfig, scoring: config, eventRule: currentRule() }),
      json("summary.json", results.map(({ rows, tracks, transcript, ...metadata }) => ({ ...metadata, sampleCount: rows.length }))),
      json("candidates.json", evaluation.map(result => result.candidates)),
      json("analysis/visual.json", results.map(result => result.rows.map(row => ({ time: row.time, visual: row.visual })))),
      json("references/samples.json", referenceSamples),
      json("analysis/patterns.json", patternMatches),
      json("analysis/events.json", { rule: currentRule(), events: eventResults }),
      json("analysis/statistics.json", summarize(config)),
      json("analysis/audio.json", results.map(result => result.rows.map(row => ({ time: row.time, audio: row.audio })))),
      json("analysis/transcript.json", results.map(({ transcript }) => transcript)),
      json("analysis/ocr.json", results.map(({ tracks }) => tracks)),
      json("analysis/scores.json", evaluation.map(({ weights, scores }) => ({ weights, scores }))),
      json("analysis/session.json", { manifest, settings: lastConfig, scoring: config, features: results, references: referenceSamples, eventRule: currentRule() }),
      [prefix + "README.md", "# 統合アシスト解析\n\nanalysis/session.jsonを読み込むと特徴量と設定を復元できます。frames/には定点撮影のサムネイルを格納しています。\n"],
    ];
    for (const [index, result] of results.entries()) {
      if (!result.transcript.length) continue;
      const name = results.length === 1 ? "subtitles.srt" : "subtitles/" + index + ".srt";
      entries.push([prefix + name, AssistTranscript.format(result.transcript, "srt")]);
    }
    const frameIndex = [];
    for (const [index, result] of results.entries()) {
      for (const [i, frame] of (runtime.get(result)?.frames ?? []).entries()) {
        const path = "frames/" + index + "/" + i + ".jpg";
        entries.push([prefix + path, new Uint8Array(await frame.thumbnail.arrayBuffer())]);
        signal.throwIfAborted();
        frameIndex.push({ sourceIndex: index, time: model.time(result.range, frame.time), path });
      }
    }
    entries.push(json("frames/index.json", frameIndex));
    download(new Blob(zipBytes(entries), { type: "application/zip" }), "assist-analysis.zip");
  });
  el("Import").onchange = async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || job || frameJob) return;
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error("JSONは16 MiB以下にしてください。");
      const data = JSON.parse(await file.text());
      if (job || frameJob) return;
      if (data?.manifest?.schema !== model.schema) throw new Error("未対応のアシストJSONです。");
      const config = model.settings(data.settings), options = model.scoring(data.scoring);
      const features = data.features === undefined ? null : model.importResults(data.features, config.ocr ? config.region : null);
      const references = patterns.load(data.references ?? []);
      const rule = data.eventRule == null ? null : events.validate(data.eventRule);
      applyRule(rule);
      applySettings(config);
      applyScoring(options);
      invalidateSearch("patterns");
      if (features) {
        referenceSamples = references;
        refreshReferences();
        clearFrameView();
        clearPreview();
        picks = [];
        runtime.clear();
        results = features;
        lastConfig = config;
      }
      render();
      status(features ? "解析結果を復元しました。" : "解析設定を読み込みました。");
    } catch (error) { status(error.message); }
  };

  function sources(config) {
    if (config.scope === "clip") return [selectedSource()];
    if (config.scope === "clips" || config.scope === "timeline") {
      const selected = new Set([...el("Clips").selectedOptions].map(option => Number(option.value)));
      const clips = timelineSources().filter(source => config.scope === "timeline" || selected.has(source.clip.id));
      if (!clips.length || clips.length > 32) throw new Error("素材がリンクされた動画アイテムを1〜32件指定してください。");
      return clips;
    }
    const files = [...el("Files").files];
    if (!files.length || files.length > 32) throw new Error("素材を1〜32件選択してください。");
    return files.map(file => ({ file, name: file.name }));
  }

  async function withMedia(source, signal, inspect) {
    const media = document.createElement("video");
    const url = source.file ? URL.createObjectURL(source.file) : source.url;
    media.preload = "auto";
    try {
      await waitForMedia(media, "loadedmetadata", signal, () => { media.src = url; media.load(); }, () => media.readyState >= 1);
      return await inspect(media);
    } finally {
      media.pause();
      media.removeAttribute("src");
      media.load();
      if (source.file) URL.revokeObjectURL(url);
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (job || frameJob) return;
    const controller = new AbortController();
    job = controller;
    const signal = controller.signal;
    el("Run").disabled = true;
    el("Stop").disabled = false;
    el("Pause").disabled = false;
    el("Export").disabled = true;
    el("SummarySave").disabled = true;
    el("Zip").disabled = true;
    clearPreview();
    el("Progress").value = 0;
    try {
      const config = readSettings();
      scoreSettings();
      const targets = sources(config);
      const cacheEnabled = el("Cache").checked;
      const next = [], failures = [], nextRuntime = new Map();
      for (const [index, source] of targets.entries()) {
        await checkpoint();
        status("解析中 " + (index + 1) + " / " + targets.length + "　" + source.name);
        try {
          const identity = await cache.identity(source.file, cacheEnabled, signal);
          const result = await withMedia(source, signal, async media => {
            const range = model.range(config, media.duration, source.clip);
            const sampleLimit = Math.floor(model.maxSamples / targets.length);
            const key = config.ocr ? null : cache.cacheKey(identity, config, range, sampleLimit);
            let analysis;
            if (key) {
              try { analysis = await cache.get(key); } catch { /* Analysis remains available without storage. */ }
            }
            await checkpoint();
            if (!analysis) {
              analysis = await AssistAnalyzer.analyze(media, source, config, range, {
                signal, wait: waitForMedia, checkpoint, sampleLimit,
                progress: fraction => { el("Progress").value = (index + fraction * 0.9) / targets.length; },
              });
              if (key) {
                try { await cache.put(key, analysis); } catch { /* Browser storage can be unavailable or full. */ }
              }
            } else {
              analysis.warnings = [...analysis.warnings, "解析キャッシュから特徴量を復元しました。"];
            }
            let thumbnails = [];
            try {
              thumbnails = await frames.capture(media, range, config.screenshotInterval,
                Math.floor(120 / targets.length), waitForMedia, signal, checkpoint);
            } catch (error) {
              signal.throwIfAborted();
              analysis.warnings.push("定点撮影を省略しました。 " + error.message);
            }
            return { analysis, thumbnails };
          });
          const entry = { name: source.name, identity, transcript: [], ...result.analysis };
          next.push(entry);
          nextRuntime.set(entry, { source, frames: result.thumbnails });
        } catch (error) {
          signal.throwIfAborted();
          failures.push(source.name + " — " + error.message);
        }
        el("Progress").value = (index + 1) / targets.length;
      }
      if (!next.length) throw new Error(failures.join(" / "));
      clearFrameView();
      picks = [];
      runtime = nextRuntime;
      invalidateSearch("events", "解析結果が更新されました。再検索してください。");
      refreshReferences();
      results = next;
      lastConfig = config;
      status("解析完了 " + next.length + " / " + targets.length + "件。 " + failures.join(" / "));
    } catch (error) {
      status(signal.aborted ? "停止しました。" : error.message);
    } finally {
      job = null;
      unpause();
      el("Run").disabled = false;
      el("Stop").disabled = true;
      el("Pause").disabled = true;
      render();
    }
  };
};
