const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name));
test("approved circular Tokie logo and PNG alpha",()=>{
 const svg=read("icon.svg").toString(),logo=read("assets/logo.svg").toString(),html=read("index.html").toString(),manifest=JSON.parse(read("manifest.webmanifest"));
 assert.ok(svg.includes('<circle cx="100" cy="100" r="100" fill="#111827"/>'));
 for(const mark of [svg,logo])assert.ok(mark.includes('<g transform="translate(10 20) scale(0.9)">'));
 for(const color of ["#FFFFFF","#BFC5CE","#FF0033"])assert.ok(svg.includes(color));
 assert.ok(logo.includes('<circle cx="100" cy="100" r="100" fill="#111827"/>'));
 const version=html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1];assert.ok(html.includes('icon.svg?rev='+version));assert.ok(manifest.icons.every(i=>i.src.endsWith('?rev='+version)));assert.ok(manifest.icons.every(i=>i.purpose==="any"));
 for(const size of [180,192,512]){const p=read("assets/tokie-"+size+".png");assert.equal(p.readUInt32BE(16),size);assert.equal(p.readUInt32BE(20),size);assert.ok(p.includes(Buffer.from("tRNS")));}
});
