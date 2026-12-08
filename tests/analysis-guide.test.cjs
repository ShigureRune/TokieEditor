const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../ui/workspace.css"),"utf8"),mobile=fs.readFileSync(path.join(__dirname,"../ui/mobile.css"),"utf8");
test("guided analysis retains controls, local source choices and confirmed edits",()=>{
 for(const id of ["analysisHubOpen","analysisHub","pausePicker","pauseAnalyze","pauseApply","pauseUndo","pauseRedo","pauseBack","pauseImport","analysisAsset","analysisFile","analysisRun","analysisResults","analysisZip","analysisPrompt","analysisCopyPrompt","analysisToCode","analysisBack"])assert.equal([...html.matchAll(new RegExp('\\bid="'+id+'"','g'))].length,1,id);
 assert.ok(html.includes("const file=analysisSelectedFile(),wantVideo="));
 assert.ok(html.includes("pauseResult?.source.id!==pauseSource()?.id"));
 assert.ok(html.includes('if(!confirm(plan.cuts.length+'));
 assert.ok(html.includes("PauseAnalysis.plan(clips,rows"));
 assert.ok(html.includes('by("codeOpen").click()'));
 assert.ok(css.includes(".tokieAnalysisChoices"));assert.ok(mobile.includes(".wsPortrait .tokieAnalysisChoices{grid-template-columns:minmax(0,1fr)}"));
});
test("analysis selects only linked local audio/video and respects explicit file choice",()=>{
 const src=html.slice(html.indexOf("function analysisAssetChoices()"),html.indexOf("function analysisSourceInfo()"));
 const good={name:"clip.mp4",type:"video/mp4"},audio={name:"voice.wav",type:""},other={name:"image.png",type:"image/png"},direct={name:"fresh.mov",type:"video/quicktime"};
 const assets=new Map([[1,{file:good,url:"blob:x"}],[2,{file:audio,url:"blob:y"}],[3,{file:other,url:"blob:z"}],[4,{file:good}]]),nodes={analysisAsset:{value:""},analysisFile:{files:[direct]}};
 const {analysisAssetChoices,analysisSelectedFile}=new Function("assets","by",src+";return {analysisAssetChoices,analysisSelectedFile};")(assets,id=>nodes[id]);
 assert.deepEqual(analysisAssetChoices().map(x=>x[0]),[1,2]);assert.equal(analysisSelectedFile(),direct);nodes.analysisAsset.value="2";assert.equal(analysisSelectedFile(),audio);nodes.analysisAsset.value="4";assert.equal(analysisSelectedFile(),undefined);
});

test("scene discovery combines evidence graph, ranked windows and editorial filtering without automatic cuts",()=>{
 for(const id of ["pauseActivityGraph","pauseActivityMode","pauseActivityRows","pauseActivityInfo","pauseEditorialFilter"])assert.equal([...html.matchAll(new RegExp('\\bid="'+id+'"','g'))].length,1,id);
 assert.ok(html.includes("<strong>見どころ・余韻検索</strong>"));
 assert.ok(html.includes("PauseAnalysis.activityWindows(frames,visualSamples,source,subtitle)"));
 assert.ok(html.includes("PauseAnalysis.highlightCandidates(ranked,12,source)"));
 assert.ok(html.includes('r.checked=r.type==="silence"&&PauseAnalysis.canCut(r)'));
 assert.ok(html.includes('if(!confirm(plan.cuts.length+'));
});

test("adaptive analysis reuses sound and keeps editorial guards on continuous samples",()=>{
 assert.ok(html.includes("PauseAnalysis.refineScan(coarse,frames,.25,budget.quarter,true,subtitle)"));
 assert.ok(html.includes("PauseAnalysis.refineScan(medium,frames,frameStep,budget.frame,false,subtitle)"));
 assert.ok(html.includes("PauseAnalysis.visualGuards(coarse,source.start)"));
 assert.ok(html.includes('id="pauseScanInfo"'));assert.ok(html.includes('value="fine"'));
});

test("subtitle score is separate, visible and integrated into candidate refinement",()=>{assert.ok(html.includes('["text","#E99AC8"]'));assert.ok(html.includes('val("text")'));assert.ok(html.includes("PauseAnalysis.subtitleMetric(clips,source,projectHeight,projectWidth,readPauseSubtitle)"));assert.ok(html.includes("function evaluated(c,k,at=position)"));assert.ok(html.includes("evaluated(item,k,at)"));assert.ok(html.includes("PauseAnalysis.adaptiveDetails(combined,frames,source,subtitle)"));});

test("highlight results are scene-ranked with separate frame details and peak seek",()=>{assert.ok(html.includes("見どころ候補（場面別・上位12件）"));assert.ok(html.includes("紫：見どころスコア"));assert.ok(html.includes("jumpPause(bin.peakTime??bin.start)"));assert.ok(html.includes("場面（ピーク値）"));assert.ok(!html.includes("紫：総合（最大値）"));});

test("ranked review windows are bounded and coarse evidence explicitly marked",()=>{assert.ok(html.includes("確認範囲（6〜12秒"));assert.ok(html.includes("概算・"));assert.ok(html.includes("根拠区間"));});

test("chronological mixed mode is independent of top ranked mode and exports suggestions",()=>{assert.ok(html.includes('value="mixed">見どころ＋地味な作業（時間順・15分目安）'));assert.ok(html.includes('mode.value==="mixed"?mixed:'));assert.ok(html.includes('PauseAnalysis.chronologicalCandidates(ranked,source)'));assert.ok(html.includes('mixed:pauseResult.mixed'));assert.ok(html.includes('確認範囲合計'));assert.ok(html.includes('雑談は未判定'));assert.ok(html.includes('if(c.length>7200)'));assert.ok(html.includes('if(source.length>3600)'));});
