/* Initial V3 geometry generation off the editor main thread. */
import * as T from "./vendor/three-r170/build/three.module.min.js";
import "./tokie-caption3d-centerline.js";
import "./tokie-caption3d-sweep.js";
import "./tokie-caption3d-local-sweep.js";
import "./tokie-caption3d-junction.js";
import "./tokie-caption3d-v2.js?rev=27-outline3";
self.onmessage=({data})=>{
 let g;
 try{
  const {regions,options}=data;
  g=self.TokieCaption3DV2.solidGeometry(T,regions,options.extrusionDepth,options);
  const position=g.attributes.position.array,normal=g.attributes.normal.array;
  self.postMessage({position,normal,groups:g.groups,userData:g.userData},[position.buffer,normal.buffer]);
 }catch(e){self.postMessage({error:String(e.message||e)});}
 finally{g?.dispose();}
};
