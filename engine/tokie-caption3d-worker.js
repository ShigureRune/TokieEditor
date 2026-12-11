/* Worker for expensive initial V3 solid mesh builds. No DOM or font loading. */
"use strict";
importScripts("tokie-caption3d-centerline.js?rev=0.37.1","tokie-caption3d-v2.js?rev=19-polish-worker");
const three=import("./vendor/three-r170/build/three.module.min.js?rev=0.34.8");
self.onmessage=async ({data})=>{
 let geometry;
 try{
  const T=await three;
  geometry=self.TokieCaption3DV2.solidGeometry(T,data.regions,data.options.extrusionDepth,data.options);
  const position=geometry.attributes.position.array,normal=geometry.attributes.normal.array;
  self.postMessage({position,normal,groups:geometry.groups,userData:geometry.userData},[position.buffer,normal.buffer]);
 }catch(error){self.postMessage({error:String(error?.message||error)});}
 finally{geometry?.dispose();}
};
