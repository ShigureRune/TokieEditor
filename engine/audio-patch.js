/* Virtual audio connections between timeline worlds. No physical devices. */
(function(root){
 "use strict";
 // Edges point from a receiver to its inputs. A microphone reads local
 // sources and speakers. A speaker reads its linked microphone.
 function plan({microphones=[],speakers=[],sources=[]},spatial){
  const nodes=new Map(),errors=[],routes=[];let visits=0;
  for(const n of [...microphones,...speakers,...sources]){
   if(!Number.isSafeInteger(n.id)||nodes.has(n.id)||!Number.isSafeInteger(n.world)||n.world<1)
    throw Error("Invalid audio node identity");
   nodes.set(n.id,n);
  }
  const mics=new Set(microphones.map(n=>n.id)),outs=new Set(speakers.map(n=>n.id));
  const local=[...sources,...speakers];
  function walk(node,path,gain,pan){
   if(++visits>4096)throw Error("Audio routing complexity limit exceeded");
   if(path.includes(node.id)){errors.push({type:"feedback",path:[...path,node.id]});return;}
   if(path.length>=32){errors.push({type:"depth",path});return;}
   if(node.muted||gain<=0)return;
   const next=[...path,node.id],level=gain*Math.max(0,Math.min(1,node.gain??1));
   if(outs.has(node.id)){
    const mic=nodes.get(node.microphoneId);
    if(!mic||!mics.has(mic.id)){errors.push({type:"missing-microphone",path:next});return;}
    walk(mic,next,level,pan);return;
   }
   if(mics.has(node.id)){
    for(const input of local){
     if(input.world!==node.world||input.muted)continue;
     const hop=spatial(input,node);
     if(hop&&hop.gain>0)walk(input,next,level*hop.gain,pan??hop.pan);
    }
    return;
   }
   routes.push({source:node.id,path:next,gain:level,pan:pan??0});
  }
  // Each speaker is an independent output. The caller supplies the listener
  // in that speaker's world, so a remote microphone never moves the listener.
  for(const speaker of speakers){
   if(speaker.muted)continue;
   const listener=spatial(speaker,null);
   if(listener&&listener.gain>0)walk(speaker,[],listener.gain,listener.pan);
  }
  return {routes,errors};
 }
 const api={plan};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieAudioPatch=api;
})(globalThis);
