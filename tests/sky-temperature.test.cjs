const test=require('node:test'),assert=require('node:assert/strict'),lights=require('../engine/tokie-lights.js');

test('temperature is an independent, non-lighting sky setting',()=>{
 const t=lights.createSky('temperature',{skyTemperature:-12.5});
 assert.equal(lights.skyType(t),'temperature');
 assert.equal(t.props.intensity,0);
 assert.equal(lights.create(t.lightType,JSON.parse(JSON.stringify(t.props))).props.skyTemperature,-12.5);
 assert.equal(lights.reset(t).props.skyTemperature,20);
 assert.throws(()=>lights.createSky('temperature',{skyTemperature:101}));
 assert.throws(()=>lights.createSky('temperature',{skyTemperature:'20'}));
 const keyed=lights.putKey(t,{time:2,field:'skyTemperature',value:7.5,ease:'linear'});
 assert.equal(lights.sample(keyed,2).props.skyTemperature,7.5);
});
