/* Tokie Caption3D V6 — isolated foundation, no geometry algorithm.
 * No V1–V5 generation or fallback. null means no 3D mesh.
 */
(function(root){
"use strict";
const status=Object.freeze({
 version:"v6",schema:"tokie-caption3d-v6/1",implemented:false,
 stage:"foundation",reason:"algorithm-not-implemented",triangles:0,vertices:0,
 message:"V6: 独立基盤のみ。メッシュ生成アルゴリズムは未実装です。"
});
function describe(){return status;}
async function load(){return null;}
const api=Object.freeze({version:"v6",describe,load});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV6=api;
})(globalThis);
