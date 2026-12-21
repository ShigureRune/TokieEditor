const test=require("node:test"),assert=require("node:assert/strict");
const P=require("../engine/tokie-portal.js");
const L=require("../engine/tokie-portal-light.js");
test("rotated shot retains its lens and matches the view through the aperture",()=>{
 const a=P.frame([1,2,3],[8,15,7],120,90);
 const dest={x:300,y:40,z:70,rotationX:13,rotationY:90,rotationZ:-30};
 const lens={x:1,y:2,z:3,rotationX:17,rotationY:10,rotationZ:4,fov:48,zoom:135,dofBlur:9,focusDistance:120};
 const view=P.transferView(a,P.exitFrame(dest),P.cameraFrame(lens));
 const mapped=P.rigFromView(lens,view);
 assert.deepEqual(mapped,P.observer(a,dest,lens).rig);
 close(view.origin,[300,40,70]);
 P.cameraFrame(mapped).basis.forEach((v,i)=>close(v,view.basis[i]));
 for(const k of ["fov","zoom","dofBlur","focusDistance"])assert.equal(mapped[k],lens[k]);
});
test("light paths obey both apertures, reverse paths, walls and loop bounds",()=>{
 const f=(z,size=8)=>P.frame([0,0,z],[0,0,0],size,size);
 const exit=P.exitFrame({x:0,y:0,z:0,rotationX:0,rotationY:0,rotationZ:0});
 const link=(from,to,z)=>({from,to,id:from,entry:f(z),exit});
 const gates=[link(1,2,0),link(2,3,-4),link(3,1,-6)];
 const source={id:7,type:"point",range:80,world:1,props:{x:0,y:0,z:4,color:"#ff8800",intensity:90}};
 const paths=L.routes(gates,[source],new Map());
 assert.equal(paths.has(1),false);
 const light=paths.get(3)[0];
 assert.equal(light.props.z,8);
 assert.equal(light.props.color,source.props.color);
 assert.ok(L.hit(light.mask,[0,0,-4]));
 assert.ok(!L.hit(light.mask,[8,0,-4]));
 for(const [world,z] of [[1,2],[2,-2],[3,-2]]){
  const mask=L.routes(gates,[source],new Map([[world,[{...f(z,1),id:17}]]])).get(3)[0].mask;
  assert.ok(!L.hit(mask,[0,0,-4]));
 }
 const reverse=L.routes([gates[0]],[{...source,world:2,props:{x:0,y:0,z:-4}}],new Map());
 assert.ok(L.hit(reverse.get(1)[0].mask,[0,0,6]));
});
test("overlapping light routes contribute once and excessive paths fail closed",()=>{
 const R=require("../engine/tokie-light-render.js");
 const entry=P.frame([0,0,0],[0,0,0],8,8);
 const exit=P.exitFrame({x:0,y:0,z:0,rotationX:0,rotationY:0,rotationZ:0});
 const g={from:1,to:2,entry,exit};
 const s={world:1,type:"point",range:100,id:7,props:{enabled:true,x:0,y:0,z:4,
  range:100,falloff:1,intensity:100,color:"#ffffff",targetMode:"scene"}};
 const warnings=[];
 const paths=L.routes(Array(5).fill(g),[s],new Map(),m=>warnings.push(m)).get(2);
 assert.equal(paths.length,4);assert.ok(warnings.length);
 const rows=paths.map(p=>({...p,layer:10,item:{lightType:p.type,props:p.props}}));
 const sample=rs=>R.objectLight(rs,9,{x:0,y:0,z:-3},2);
 assert.ok(sample(rows)[0]>0);
 assert.deepEqual(sample(rows),sample(rows.slice(0,1)));
 assert.equal(L.routes([g],[s],new Map([[1,Array(8).fill(entry)]])).size,0);
});
test("near-plane crop stays inside the actual viewport",()=>{
 const eye={x:0,y:0,z:.01,rotationX:0,rotationY:0,rotationZ:0,near:.0001,fov:70,zoom:100,projection:"perspective"};
 const v=P.aperture(P.frame([0,0,0],[0,0,0],72,72),eye,320,180,{w:320,h:180});
 assert.equal(v.width,320);assert.equal(v.height,180);
});
const close=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-8,`${a} != ${b}`));
test("portal frames preserve coordinates and transfer poses reversibly",()=>{
 const a=P.frame([4,2,-8],[20,35,10],10,12),b=P.frame([-9,7,30],[-12,80,40],6,8);
 const p=[7,-2,9],v=[1,2,3];
 close(P.worldPoint(a,P.localPoint(a,p)),p);
 close(P.transferPoint(b,a,P.transferPoint(a,b,p)),p);
 close(P.transferVector(b,a,P.transferVector(a,b,v)),v);
 const view=P.frame(p,[14,32,60],1,1),mapped=P.transferView(a,b,view),back=P.transferView(b,a,mapped);
 close(back.origin,view.origin);back.basis.forEach((axis,i)=>close(axis,view.basis[i]));
});
test("crossing is directional, bounded by the ellipse and owned by the ending segment",()=>{
 const f=P.frame([0,0,0],[0,0,0],4,2);
 const hit=P.crossing(f,[1,0,3],[1,0,-1]);
 assert.equal(hit.t,.75);close(hit.point,[1,0,0]);
 assert.equal(P.crossing(f,[0,0,-1],[0,0,1]),null);
 assert.equal(P.crossing(f,[3,0,1],[3,0,-1]),null);
 assert.ok(P.crossing(f,[0,0,1],[0,0,0]));
 assert.equal(P.crossing(f,[0,0,0],[0,0,-1]),null);
});
test("rotated portal crossing and invalid frames",()=>{
 const f=P.frame([3,4,5],[0,90,0],2,2);
 const hit=P.crossing(f,P.worldPoint(f,[0,0,2]),P.worldPoint(f,[0,0,-2]));
 assert.ok(hit);close(hit.point,[3,4,5]);assert.equal(hit.t,.5);
 assert.throws(()=>P.frame([0,0,0],[0,0,0],0,1));
 assert.throws(()=>P.crossing(f,[NaN,0,0],[0,0,0]));
});
test("observer translation, rotated exit, crop and rear culling",()=>{
 const door=P.frame([0,0,0],[0,0,0],120,120);
 const eye={x:20,y:0,z:100,rotationX:0,rotationY:0,rotationZ:0,projection:"perspective",fov:90,zoom:100};
 const out=P.observer(door,{...eye,x:300,z:0,rotationY:90},eye);
 close([out.rig.x,out.rig.y,out.rig.z],[400,0,-20]);
 close(out.plane,[-1,0,0,300]);
 const crop=P.aperture(door,eye,320,180,{w:320,h:180}).crop;
 assert.ok(Math.abs(crop.x+crop.width/2-142)<1);
 assert.ok(crop.width<112&&crop.height<112);
 assert.ok(P.aperture(door,{...eye,z:-1},320,180,{w:320,h:180}).outside);
});
test("crossing is owned by the first destination frame and preserves motion",()=>{
 const door=P.frame([0,0,0],[0,0,0],10,8);
 const gate={from:1,to:2,start:0,end:1,entry:()=>door,
  exit:()=>P.exitFrame({x:100,y:0,z:0,rotationX:0,rotationY:90,rotationZ:0})};
 const pose=t=>P.frame([0,0,4-10*t],[0,0,0],1,1);
 const moves=P.trace(0,1,8,1,pose,[gate]);
 assert.deepEqual(moves.map(m=>[m.time,m.worldId]),[[.5,2]]);
 close(P.through(pose(.375),moves,.375).origin,[0,0,.25]);
 close(P.through(pose(.75),moves,.75).origin,[96.5,0,0]);
 assert.deepEqual(P.trace(0,1,8,1,t=>P.frame([5,4,4-10*t],[0,0,0],1,1),[gate]),[]);
 assert.deepEqual(P.trace(0,1,8,1,t=>pose(1-t),[gate]),[]);
});
test("two gates within one frame and a short return between samples",()=>{
 const f=z=>P.frame([0,0,z],[0,0,0],10,10);
 const gate=(from,z)=>({id:from,from,to:from+1,start:0,end:1,entry:()=>f(z),
  exit:()=>P.exitFrame({x:0,y:0,z:0,rotationX:0,rotationY:0,rotationZ:0})});
 const path=P.trace(0,1,8,1,t=>f(1-100*t),[gate(1,0),gate(2,-2)]);
 assert.deepEqual(path.map(m=>m.worldId),[2,3]);
 assert.ok(path[0].time<path[1].time);
 close(P.through(f(-11.5),path,.125).origin,[0,0,-9.5]);
 assert.equal(P.trace(0,1,8,1,t=>f(Math.abs(t-.02)-.001),[gate(1,0)],undefined,[.02]).length,1);
 assert.equal(P.footprint(P.frame([0,0,1],[0,40,0],1,1),f(0),10,0),true);
 assert.equal(P.footprint(f(1),f(0),10,0),false);
});
