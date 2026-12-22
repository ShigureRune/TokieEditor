const test=require("node:test"),assert=require("node:assert/strict"),lights=require("../engine/tokie-lights.js");
test("cloud sky stores settings without emitting light",()=>{
 const cloud=lights.createSky("cloud",{skyCloudSeed:123,skyCloudDensity:80});
 assert.equal(lights.skyType(cloud),"cloud");assert.equal(cloud.props.intensity,0);
 const restored=lights.create(cloud.lightType,JSON.parse(JSON.stringify(cloud.props)));
 assert.equal(restored.props.skyCloudSeed,123);assert.equal(restored.props.skyCloudDensity,80);
 assert.throws(()=>lights.createSky("cloud",{skyCloudSeed:1.5}));
 assert.throws(()=>lights.createSky("cloud",{skyCloudDensity:101}));
 assert.ok(lights.keyFields("ambient").includes("skyCloudDensity"));
 assert.ok(!lights.keyFields("ambient").includes("skyCloudSeed"));
});
