const test=require("node:test"),assert=require("node:assert/strict"),g=require("../engine/tokie-minecraft-glint.js"),mc=require("../engine/minecraft-ui-importer.js");
test("original texture is validated and controls hue",()=>{
 const t={kind:"item",width:2,height:1,rgba:"ff0000ff0000ffff"},p=g.normalize({texture:t,strength:100,angle:0,spacing:50});
 assert.equal(p.color,"#ffffff");const a=g.tile(p,32);assert.ok(a.some((v,i)=>i%4===0&&v>0));assert.ok(a.some((v,i)=>i%4===2&&v>0));assert.ok(a.every((v,i)=>i%4!==1||v===0));assert.deepEqual(a,g.tile(p,32));
 assert.ok(g.tile({...p,strength:0},32).every((v,i)=>i%4!==3||v===0));assert.throws(()=>g.normalize({texture:{...t,width:129}}));assert.throws(()=>g.normalize({texture:{...t,rgba:"000"}}));
 assert.equal(mc.glintPaths.item,"assets/minecraft/textures/misc/enchanted_glint_item.png");assert.equal(mc.glintPaths.legacy,"assets/minecraft/textures/misc/enchanted_item_glint.png");
});
