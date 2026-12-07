"use strict";
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");

function run(source, assert) {
 const extract=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
 const code=extract("  function invalidateSearch(","  for (const key of [\"PatternColors\"")+
   extract("  function currentRule()","  function applyRule(");
 return Function("assert",code+"\n"+String.raw`
 const nodes=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"old",replaceChildren(){this.textContent="";}});return nodes.get(id);};
 let results=[{}], eventResults=[[{id:1}]], patternMatches=[[{id:2}]], currentCandidate={candidate:eventResults[0][0]};
 let previewCleared=0,aborted=0,reset=0,stats=0;
 let frameJob={abort(){aborted++;}};
 function clearPreview(){previewCleared++;currentCandidate=null;}
 function resetHighlights(){reset++;el("HighlightSave").disabled=true;}
 function renderStatistics(){stats++;}
 let draft={mode:"all"},invalid=false;
 function readRule(){if(invalid)throw Error("invalid");return draft;}
 let passed=0;
 const check=(a,b)=>{assert.deepEqual(a,b);passed++;};
 invalidateSearch("events","再検索");
 check(eventResults,[]);check(patternMatches.length,1);
 check(currentCandidate,null);check(previewCleared,1);check(aborted,1);
 check(el("Events").textContent,"再検索");check(el("HighlightSave").disabled,true);check(reset,1);check(stats,1);
 currentCandidate={candidate:patternMatches[0][0]};
 invalidateSearch("events");
 check(currentCandidate.candidate.id,2);
 invalidateSearch("patterns","再検索");
 check(patternMatches,[]);check(currentCandidate,null);check(previewCleared,2);
 check(el("Patterns").textContent,"再検索");check(stats,3);
 check(currentRule(),{mode:"all"});draft={mode:"sequence"};check(currentRule(),draft);invalid=true;check(currentRule(),null);
 results=[];frameJob=null;invalidateSearch("events","再検索");check(el("Events").textContent,"");
 return passed;
 `)(assert);
}

console.log(run(fs.readFileSync(path.join(__dirname,"../engine/assist/panel.js"),"utf8"),assert)+" search state regression assertions passed.");
