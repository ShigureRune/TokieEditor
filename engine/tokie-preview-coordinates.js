const TokiePreviewCoordinates=(()=>{
"use strict";
function fromClient(clientX,clientY,rect,projectWidth,projectHeight){
 if(!rect||![clientX,clientY,rect.left,rect.top,rect.width,rect.height,projectWidth,projectHeight].every(Number.isFinite)||rect.width<=0||rect.height<=0||projectWidth<=0||projectHeight<=0)return null;
 const x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height;
 if(x<0||x>=1||y<0||y>=1)return null;
 return {x:Math.round((x-.5)*projectWidth),y:Math.round((y-.5)*projectHeight)};
}
return Object.freeze({fromClient});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokiePreviewCoordinates;
