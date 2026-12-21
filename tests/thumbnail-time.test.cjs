const test = require("node:test");
const assert = require("node:assert/strict");
const {seekVideos} = require("../engine/tokie-mobile-export.js");

test("thumbnail video seeks to its fixed source time while ordinary video advances", async () => {
 const fixed = {duration:10, readyState:2, seeking:false, currentTime:0, pause() {}};
 const normal = {duration:10, readyState:2, seeking:false, currentTime:0, pause() {}};
 const entries = new Map([
  [1, {el:fixed, item:{kind:"video", start:2, offset:1.25, hold:true}}],
  [2, {el:normal, item:{kind:"video", start:2, offset:1.25}}]
 ]);
 const levels = new Map([[1,{}],[2,{}]]);
 await seekVideos(entries, 3, levels);
 assert.equal(fixed.currentTime, 1.25);
 assert.equal(normal.currentTime, 2.25);
 await seekVideos(entries, 4, levels);
 assert.equal(fixed.currentTime, 1.25);
 assert.equal(normal.currentTime, 3.25);
});
