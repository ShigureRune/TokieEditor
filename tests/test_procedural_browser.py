import os
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class ProceduralBrowserTests(unittest.TestCase):
    def test_shader_render_and_item_roundtrip(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")
        prefix = "http://tokie.test/TokieEditor/"

        def route_static(route):
            offline = "http://127.0.0.1:8765/"
            base = offline if route.request.url.startswith(offline) else prefix
            if not route.request.url.startswith(base):
                route.abort()
                return
            path = browser.local_static(unquote(route.request.url[len(base):].split("?", 1)[0]))
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path), content_type="application/javascript" if path.suffix in (".js", ".mjs") else None)

        with sync_playwright() as pw:
            options = {"headless": True, "args": ["--enable-unsafe-swiftshader"]}
            if not Path(pw.chromium.executable_path).is_file() and sys.platform == "win32":
                edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
                if edge.is_file():
                    options["executable_path"] = str(edge)
            chromium = pw.chromium.launch(**options)
            try:
                page = chromium.new_page(service_workers="block")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.context.route("**/*", route_static)
                page.goto(prefix, wait_until="load")
                page.get_by_role("button", name="プロシージャルアイテムを追加").click()
                result = page.evaluate("""() => {
                  const c=document.createElement('canvas');c.width=c.height=64;
                  const ctx=c.getContext('2d'),p=TokieProcedural.normalize({mode:'2d',width:64,height:64});
                  const pixels=()=>Array.from(ctx.getImageData(0,0,64,64).data);
                  TokieProcedural.draw(ctx,p,0,64,64);const a=pixels();
                  TokieProcedural.draw(ctx,p,0,64,64);const b=pixels();
                  TokieProcedural.draw(ctx,{...p,mode:'3d'},0,64,64);const d=pixels();
                  TokieProcedural.draw(ctx,{...p,mode:'3d',clipEnabled:true,clipAxis:'x'},0,64,64);const cut=pixels();
                  const round=EnvironmentParticles.normalize(JSON.parse(JSON.stringify(p)));
                  return {same:JSON.stringify(a)===JSON.stringify(b), opaque:a.some((v,i)=>i%4===3&&v>0),
                    sphere:d.some((v,i)=>i%4===3&&v>0), transparent:d[3]===0, round:round.source===p.source,
                    cut:JSON.stringify(d)!==JSON.stringify(cut),
                    ui:!!document.querySelector('[data-proc="source"]') && !document.querySelector('[data-proc="source"]').closest('details').hidden};
                }""")
                self.assertTrue(all(result.values()), (result, errors))
                page.goto(browser.render_url("v6"), wait_until="load")
                page.wait_for_function("typeof TokieOfflineFrames !== 'undefined'")
                fixed = page.evaluate("""async () => {
                  const doc={schema:'tokie-project/1',name:'Procedural',fps:24,width:320,height:180,
                    layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{
                    id:1,kind:'particle',name:'Procedural',text:'Procedural',asset:null,start:0,length:1,
                    offset:0,fadeIn:0,fadeOut:0,layer:0,props:{},animation:{},effects:{},
                    particle:{type:'procedural',mode:'3d',width:320,height:180,clipEnabled:true,clipAxis:'x',clipSpeed:1}}]};
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(.25);
                  const a=document.querySelector('canvas.particlePlane')?.toDataURL();
                  await TokieOfflineFrames.frameAt(.25);
                  return {rendered:!!a,repeat:a===document.querySelector('canvas.particlePlane')?.toDataURL()};
                }""")
                self.assertTrue(all(fixed.values()), fixed)
            finally:
                chromium.close()
