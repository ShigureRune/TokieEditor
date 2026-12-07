"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.ASSIST_CHROMIUM || undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setContent('<input type="number" id="n" value="123" min="-100" max="100" step=".25"><input id="list" data-numeric-list><textarea id="caption"></textarea>');
    await page.addScriptTag({ path: path.join(__dirname, "../engine/numeric-input.js") });
    const n = page.locator("#n");
    await n.focus();
    await n.press("Control+a");
    await page.keyboard.insertText("－５０．２５");
    assert.equal(await n.inputValue(), "-50.25");
    await n.press("Control+a");
    await page.keyboard.insertText("１２．５");
    await n.press("Home");
    await n.press("ArrowRight");
    await page.keyboard.insertText("３");
    assert.equal(await n.inputValue(), "132.5");
    assert.equal(await n.evaluate(el => el.checkValidity()), false);
    await n.press("Control+a");
    const pasted = await n.evaluate(el => {
      const data = new DataTransfer();
      data.setData("text/plain", "−１２．２５");
      const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return [event.defaultPrevented, el.valueAsNumber, el.checkValidity()];
    });
    assert.deepEqual(pasted, [true, -12.25, true]);
    await n.press("Control+a");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.imeSetComposition", { text: "－５０．２５", selectionStart: 6, selectionEnd: 6 });
    await cdp.send("Input.insertText", { text: "－５０．２５" });
    assert.equal(await n.inputValue(), "-50.25");
    await page.locator("#list").focus();
    await page.keyboard.insertText("１，－２．５，３");
    assert.equal(await page.locator("#list").inputValue(), "1,-2.5,3");
    await page.locator("#caption").focus();
    await page.keyboard.insertText("１２３！");
    assert.equal(await page.locator("#caption").inputValue(), "１２３！");
    await page.evaluate(() => {
      const el = document.createElement("input");
      el.type = "number"; el.id = "dynamic"; document.body.append(el);
    });
    await page.locator("#dynamic").focus();
    await page.keyboard.insertText("２５");
    assert.equal(await page.locator("#dynamic").inputValue(), "25");
    console.log("Numeric input checks passed.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
