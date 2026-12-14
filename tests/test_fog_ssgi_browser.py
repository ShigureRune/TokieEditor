"""Real browser canvas and experimental SSGI rendering checks."""
import os
import shutil
import sys
import unittest
from pathlib import Path
from importlib.util import find_spec

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser as browser

class FogSSGIBrowserTests(unittest.TestCase):
    def test_bounded_fog_canvas_pixels_and_legacy_exclusion(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium fog integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                page.set_content("<canvas id='fog'></canvas>")
                for name in ("environment-particles.js","tokie-lights.js","tokie-light-render.js","tokie-camera.js","tokie-volume-fog.js"):
                    page.add_script_tag(content=(ROOT/"engine"/name).read_text(encoding="utf-8"))
                values=page.evaluate("""()=>{
                    const canvas=document.querySelector('#fog'),clip={kind:'particle',id:1,layer:1,start:0,length:5};
                    const row=TokieLightRender.fogEffectRow(clip,EnvironmentParticles.normalize({type:'fog',fogWidth:800,fogHeight:800,fogNoise:100,fogEdge:0,fogDensity:300}),1);
                    TokieVolumeFog.paint(canvas,[row],()=>TokieCamera.defaultItem(),1920,1080);
                    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
                    const alpha=Array.from(pixels).filter((_,i)=>i%4===3);
                    const old={item:TokieLights.create('fog')},modern={item:TokieLights.createNew('fog')};
                    return {outside:alpha[0],max:Math.max(...alpha),unique:new Set(alpha).size,
                            legacy:TokieLightRender.legacyFogAppearance([old]).alpha,
                            modern:TokieLightRender.legacyFogAppearance([modern,row]).alpha,
                            mode:modern.item.props.fogMode};
                }""")
                self.assertEqual(values["outside"],0,values)
                self.assertGreater(values["max"],20,values)
                self.assertGreater(values["unique"],5,values)
                self.assertGreater(values["legacy"],0,values)
                self.assertEqual(values["modern"],0,values)
                self.assertEqual(values["mode"],"volume")
            finally:
                instance.close()

    def test_ssgi_shader_three_light_types(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium SSGI integration")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            url=route.request.url
            if not url.startswith(prefix):
                route.abort()
                return
            rel=url[len(prefix):].split("?",1)[0]
            path=ROOT/"tests"/"ssgi-webgl-smoke.html" if rel=="tests/ssgi-webgl-smoke.html" else browser.local_static(rel)
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                page.route("**/*",route_static)
                page.goto(prefix+"tests/ssgi-webgl-smoke.html",wait_until="load")
                page.wait_for_function("document.querySelector('#result').textContent!=='Running...'",timeout=30000)
                result=page.locator("#result").inner_text()
                self.assertNotIn("FAIL / UNAVAILABLE",result)
                for light in ("directional","point","spot"):
                    self.assertIn(light+": render OK",result)
                self.assertFalse(errors,errors)
            finally:
                instance.close()
