"use strict";

globalThis.mountAssist = function mountAssist({ selectedSource, waitForMedia }) {
  const el = id => document.getElementById("assist" + id);
  const model = globalThis.AssistModel;
  const dialog = el("Dialog");
  const form = el("Form");
  const regionKeys = ["X", "Y", "Width", "Height"];
  const scoring = globalThis.AssistScoring;
  const optionKeys = ["Minimum", "Limit", "Spacing", "Duration", "Merge"];
  let job = null, paused = false, resume, results = [], lastConfig = null;
  const fields = {}, detailFields = {};
  let runtime = new Map(), frameURLs = [], picks = [], comparison = null, frameJob = null;
  const frames = globalThis.AssistFrames;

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
    try { await action(controller.signal); }
    catch (error) { if (!controller.signal.aborted) status(error.message); }
    finally { frameJob = null; }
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
    el("Export").disabled = !results.length;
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
        list.append(item);
      }
      section.append(title, info, graph, list);
      const gallery = renderFrames(result);
      if (gallery) section.append(gallery);
      el("Results").append(section);
    }
  }

  for (const key of [...optionKeys, "Search", "Sort"]) el(key).oninput = render;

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
      screenshotInterval: el("ScreenshotInterval").valueAsNumber,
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
  }

  function applySettings(config) {
    el("Scope").value = config.scope;
    el("Start").value = config.start;
    el("End").value = config.end ?? "";
    el("Interval").value = config.interval;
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
  el("Open").onclick = () => dialog.showModal();
  el("Close").onclick = () => dialog.close();
  function stop() { job?.abort(); frameJob?.abort(); unpause(); }
  el("Stop").onclick = stop;
  dialog.addEventListener("close", stop);
  el("Scope").onchange = updateScope;
  el("SettingsSave").onclick = () => {
    if (!form.reportValidity()) return;
    try {
      download(JSON.stringify({ manifest: model.manifest(), settings: readSettings(), scoring: scoreSettings() }, null, 2), "assist-settings.json");
    } catch (error) { status(error.message); }
  };
  el("Export").onclick = () => {
    try {
      const config = scoreSettings();
      const data = { manifest: model.manifest(), settings: lastConfig, scoring: config,
        features: results, evaluation: results.map(result => scoring.evaluate(result, config)) };
      download(JSON.stringify(data), "assist-analysis.json");
    } catch (error) { status(error.message); }
  };
  el("Import").onchange = async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || job) return;
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error("JSONは16 MiB以下にしてください。");
      const data = JSON.parse(await file.text());
      if (job) return;
      if (data?.manifest?.schema !== model.schema) throw new Error("未対応のアシストJSONです。");
      const config = model.settings(data.settings), options = model.scoring(data.scoring);
      const features = data.features === undefined ? null : model.importResults(data.features);
      applySettings(config);
      applyScoring(options);
      if (features) {
        clearFrameView();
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
    el("Progress").value = 0;
    try {
      const config = readSettings();
      scoreSettings();
      const targets = sources(config);
      const next = [], failures = [], nextRuntime = new Map();
      for (const [index, source] of targets.entries()) {
        await checkpoint();
        status("解析中 " + (index + 1) + " / " + targets.length + "　" + source.name);
        try {
          const result = await withMedia(source, signal, async media => {
            const range = model.range(config, media.duration, source.clip);
            const analysis = await AssistAnalyzer.analyze(media, source, config, range, {
              signal, wait: waitForMedia, checkpoint,
              sampleLimit: Math.floor(model.maxSamples / targets.length),
              progress: fraction => { el("Progress").value = (index + fraction * 0.9) / targets.length; },
            });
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
          const entry = { name: source.name, ...result.analysis };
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
