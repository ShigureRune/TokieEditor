/* Low-cost geographic forcing for illustrative sea-level weather. Coordinates are metres. */
(function(root,factory){const api=factory(root);if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherClimate=api;})(globalThis,root=>{
 "use strict";
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
 const terrain=typeof module==="object"&&module.exports?require("./tokie-world-terrain.js"):null;
 const grids=new Map(),CELL=25000,EARTH_DEG=111195;
 function hash(x,z,seed){let h=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^(seed|0);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
 function ground(x,z,p){
  const config=p.terrain;if(!config)return [0,0];
  const key=JSON.stringify(config),w=terrain||root.TokieWorldTerrain;
  let grid=grids.get(key);if(!grid){grid=new Map();grids.set(key,grid);if(grids.size>8)grids.delete(grids.keys().next().value);}
  function at(i,j){const k=i+","+j;let a=grid.get(k);if(!a){const s=w.surface(i*CELL*100,j*CELL*100,config);a=[s.water?0:1,s.height/100];grid.set(k,a);if(grid.size>16384)grid.delete(grid.keys().next().value);}return a;}
  const u=x/CELL,v=z/CELL,i=Math.floor(u),j=Math.floor(v),a=at(i,j),b=at(i+1,j),c=at(i,j+1),d=at(i+1,j+1);
  return [0,1].map(k=>mix(mix(a[k],b[k],u-i),mix(c[k],d[k],u-i),v-j));
 }
 function context(p,seconds=0,terrainConfig=undefined){
  const w=terrain||root.TokieWorldTerrain;
  const date=Date.parse((p.skyDate||"2000-03-20")+"T00:00:00Z"),d=new Date((Number.isFinite(date)?date:0)+seconds*1000);
  const day=(d-Date.UTC(d.getUTCFullYear(),0,1))/86400000;
  const config=terrainConfig===null?null:w.settings(terrainConfig??{seed:p.skyWeatherSeed??42,worldScale:5000000,worldPlateSize:2000000,worldTectonics:true});
  return {terrain:config,latitude:p.skyLatitude??0,day,landSea:p.skyWeatherLandSea!==false,
   latitudePressure:p.skyWeatherLatitudePressure!==false,mountains:p.skyWeatherMountains!==false};
 }
 function latitudeAt(z,g){return clamp(g.latitude-z/EARTH_DEG,-89.9,89.9);}
 function latitudeBelt(lat){return .42*Math.cos((Math.abs(lat)*Math.PI/180-30*Math.PI/180)*6);}
 function conditions(x,z,p){
  const g=p.climate,lat=latitudeAt(z,g),day=g.day;
  const season=Math.cos(2*Math.PI*(day-172)/365.2422)*Math.sin(lat*Math.PI/180);
  const [land,elevation]=ground(x,z,g);
  const baseline=29.5-.12*Math.abs(lat)-.0045*lat*lat;
  const oceanTemp=baseline+3.5*season;
  const landTemp=baseline+16*season-.0065*elevation;
  return {latitude:lat,land,elevation,season,oceanTemp,temperature:mix(oceanTemp,landTemp,land)};
 }
 function anomaly(x,z,p){
  const g=p.climate,c=conditions(x,z,p);
  // Broad circulation belts and seasonal land/sea contrast, in units of pressureVariation.
  const belt=latitudeBelt(c.latitude);
  const thermal=g.landSea?-.055*c.land*(c.temperature-c.oceanTemp):0;
  let mountain=0;
  if(g.mountains){const up=ground(x-50000,z,g)[1],down=ground(x+50000,z,g)[1];mountain=clamp((up-down)/2500,-.25,.25);}
  return (g.latitudePressure?belt:0)+thermal+mountain;
 }
 return Object.freeze({hash,context,ground,latitudeAt,latitudeBelt,conditions,anomaly});
});
