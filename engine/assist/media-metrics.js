"use strict";

function analysisBins(channels,rate,threshold=-40){
 const count=channels[0]?.length||0,step=Math.max(1,Math.round(rate*.25)),bins=[],quiet=[];
 let quietStart=null;
 for(let i=0;i<count;i+=step){
  const end=Math.min(count,i+step);let square=0,peak=0;
  for(const channel of channels)for(let j=i;j<end;j++){const n=channel[j];square+=n*n;peak=Math.max(peak,Math.abs(n));}
  const rms=Math.sqrt(square/((end-i)*channels.length)),db=Math.max(-120,20*Math.log10(Math.max(rms,1e-6))),start=i/rate,stop=end/rate;
  bins.push({start,end:stop,rms:+rms.toFixed(5),peak:+peak.toFixed(5),dbfs:+db.toFixed(2)});
  if(db<threshold){if(quietStart===null)quietStart=start;}
  else if(quietStart!==null){if(start-quietStart>=.5)quiet.push({start:quietStart,end:start});quietStart=null;}
 }
 if(quietStart!==null&&count/rate-quietStart>=.5)quiet.push({start:quietStart,end:count/rate});
 return {windowSeconds:.25,thresholdDbfs:threshold,bins,silence:quiet,duration:count/rate,channels:channels.length,sampleRate:rate};
}
function analysisDifference(a,b){let sum=0;for(let i=0;i<a.length;i+=4)sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);return sum/(a.length/4*3*255);}
