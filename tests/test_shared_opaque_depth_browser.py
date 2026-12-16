"""Optional real Chromium depth-prepass pixel regression."""
import os
import shutil
import unittest
from pathlib import Path
from urllib.parse import unquote
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class SharedOpaqueDepthTests(unittest.TestCase):
    def test_independent_color_passes_keep_occlusion_and_cutout(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium pixel test")
        prefix = "http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort()
                return
            path = browser.local_static(unquote(route.request.url[len(prefix):].split("?", 1)[0]))
            if path is None:
                route.abort()
            else:
                route.fulfill(path=str(path), headers={"Cache-Control": "no-store"})
        with sync_playwright() as pw:
            executable = None if Path(pw.chromium.executable_path).is_file() else shutil.which("chromium")
            try:
                chromium = pw.chromium.launch(headless=True, executable_path=executable, args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                    raise
                self.skipTest(str(error))
            try:
                page = chromium.new_page(service_workers="block")
                page.context.route("**/*", route_static)
                page.goto(prefix, wait_until="load")
                result = page.evaluate("""async () => {
                    const T=await import('three');
                    const surface=TokieRendererCore.create(T,()=>{});
                    const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
                    camera.position.z=3;camera.updateMatrixWorld(true);
                    const scene=new T.Scene(),depth=new T.Scene();
                    const geometry=new T.PlaneGeometry(2,2);
                    const backMaterial=new T.MeshBasicMaterial({color:0xff0000});
                    const back=new T.Mesh(geometry,backMaterial);scene.add(back);
                    const tex=new T.DataTexture(new Uint8Array([255,255,255,255,255,255,255,0]),2,1,T.RGBAFormat);
                    tex.needsUpdate=true;tex.magFilter=T.NearestFilter;tex.minFilter=T.NearestFilter;
                    const frontMaterial=new T.MeshBasicMaterial({color:0x00ff00,map:tex,alphaTest:.5});
                    const front=new T.Mesh(geometry,frontMaterial);front.position.z=1;depth.add(front);
                    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
                    const ctx=canvas.getContext('2d');
                    const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
                    const capture=()=>{ctx.clearRect(0,0,64,64);ctx.drawImage(surface.canvas,0,0);};
                    try{
                        const ok=surface.renderWithOpaqueDepth(scene,depth,camera,64,64);
                        capture();const blocked=pixel(16,32),hole=pixel(48,32),restored=frontMaterial.colorWrite;
                        surface.render(scene,camera,64,64);capture();const next=pixel(16,32);
                        // The alpha receiver must respect opaque holes behind
                        // the front plane, and blend when moved in front.
                        backMaterial.transparent=true;backMaterial.opacity=.5;backMaterial.depthWrite=false;
                        backMaterial.needsUpdate=true;
                        surface.renderWithOpaqueDepth(scene,depth,camera,64,64);capture();
                        const softBlocked=pixel(16,32),softHole=pixel(48,32);
                        back.position.z=2;
                        surface.renderWithOpaqueDepth(scene,depth,camera,64,64);capture();
                        const softFront=pixel(16,32);
                        return {ok,blocked,hole,restored,next,softBlocked,softHole,softFront};
                    }finally{
                        surface.dispose();geometry.dispose();backMaterial.dispose();frontMaterial.dispose();tex.dispose();
                    }
                }""")
                self.assertTrue(result["ok"], result)
                self.assertEqual(result["blocked"], [0, 0, 0, 0], result)
                self.assertEqual(result["hole"], [255, 0, 0, 255], result)
                self.assertTrue(result["restored"], result)
                self.assertEqual(result["next"], [255, 0, 0, 255], result)
                self.assertEqual(result["softBlocked"], [0, 0, 0, 0], result)
                for name in ("softHole", "softFront"):
                    self.assertGreaterEqual(result[name][0], 250, result)
                    self.assertEqual(result[name][1:3], [0, 0], result)
                    self.assertTrue(126 <= result[name][3] <= 129, result)
            finally:
                chromium.close()
