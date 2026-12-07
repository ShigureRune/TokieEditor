"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const url = process.env.ASSIST_TEST_URL || "http://127.0.0.1:3000";
const id = (page, name) => page.locator("#" + name);
const asset = (dir, name) => path.join(dir, name + ".webm");

function fixtures(dir) {
  const ffmpeg = (...args) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
  ffmpeg("-f", "lavfi", "-i", "testsrc2=size=320x180:rate=10", "-f", "lavfi", "-i",
    "sine=frequency=500:sample_rate=22050", "-t", "4", "-c:v", "libvpx", "-threads", "2", "-c:a", "libvorbis", asset(dir, "tone"));
  ffmpeg("-i", asset(dir, "tone"), "-an", "-c:v", "copy", asset(dir, "silent"));
  ffmpeg("-f", "lavfi", "-i", "color=size=32x32:rate=1", "-t", "720", "-c:v", "libvpx",
    "-threads", "1", asset(dir, "long"));
}

function prepare(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  return errors;
}

async function download(page, control) {
  const pending = page.waitForEvent("download");
  await control.click();
  return fs.readFile(await (await pending).path());
}

async function analyze(page) {
  await id(page, "assistRun").click();
  await page.waitForFunction(() => document.querySelector("#assistStatus").textContent.startsWith("解析完了"));
}

async function batch(browser, dir) {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    const errors = prepare(page);
    await page.goto(url);
    await id(page, "analysisOpen").click();
    await id(page, "analysisFile").setInputFiles(asset(dir, "tone"));
    await id(page, "analysisRun").click();
    await page.waitForFunction(() => document.querySelector("#analysisStatus").textContent.startsWith("分析完了"));
    await id(page, "analysisClose").click();
    await id(page, "assistOpen").click();
    await id(page, "assistFiles").setInputFiles(["tone", "silent", "long"].map(name => asset(dir, name)));
    await id(page, "assistInterval").fill("10");
    await id(page, "assistCache").check();
    await analyze(page);
    assert.match(await id(page, "assistStatus").textContent(), /3 \/ 3/);
    await analyze(page);
    assert.match(await id(page, "assistResults").textContent(), /解析キャッシュから特徴量を復元/);

    await page.getByText("定点スクリーンショット 1枚", { exact: true }).first().click();
    await id(page, "assistResults").getByRole("button", { name: "原寸", exact: true }).first().click();
    const canvas = id(page, "assistComparisonView").locator("canvas");
    assert.equal(await canvas.evaluate(element => element.width), 320);
    const png = await download(page, id(page, "assistResults").getByRole("button", { name: "PNG", exact: true }).first());
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    await page.getByText("定点スクリーンショット 1枚", { exact: true }).nth(1).click();
    await page.locator(".assist-frame-pick").nth(0).check();
    await page.locator(".assist-frame-pick").nth(1).check();
    await id(page, "assistFrameCompare").click();
    await page.waitForFunction(() => document.querySelector("#assistComparisonView canvas")?.width === 640);
    await id(page, "assistFrameMode").selectOption("heat");
    assert.equal(await canvas.evaluate(element => element.width), 320);

    await id(page, "assistResults").getByRole("button", { name: "確認", exact: true }).first().click();
    await id(page, "assistPlay").click();
    await page.waitForFunction(() => document.querySelector("#assistPreview video")?.currentTime > 0.05);
    const wav = await download(page, id(page, "assistWav"));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    const webm = await download(page, id(page, "assistWebm"));
    const movie = path.join(dir, "export.webm");
    await fs.writeFile(movie, webm);
    const tracks = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", movie], { encoding: "utf8" });
    assert.match(tracks, /audio/);
    assert.match(tracks, /video/);

    await id(page, "assistResults").getByRole("button", { name: "指定時刻を参照に登録", exact: true }).first().click();
    await id(page, "assistPatternRun").click();
    assert.match(await id(page, "assistPatterns").textContent(), /100.0%/);
    await page.getByText("条件検索・複合イベント", { exact: true }).click();
    await page.getByLabel("条件の特徴量").selectOption("visual.brightness");
    await page.getByLabel("以上のしきい値 (%)").fill("0");
    await id(page, "assistEventRun").click();
    assert.match(await id(page, "assistEvents").textContent(), /tone.webm 1件/);
    await page.getByText("ハイライトの新規プロジェクト", { exact: true }).click();
    await id(page, "assistHighlightMode").selectOption("events");
    await id(page, "assistHighlightPlan").click();
    const highlights = JSON.parse(await download(page, id(page, "assistHighlightSave")));
    assert.equal(highlights.schema, "ai-workspace-project/1");
    assert.equal(highlights.items.length, 3);
    assert(highlights.items[1].start > 0);
    await id(page, "assistStatisticsMode").selectOption("events");
    await id(page, "assistEvents").getByText("tone.webm 1件", { exact: true }).click();
    await id(page, "assistEvents").getByRole("button", { name: "確認", exact: true }).first().click();
    await page.getByLabel("以上のしきい値 (%)").fill("100");
    assert.match(await id(page, "assistEvents").textContent(), /再検索/);
    assert.equal(await id(page, "assistHighlightSave").isDisabled(), true);
    assert.equal(await id(page, "assistPlay").isDisabled(), true);
    assert.match(await id(page, "assistStatistics").textContent(), /先に対象の検索/);
    const invalidated = JSON.parse(await download(page, id(page, "assistExport")));
    assert.deepEqual(invalidated.events, []);
    assert.equal(invalidated.eventRule.conditions[0].threshold, 100);
    await page.getByLabel("以上のしきい値 (%)").fill("0");
    await id(page, "assistEventRun").click();
    assert.match(await id(page, "assistEvents").textContent(), /tone.webm 1件/);
    await id(page, "assistStatisticsMode").selectOption("scores");
    const zip = await download(page, id(page, "assistZip"));
    const archive = path.join(dir, "export.zip");
    await fs.writeFile(archive, zip);
    execFileSync("unzip", ["-t", archive]);

    await page.getByText("音量・周波数比と音響類似度", { exact: true }).click();
    await page.getByRole("img", { name: "RMS音量の包絡" }).waitFor();
    const data = JSON.parse(await download(page, id(page, "assistExport")));
    assert(data.features[0].rows[0].audio.rms > 0.01);
    assert.match(data.features[0].identity.sha256, /^[a-f0-9]{64}$/);
    assert.equal(data.features[1].rows[0].audio, null);
    assert.equal(data.features[2].rows.length, 72);
    assert.equal(data.statistics.length, 3);
    await id(page, "assistImport").setInputFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
    await page.waitForFunction(() => document.querySelector("#assistStatus").textContent.includes("復元"));
    await page.getByText("情報量の重みと候補抽出", { exact: true }).click();
    for (const field of await id(page, "assistWeights").locator("fieldset > label:first-child input").all()) await field.fill("0");
    const revised = JSON.parse(await download(page, id(page, "assistExport")));
    assert(revised.evaluation.every(result => result.scores.every(score => score === null)));
    assert.equal(revised.references.length, 1);
    await id(page, "assistInterval").fill("0.1");
    await id(page, "assistRun").click();
    await id(page, "assistPause").click();
    await id(page, "assistStop").click();
    await page.waitForFunction(() => document.querySelector("#assistStatus").textContent === "停止しました。");
    assert.deepEqual(errors, []);
    console.log("Batch, silent and 12-minute sources, cache, comparison, media, events, highlights, JSON/ZIP, and abort passed");
  } finally { await page.close(); }
}

