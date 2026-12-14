const test=require("node:test"),assert=require("node:assert/strict");
const A=require("../engine/tokie-celestial3d.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
function canvasMock(){
 const counts={alloc:0,upload:0,draw:0},surfaces=[];
 const ctx={save(){},restore(){},clearRect(){},drawImage(){counts.draw++;}};
 const canvas={getContext(){return ctx},ownerDocument:{createElement(){
  const s={width:0,height:0,buffer:null,getContext(){return {
   createImageData(w,h){counts.alloc++;return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},
   putImageData(im,x,y,l=0,t=0,w=im.width,h=im.height){
    if(!s.buffer||s.buffer.length!==im.data.length)s.buffer=new Uint8ClampedArray(im.data.length);
    for(let yy=t;yy<t+h;yy++){const i=(yy*im.width+l)*4;s.buffer.set(im.data.subarray(i,i+w*4),i);}
    counts.upload+=w*h;
   }
  }}};surfaces.push(s);return s;
 }}};
 return {canvas,ctx,counts,surfaces};
}
test("moving ground sky reuses buffers, uploads only dirty regions and erases previous body",()=>{
 const f=canvasMock(),rig=C.defaultItem(),basis=R.skyBasis(rig,C.itemViewPoint),item=L.createSky("system");
 const paint=(seconds,camera=rig)=>A.paint(f.canvas,f.ctx,{item,clockSurface:true,systemSeconds:seconds},camera,basis,800,450,800,450);
 paint(61200);assert.ok(f.surfaces[0].buffer.some(v=>v!==0));
 paint(61300);assert.equal(f.counts.alloc,1);assert.ok(f.counts.upload<800*450);
 const prior=f.counts.upload;paint(61300,{...rig,x:123});assert.equal(f.counts.upload,prior);
 paint(43200);assert.ok(f.surfaces[0].buffer.every(v=>v===0));
 const draws=f.counts.draw;paint(43200);assert.equal(f.counts.draw,draws);
});
test("atmosphere preserves scalar color output and reuses image when Sun moves",()=>{
 const f=canvasMock(),rig=C.defaultItem(),item=L.createSky("atmosphere"),palette=R.atmospherePalette(item.props);
 for(const sun of [[0,-1,0],[0,0,-1],[0,.1,-Math.sqrt(.99)]]){
  assert.ok(R.paintCelestials(f.canvas,[{item,skySunDirection:sun,layer:0}],()=>rig,320,180,C.itemViewPoint));
  const s=f.surfaces[0],basis=R.skyBasis(rig,C.itemViewPoint),focal=180/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
  for(const [x,y] of [[0,0],[160,90],[319,179],[200,10]]){
   const ray=R.atmosphereRay(basis,x+.5-160,y+.5-90,focal),rgb=R.atmosphereRGB(ray,palette,sun);
   assert.deepEqual(Array.from(s.buffer.slice((y*320+x)*4,(y*320+x)*4+4)),[...rgb,255]);
  }
 }
 assert.equal(f.counts.alloc,1);
});
