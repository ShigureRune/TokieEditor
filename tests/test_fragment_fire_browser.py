"""Fixed-frame Chromium regression for fragment fire on a V6 caption."""
import os, shutil, sys, unittest
from pathlib import Path
from urllib.parse import unquote
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import render_browser as browser

class FragmentFireBrowserTests(unittest.TestCase):
    def test_caption_fixed_frame_fire(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST')=='1': raise
            self.skipTest('Playwright unavailable')
        prefix='http://tokie.test/TokieEditor/'
        def route_static(route):
            if not route.request.url.startswith(prefix): route.abort(); return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split('?',1)[0]))
            if path is None: route.abort(); return
            if path.name=='index.html':
                html=path.read_text(encoding='utf-8'); marker='setupOfflineFrames();\nsetupPerformance();'
                assert html.count(marker)==1
                bridge='globalThis.fireTest={apply:s=>applyCodeText(s,false),items:()=>clips,status:()=>by("codeStatus").textContent};\n'
                route.fulfill(content_type='text/html; charset=utf-8',body=html.replace(marker,bridge+marker))
            else: route.fulfill(path=str(path),headers={'Cache-Control':'no-store'})
        with sync_playwright() as pw:
            executable=shutil.which('chromium') if not Path(pw.chromium.executable_path).is_file() else None
            try: chrome=pw.chromium.launch(headless=True,executable_path=executable,args=['--enable-unsafe-swiftshader'])
            except Exception as e:
                if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST')=='1': raise
                self.skipTest(str(e))
            try:
                page=chrome.new_page(service_workers='block');page.context.route('**/*',route_static)
                page.goto(prefix+'?caption3dv6=1',wait_until='load')
                page.wait_for_function('window.TokieModelPreview && typeof TokieVisualFilters!=="undefined"')
                result=page.evaluate('''async()=>{
                  await document.fonts.ready;
                  const added=fireTest.apply(JSON.stringify([{add:[{text:'炎の字幕',start:0,length:2,layer:40,material:{text3D:true}}]}]));
                  const item=fireTest.items().find(c=>c.text==='炎の字幕');if(!added||!item)throw Error('JSON add: '+fireTest.status());
                  const command=value=>JSON.stringify([{match:{id:item.id},set:{effects:{meshShatter:{fragmentFire:value,fireSize:3,fireStrength:1}}}}]);
                  if(!fireTest.apply(command(1))||item.workspaceEffects?.meshShatter?.fragmentFire!==1)throw Error('JSON apply: '+fireTest.status());
                  if(fireTest.apply(command(2))||item.workspaceEffects?.meshShatter?.fragmentFire!==1)throw Error('invalid JSON was accepted');
                  const host=document.createElement('div');document.body.append(host);
                  const errors=[],r=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,e)=>errors.push(String(e))});
                  const caption={text:'TEST',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]},geometry={extrusionDepth:16,bevelEnabled:false,bevelSize:0,bevelThickness:0,bevelSegments:1};
                  const shatter={count:8,duration:2,spread:30,gravity:0,spin:0,hold:0,seed:1,fragmentFire:0,fireSize:3,fireStrength:1};
                  const row={id:1,kind:'caption3d',caption,captionKey:JSON.stringify(caption),geometry,geometryKey:JSON.stringify(geometry),captionTime:0,shatter,shatterTime:1,pose:TokieCamera.legacyPoseToWorld({x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1}),rig:TokieCamera.defaultItem(),opacity:1,lights:[],exposure:[],pbr:TokieMaterials.preset('gold'),order:1};
                  const draw=x=>r.draw([x],320,180,{temporal:'fixed'});
                  const read=()=>{const s=r.captureSingleSurface(1);if(!s)throw Error('capture unavailable '+errors.join(','));return Array.from(s.surface.getContext('2d').getImageData(0,0,s.surface.width,s.surface.height).data)};
                  try{draw(row);await r.settle();draw(row);const off=read();const on={...row,shatter:{...shatter,fragmentFire:1}};draw(on);const first=read();draw(row);draw(on);const second=read();return {changed:first.some((v,i)=>v!==off[i]),repeat:first.every((v,i)=>v===second[i]),errors};}
                  finally{r.clear();host.remove();}
                }''')
                self.assertTrue(result['changed'],result);self.assertTrue(result['repeat'],result);self.assertFalse(result['errors'],result)
            finally: chrome.close()