async function timeline(browser, dir) {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    const errors = prepare(page);
    page.on("dialog", dialog => dialog.type() === "prompt" ? dialog.accept("互換性テスト") : dialog.accept());
    await page.goto(url);
    const old = {
      schema: "ai-workspace-project/1", name: "以前のプロジェクト", fps: 60, width: 1920, height: 1080, layerCount: 12, position: 0,
      assets: [{ id: 1, kind: "video", name: "tone.webm", duration: 4 }],
      items: [
        { id: 2, kind: "video", text: "以前の動画", name: "以前の動画", asset: 1, start: 7, length: 2, offset: 1, fadeIn: 0, fadeOut: 0, layer: 0, props: {}, animation: {}, effects: {} },
        { id: 3, kind: "text", text: "既存字幕", name: "既存字幕", asset: null, start: 7, length: 2, offset: 0, fadeIn: 0, fadeOut: 0, layer: 2, props: {}, animation: {}, effects: {} },
      ],
    };
    await id(page, "nativeFile").setInputFiles({ name: "legacy.aiw", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(old)) });
    await page.locator(".tlclip").nth(1).waitFor();
    await id(page, "ymAssets").setInputFiles(asset(dir, "tone"));
    await page.waitForFunction(() => document.querySelector("#ymLink").disabled);
    await page.locator(".tlclip").filter({ hasText: "以前の動画" }).click();
    await id(page, "assistOpen").click();
    await id(page, "assistScope").selectOption("clips");
    await id(page, "assistClips").selectOption("2");
    await id(page, "assistScope").selectOption("clip");
    await id(page, "assistStart").fill("0.5");
    await id(page, "assistEnd").fill("1.5");
    await page.getByText("解析領域（左上原点、0〜1）", { exact: true }).click();
    await id(page, "assistX").fill("0.25");
    await id(page, "assistWidth").fill("0.5");
    await analyze(page);
    const analysis = JSON.parse(await download(page, id(page, "assistExport")));
    assert.deepEqual(analysis.features[0].range, { sourceStart: 1.5, sourceEnd: 2.5, timelineStart: 7.5, timelineEnd: 8.5 });
    assert.deepEqual(analysis.settings.region, { x: 0.25, y: 0, width: 0.5, height: 1 });
    await page.getByText("音声文字起こしの取り込み", { exact: true }).click();
    await page.getByLabel("音声文字起こしファイル").setInputFiles({ name: "subtitles.srt", mimeType: "text/plain",
      buffer: Buffer.from("1\n00:00:01,600 --> 00:00:02,000\n発話テスト\n") });
    await page.getByLabel("発話内容を修正").fill("修正した発話");
    await page.getByRole("button", { name: "字幕の追加を確認" }).click();
    assert.match(await id(page, "codeEditor").inputValue(), /00:00:07,600.*00:00:08,000/);
    assert.match(await id(page, "codeEditor").inputValue(), /修正した発話/);
    await id(page, "codeClose").click();
    await id(page, "assistOpen").click();
    await id(page, "assistResults").getByRole("button", { name: "確認", exact: true }).first().click();
    await id(page, "assistJump").click();
    assert.match(await id(page, "tlTime").textContent(), /^00:00:07.50/);
    assert.match(await id(page, "tlCaption").textContent(), /既存字幕/);
    const saved = JSON.parse(await download(page, id(page, "nativeSave")));
    assert.equal(saved.schema, old.schema);
    assert.equal(saved.assets[0].name, old.assets[0].name);
    assert.equal(saved.items.length, 2);
    for (const [index, item] of saved.items.entries()) {
      for (const key of ["id", "asset", "start", "length", "offset", "layer"]) assert.equal(item[key], old.items[index][key]);
    }
    assert.deepEqual(errors, []);
    console.log("Existing AIW load/relink/resave, crop/time mapping, subtitle conversion, and timeline jump passed");
  } finally { await page.close(); }
}

