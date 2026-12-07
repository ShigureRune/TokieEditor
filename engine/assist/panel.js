"use strict";

globalThis.mountAssist = function mountAssist({ selectedSource, waitForMedia }) {
  const el = id => document.getElementById("assist" + id);
  const model = globalThis.AssistModel;
  const dialog = el("Dialog");
  const form = el("Form");
  const regionKeys = ["X", "Y", "Width", "Height"];
  let job = null;

  function readSettings() {
    return model.settings({
      scope: el("Scope").value,
      start: el("Start").valueAsNumber,
      end: el("End").value === "" ? null : el("End").valueAsNumber,
      interval: el("Interval").valueAsNumber,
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
  el("Stop").onclick = () => job?.abort();
  dialog.addEventListener("close", () => job?.abort());
  el("Scope").onchange = updateScope;
  el("SettingsSave").onclick = () => {
    if (!form.reportValidity()) return;
    try {
      download(JSON.stringify({ manifest: model.manifest(), settings: readSettings() }, null, 2), "assist-settings.json");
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
      applySettings(model.settings(data.settings));
      status("解析設定を読み込みました。");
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
    if (job) return;
    const controller = new AbortController();
    job = controller;
    el("Run").disabled = true;
    el("Stop").disabled = false;
    el("Progress").value = 0;
    el("Results").replaceChildren();
    try {
      const config = readSettings();
      const targets = sources(config);
      for (const [index, source] of targets.entries()) {
        status("素材を確認中 " + (index + 1) + " / " + targets.length);
        const range = await withMedia(source, controller.signal, media => model.range(config, media.duration, source.clip));
        const item = document.createElement("li");
        item.textContent = source.name + "　元素材 " + range.sourceStart.toFixed(2) + "–" + range.sourceEnd.toFixed(2) + " 秒";
        el("Results").append(item);
        el("Progress").value = (index + 1) / targets.length;
      }
      status("解析対象を確認しました。");
    } catch (error) {
      status(controller.signal.aborted ? "停止しました。" : error.message);
    } finally {
      job = null;
      el("Run").disabled = false;
      el("Stop").disabled = true;
    }
  };
};
