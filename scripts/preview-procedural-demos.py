"""Render procedural examples with Chromium and check fixed-frame initialization."""
import base64
import json
import os
from pathlib import Path
import sys
from urllib.parse import unquote

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
import render_browser as browser

dest = Path(sys.argv[1]).resolve()
files = sorted(dest.glob("*.tkie"))
if not files:
    raise SystemExit("Generate .tkie files first")
origin = "http://127.0.0.1:8765/"


def route_static(route):
    if not route.request.url.startswith(origin):
        route.abort()
        return
    path = browser.local_static(unquote(route.request.url[len(origin):].split("?", 1)[0]))
    if path is None:
        route.abort()
        return
    route.fulfill(path=str(path), content_type="application/javascript" if path.suffix in (".js", ".mjs") else None)


sheet = Image.new("RGB", (960, ((len(files) + 1) // 2) * 294), "#20242b")
labels = ImageDraw.Draw(sheet)
animation = [Image.new("RGB", (640, ((len(files) + 1) // 2) * 204), "#20242b") for _ in range(16)] if "--animate" in sys.argv else []
with sync_playwright() as pw:
    chrome = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
    try:
        for i, file in enumerate(files):
            doc = json.loads(file.read_text(encoding="utf-8"))
            page = chrome.new_page(viewport={"width": 640, "height": 360}, service_workers="block")
            page.context.route("**/*", route_static)
            page.goto(browser.render_url("v6"), wait_until="load")
            result = page.evaluate("""async doc => {
              await TokieOfflineFrames.init(doc,1280,720);
              await TokieOfflineFrames.frameAt(0.5);
              const p=doc.items[0].particle,c=document.createElement('canvas');
              c.width=640;c.height=360;const ctx=c.getContext('2d');
              ctx.fillStyle='#171c24';ctx.fillRect(0,0,640,360);
              const layer=document.createElement('canvas');layer.width=640;layer.height=360;
              TokieProcedural.draw(layer.getContext('2d'),p,0.5,640,360,1280,720);
              ctx.drawImage(layer,0,0);
              const first=c.toDataURL('image/png');
              TokieProcedural.draw(layer.getContext('2d'),p,1.5,640,360,1280,720);
              return {png:first,changed:layer.toDataURL()!==(()=>{TokieProcedural.draw(layer.getContext('2d'),p,0.5,640,360,1280,720);return layer.toDataURL();})()};
            }""", doc)
            png = base64.b64decode(result["png"].split(",", 1)[1])
            out = dest / (file.stem + ".png")
            out.write_bytes(png)
            if not result["changed"] and "--allow-static" not in sys.argv:
                raise RuntimeError(f"No time variation: {file.name}")
            with Image.open(out) as image:
                image = image.convert("RGB").resize((472, 266))
                x, y = (i % 2) * 480 + 4, (i // 2) * 294 + 4
                sheet.paste(image, (x, y))
                labels.text((x + 5, y + 268), file.stem, fill="white")
            if animation:
                frames = page.evaluate("""p => {
                  const c=document.createElement('canvas');c.width=320;c.height=180;
                  const ctx=c.getContext('2d'),base=document.createElement('canvas');base.width=320;base.height=180;
                  const b=base.getContext('2d'),out=[];
                  for(let i=0;i<16;i++){
                    TokieProcedural.draw(ctx,p,i/8,320,180,1280,720);
                    b.fillStyle='#171c24';b.fillRect(0,0,320,180);b.drawImage(c,0,0);
                    out.push(base.toDataURL('image/png').split(',')[1]);
                  }
                  return out;
                }""", doc["items"][0]["particle"])
                import io
                for frame, encoded in zip(animation, frames):
                    with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
                        frame.paste(image.convert("RGB"), ((i % 2)*320, (i//2)*204))
                    ImageDraw.Draw(frame).text(((i % 2)*320+5, (i//2)*204+183), file.stem, fill="white")
            page.close()
    finally:
        chrome.close()
sheet.save(dest / "contact-sheet.png")
if animation:
    animation[0].save(dest / "animation-preview.gif", save_all=True, append_images=animation[1:], duration=125, loop=0)
print(f"Verified {len(files)} scenes: {dest}")