async function browserCapabilities(browser, dir) {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    await page.addInitScript(() => {
      window.TextDetector = class {
        count = 0;
        detect() {
          return Promise.resolve([{ rawValue: "FPS " + (++this.count), boundingBox: { x: 3, y: 5, width: 48, height: 10 } }]);
        }
      };
    });
    await page.goto(url);
    await id(page, "assistOpen").click();
    await id(page, "assistFiles").setInputFiles(asset(dir, "tone"));
    await id(page, "assistOcr").check();
    await analyze(page);
    await page.getByText("画面内文字 1区間", { exact: true }).click();
    await page.getByLabel("認識文字列を検索").fill("FPS 2");
    assert.equal(await page.getByLabel("認識文字列を修正").inputValue(), "FPS 2");
    await page.getByText("条件検索・複合イベント", { exact: true }).click();
    await page.getByLabel("条件の特徴量").selectOption("ocr.text");
    await page.getByLabel("条件の検索語").fill("FPS 1");
    await id(page, "assistEventRun").click();
    assert.match(await id(page, "assistEvents").textContent(), /tone.webm 1件/);
    await page.getByLabel("認識文字列を検索").fill("FPS 1");
    await page.getByLabel("認識文字列を修正").fill("FPS 補正");
    await page.getByRole("button", { name: "枠を表示" }).click();
    await id(page, "assistComparisonView").locator("canvas").waitFor();
    const data = JSON.parse(await download(page, id(page, "assistExport")));
    assert.equal(data.features[0].tracks[0].text, "FPS 補正");
    assert.equal(data.features[0].tracks[0].textRuns[0].text, "FPS 補正");
    assert.equal(data.features[0].tracks[0].textRuns[1].text, "FPS 2");
    assert.deepEqual(data.events, []);
    assert.match(await id(page, "assistEvents").textContent(), /再検索/);
    assert(data.features[0].rows.every(row => row.ocr));
    await page.evaluate(() => { window.Worker = undefined; });
    await id(page, "assistRun").click();
    await page.waitForFunction(() => document.querySelector("#assistStatus").textContent.includes("Web Worker"));
    console.log("Mock OCR provider, HUD tracking, correction, bounding box, and unsupported worker handling passed");
  } finally { await page.close(); }
}

async function run() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "workspace-assist-test-"));
  let browser;
  try {
    fixtures(dir);
    browser = await chromium.launch({
      executablePath: process.env.ASSIST_CHROMIUM || undefined,
      args: ["--no-sandbox"],
    });
    await batch(browser, dir);
    await timeline(browser, dir);
    await browserCapabilities(browser, dir);
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
