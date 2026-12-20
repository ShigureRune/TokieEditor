const test=require("node:test"),assert=require("node:assert/strict");
const P=require("../engine/tokie-portal.js");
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
