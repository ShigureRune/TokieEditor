/* Normalize Japanese full-width numeric input without changing native number controls. */
(() => {
  "use strict";
  const composing = new WeakSet(), emptyAtStart = new WeakSet(), inserting = new WeakSet();
  function normalize(value, list = false) {
    return value.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 0xff10))
      .replace(/．/g, ".").replace(/[－−]/g, "-").replace(/＋/g, "+")
      .replace(/，/g, c => list ? "," : c);
  }
  const target = el => el instanceof HTMLInputElement && !el.disabled && !el.readOnly &&
    (el.type === "number" || el.matches('[data-numeric-list]'));
  function normalizeList(el) {
    const next = normalize(el.value, true);
    if (next === el.value) return false;
    const start = el.selectionStart, end = el.selectionEnd, direction = el.selectionDirection;
    el.value = next;
    if (start !== null) el.setSelectionRange(start, end, direction);
    return true;
  }
  function insert(el, value) {
    if (document.activeElement !== el || inserting.has(el)) return false;
    inserting.add(el);
    try { return document.execCommand("insertText", false, value); }
    catch { return false; }
    finally { inserting.delete(el); }
  }
  document.addEventListener("beforeinput", event => {
    const el = event.target;
    if (!target(el) || el.type !== "number" || !event.cancelable || event.isComposing || composing.has(el) || inserting.has(el) || typeof event.data !== "string") return;
    const next = normalize(event.data);
    if (next !== event.data && insert(el, next)) event.preventDefault();
  }, true);
  document.addEventListener("paste", event => {
    const el = event.target;
    if (!target(el) || el.type !== "number" || composing.has(el) || !event.clipboardData) return;
    const raw = event.clipboardData.getData("text/plain"), next = normalize(raw);
    if (next !== raw && insert(el, next)) event.preventDefault();
  }, true);
  document.addEventListener("compositionstart", event => {
    const el = event.target;
    if (!target(el)) return;
    composing.add(el);
    if (el.value === "") emptyAtStart.add(el);
  }, true);
  document.addEventListener("compositionend", event => {
    const el = event.target;
    if (!target(el)) return;
    composing.delete(el);
    const wasEmpty = emptyAtStart.delete(el);
    let changed = false;
    if (el.matches('[data-numeric-list]')) changed = normalizeList(el);
    else if (wasEmpty && el.value === "" && typeof event.data === "string") {
      // Some engines reject the committed full-width text. Only recover an originally empty field;
      // never overwrite existing digits or duplicate a successful native IME commit.
      const next = normalize(event.data);
      if (next !== event.data && /^-?(?:\d+|\d*\.\d+)(?:[eE][+-]?\d+)?$/.test(next)) {
        el.value = next;
        changed = el.value !== "";
      }
    }
    if (changed) el.dispatchEvent(new Event("input", { bubbles: true }));
  }, true);
  document.addEventListener("input", event => {
    const el = event.target;
    if (target(el) && el.matches('[data-numeric-list]') && !event.isComposing && !composing.has(el)) normalizeList(el);
  }, true);
})();
