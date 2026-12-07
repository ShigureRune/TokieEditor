/* Normalize Japanese full-width numeric input without changing native number controls. */
(() => {
  "use strict";
  const composing = new WeakMap(), inserting = new WeakSet(), pendingChange = new WeakMap();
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
    composing.set(el, { value: el.value, selected: event.data || "" });
  }, true);
  document.addEventListener("compositionend", event => {
    const el = event.target;
    const state = composing.get(el);
    composing.delete(el);
    if (!target(el)) return;
    let changed = false;
    if (el.matches('[data-numeric-list]')) changed = normalizeList(el);
    else if (state && el.value === "" && typeof event.data === "string" && event.data) {
      const next = normalize(event.data);
      if (next !== event.data) {
        // Native number controls do not expose the caret. Only reconstruct a
        // replacement when its original location can be established unambiguously.
        let candidate = null;
        if (state.value === "" || state.selected === state.value) candidate = next;
        else if (state.selected && state.value.indexOf(state.selected) === state.value.lastIndexOf(state.selected)) {
          const at = state.value.indexOf(state.selected);
          if (at >= 0) candidate = state.value.slice(0, at) + next + state.value.slice(at + state.selected.length);
        }
        if (candidate !== null) candidate = candidate.replace(/^\+/, "");
        const valid = candidate !== null && /^-?(?:\d+|\d*\.\d+)(?:[eE][+-]?\d+)?$/.test(candidate) && Number.isFinite(Number(candidate));
        el.value = valid ? candidate : state.value;
        changed = el.value !== "";
        if (changed && el.value !== state.value && !pendingChange.has(el)) pendingChange.set(el, state.value);
      }
    }
    if (changed) el.dispatchEvent(new Event("input", { bubbles: true }));
  }, true);
  document.addEventListener("change", event => pendingChange.delete(event.target), true);
  document.addEventListener("focusout", event => {
    const el = event.target;
    queueMicrotask(() => {
      if (!pendingChange.has(el)) return;
      const before = pendingChange.get(el);
      pendingChange.delete(el);
      if (target(el) && el.value !== before) el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }, true);
  document.addEventListener("input", event => {
    const el = event.target;
    if (target(el) && el.matches('[data-numeric-list]') && !event.isComposing && !composing.has(el)) normalizeList(el);
  }, true);
})();
