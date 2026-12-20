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
