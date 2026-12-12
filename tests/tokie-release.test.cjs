const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
test("Tokie native format and install metadata agree",()=>{
 const html=read("index.html"),m=JSON.parse(read("manifest.webmanifest"));
 assert.ok(html.includes('const nativeSchema="tokie-project/1"'));
 const version=read("README.md").match(/^\*\*v(\d+\.\d+\.\d+) —/m)[1];
 assert.ok(html.includes("v"+version));
 assert.ok(read("scripts/build_info.py").includes('APP_VERSION = "'+version+'"'));
 assert.ok(html.includes('accept=".tkie,.json"'));
 assert.ok(html.includes('+".tkie"'));
 assert.equal(m.name,"時描");assert.equal(m.scope,"./");assert.equal(m.start_url,"./index.html");
 const presets=JSON.parse(html.match(/<script id="presetStandardData" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 assert.equal(presets.length,21);assert.ok(presets.every(p=>p.project.schema==="tokie-project/1"));
});
