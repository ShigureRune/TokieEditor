"""Tokie offline renderer v0.23.3: planar rendering and static effects; no network or shell."""
import argparse
import copy
import os
import json
import math
import shutil
import subprocess
from win_process import hidden_run, hidden_popen
import tempfile
from pathlib import Path
from render_options import codec_options, range_options, frame_range, add_cli_options
from motion_render import intervals, expression, max_scale
from effects_render import validate as validate_effects, audio_filters, VISUAL
from ffmpeg_compat import filter_complex_file_args, filter_complex_file_mode

def number(v, lo, hi, label):
    if type(v) not in (int, float) or not math.isfinite(v) or not lo <= v <= hi:
        raise ValueError(label)
    return v

def f(v):
    return format(v, ".9f").rstrip("0").rstrip(".") or "0"

def decode_planar_project(doc):
    # FFmpeg supports ordinary and segmented tracks only; advanced tracks still
    # use Chromium. Reflect explicit values before the existing renderer validation.
    if "planarCoordinates" not in doc:
        return doc
    if doc["planarCoordinates"] != "y-up" or doc.get("initialProjection") not in ("orthographic", "perspective"):
        raise ValueError("invalid planar coordinates")
    d=copy.deepcopy(doc)
    d.pop("planarCoordinates")
    def flip(v):
        if type(v) not in (int,float) or not math.isfinite(v):
            raise ValueError("invalid coordinate")
        return -v if v else 0
    for item in d["items"]:
        props=item["props"]
        tracks=item.get("animation",{})
        for key in ("y","rotationX","rotation"):
            if key in props:props[key]=flip(props[key])
            if key not in tracks:continue
            track=tracks[key]
            if not isinstance(track,dict):raise ValueError("invalid animation")
            if track.get("easing")=="segments":
                track["start"]=flip(track["start"])
                for seg in track["segments"]:seg["value"]=flip(seg["value"])
            elif track.get("easing") in ("formula","wave","random","repeat","velocityBezier"):
                raise ValueError("advanced animation requires Chromium browser renderer")
            else:
                if not isinstance(track.get("values"),list):raise ValueError("invalid animation values")
                track["values"]=[flip(v) for v in track["values"]]
        for group in item.get("groupPath",[]):
            for key in ("y","rotation"):
                if key in group:group[key]=flip(group[key])
    return d

def load_project(doc, root, width=None, height=None, fps=None):
    if any(c.get("kind")=="screen" for c in doc.get("items",[])):raise ValueError("screen requires Chromium browser renderer")
    if any(c.get("kind") in ("microphone","speaker") for c in doc.get("items",[])):
        raise ValueError("audio devices require Chromium browser renderer")
    if any(c.get("kind")=="compression" for c in doc.get("items",[])):raise ValueError("compression requires Chromium browser renderer")
    if any(c.get("kind")=="model" for c in doc.get("items",[])):raise ValueError("GLB rendering is not implemented")
    if doc.get("renderOrderMode","legacy") != "legacy":raise ValueError("render order policy requires Chromium browser renderer")
    if any(isinstance(c.get("material"),dict) and c["material"].get("media3D") is True for c in doc.get("items",[]) if isinstance(c,dict)):
        raise ValueError("textured solid media requires Chromium browser renderer")
    doc=decode_planar_project(doc)
    if doc.get("schema") != "tokie-project/1":
        raise ValueError("unsupported project schema")
    if "initialProjection" in doc:
        if doc["initialProjection"] not in ("orthographic", "perspective"):
            raise ValueError("invalid initial projection")
        if any(isinstance(c,dict) and c.get("kind") in ("text","image","video","psd","particle")
               and any(c.get("props",{}).get(k,0)!=0 or k in c.get("animation",{})
                       for k in ("z","rotationX","rotationY")) for c in doc.get("items",[])):
            raise ValueError("orthographic 3D requires Chromium browser renderer" if doc["initialProjection"] == "orthographic" else "perspective 3D requires Chromium browser renderer")
    if "cameraView" in doc or "cameraEffects" in doc:
        raise ValueError("3D view requires Chromium browser renderer")
    if "camera" in doc or "cameraKeys" in doc:
        raise ValueError("independent camera requires Chromium browser renderer")
    pw, ph = (number(doc[k], 2, 4096, k) for k in ("width", "height"))
    w, h = pw if width is None else width, ph if height is None else height
    if any(type(x) is not int or not 2 <= x <= 4096 or x % 2 for x in (w,h)) or w*ph != h*pw:
        raise ValueError("output must have even dimensions and project aspect ratio")
    source_rate = number(doc["fps"], 1, 240, "project FPS")
    rate = number(fps if fps is not None else source_rate, 1, 120, "FPS")
    assets, seen, items = {}, set(), []
    if len(doc["assets"]) > 1000 or len(doc["items"]) > 100:
        raise ValueError("renderer limit: 100 items / 1000 assets")
    root = root.resolve()
    for a in doc["assets"]:
        name = a["name"]
        if type(a["id"]) is not int or a["id"] in seen or not isinstance(name,str) or not name or "/" in name or "\\" in name or name in (".",".."):
            raise ValueError("invalid asset")
        seen.add(a["id"])
        path = (root/name).resolve()
        if path.parent != root:
            raise ValueError("asset outside media directory")
        assets[a["id"]] = (a["kind"], path)
    end = 0
    for c in doc["items"]:
        cid, k, p = c["id"], c["kind"], c["props"]
        if type(cid) is not int or cid in seen:
            raise ValueError("duplicate or invalid id")
        seen.add(cid)
        start = number(c["start"],0,14400,"start")
        length = number(c["length"],1/240,14400,"length")
        end = max(end,start+length)
        if end > 14400:
            raise ValueError("duration exceeds limit")
        number(c["layer"],0,511,"layer")
        if p.get("visible",True) is False:
            continue
        if c.get("material") is not None:raise ValueError("material requires Chromium browser renderer")
        if c.get("portrait"):raise ValueError("portrait requires Chromium browser renderer")
        if k not in ("text","video","image","audio") or c.get("groupPath"):
            raise ValueError(f"#{cid}: unsupported kind or group")
        if p.get("pan",0)!=0:
            raise ValueError(f"#{cid}: pan unsupported")
        if k == "text" and (p.get("wrap") or p.get("italic") or p.get("underline") or p.get("strike") or p.get("letterSpacing",0)!=0 or p.get("lineHeight",100)!=100 or p.get("basePoint","CenterCenter")!="CenterCenter" or p.get("align","center")!="center"):
            raise ValueError(f"#{cid}: unsupported subtitle formatting")
        v = dict(c)
        try:v["effects"]=validate_effects(c.get("effects",{}),k)
        except ValueError as exc:raise ValueError(f"#{cid}: {exc}") from exc
        for key,lo,hi,d in [("x",-1000000000000,1000000000000,0),("y",-1000000000000,1000000000000,400 if k=="text" else 0),("z",-1000000000000,1000000000000,0),("rotationX",-1000000000000,1000000000000,0),("rotationY",-1000000000000,1000000000000,0),("rotation",-1000000000000,1000000000000,0),("scale",1,1000,100),("opacity",0,100,100),("volume",0,100,100),("fontSize",8,400,64),("strokeWidth",0,100,0)]:
            v[key]=number(p.get(key,d),lo,hi,key)
        tracks=c.get("animation",{})
        if not isinstance(tracks,dict):raise ValueError(f"#{cid}: invalid animation")
        allowed={"volume"} if k=="audio" else {"x","y","z","rotationX","rotationY","rotation","scale","opacity"}|({"volume"} if k=="video" else set())
        try:
            for key,track in tracks.items():
                if key not in allowed:raise ValueError("unsupported animation field: "+key)
                intervals(track,key)
        except ValueError as exc:
            raise ValueError(f"#{cid}: {exc}") from exc
        v["tracks"]=tracks
        v["motionDuration"]=max(1/source_rate,length-1/source_rate)
        v["muted"]=p.get("muted",False)
        v["fadeIn"]=number(c.get("fadeIn",0),0,length,"fadeIn")
        v["fadeOut"]=number(c.get("fadeOut",0),0,length,"fadeOut")
        if v["fadeIn"]+v["fadeOut"]>length+1e-8:
            raise ValueError(f"#{cid}: overlapping fades unsupported")
        v["offset"]=number(c.get("offset",0),0,1e7,"offset")
        if k!="text":
            asset=assets.get(c.get("asset"))
            if not asset or asset[0]!=k or not asset[1].is_file():
                raise ValueError(f"#{cid}: missing or mismatched media")
            extensions={"image":{".png",".jpg",".jpeg",".webp",".bmp"},"video":{".mp4",".mov",".m4v",".mkv",".webm",".avi"},"audio":{".wav",".mp3",".ogg",".m4a",".aac",".flac",".opus"}}
            if asset[1].suffix.lower() not in extensions[k]:
                raise ValueError(f"#{cid}: unsupported file extension")
            v["path"]=asset[1]
        else:
            if not isinstance(c.get("text"),str) or len(c["text"])>5000 or "\x00" in c["text"]:
                raise ValueError(f"#{cid}: invalid text")
            for key in ("color","strokeColor"):
                val=p.get(key,"#ffffff" if key=="color" else "#000000")
                if len(val)!=7 or val[0]!="#" or any(ch not in "0123456789abcdefABCDEF" for ch in val[1:]):
                    raise ValueError("invalid subtitle color")
                v[key]=val
        scale_max=max_scale(tracks["scale"]) if "scale" in tracks else v["scale"]
        if k!="audio" and (w*scale_max/100>8192 or h*scale_max/100>8192):
            raise ValueError(f"#{cid}: scaled canvas too large")
        items.append(v)
    if end<=0:
        raise ValueError("empty project")
    return w,h,rate,math.ceil(end*rate-1e-8)/rate,w/pw,sorted(items,key=lambda c:(c["layer"],c["id"]))

def subtitle_png(c, directory, zoom, font, bold_font):
    from PIL import Image, ImageDraw, ImageFont
    path=bold_font if c["props"].get("bold",True) else font
    if not path:
        raise ValueError("subtitles require --font and/or --bold-font (matching chosen font)")
    size=max(1,round(c["fontSize"]*c["scale"]/100*zoom))
    stroke=round(c["strokeWidth"]*c["scale"]/100*zoom)
    face=ImageFont.truetype(str(path),size)
    canvas=Image.new("RGBA",(1,1))
    draw=ImageDraw.Draw(canvas)
    text=c["text"] or " "
    bbox=draw.multiline_textbbox((0,0),text,font=face,stroke_width=stroke,align="center",spacing=0)
    w,h=max(2,bbox[2]-bbox[0]+2),max(2,bbox[3]-bbox[1]+2)
    if w>8192 or h>8192 or w*h>32000000:
        raise ValueError("subtitle raster too large")
    canvas=Image.new("RGBA",(w,h))
    ImageDraw.Draw(canvas).multiline_text((1-bbox[0],1-bbox[1]),text,font=face,fill=c["color"],stroke_width=stroke,stroke_fill=c["strokeColor"],align="center",spacing=0)
    out=directory/f"text-{c['id']}.png"
    canvas.save(out)
    return out

def has_audio(path):
    result=hidden_run(["ffprobe","-v","error","-protocol_whitelist","file,pipe","-select_streams","a:0","-show_entries","stream=index","-of","csv=p=0",str(path)],check=True,capture_output=True,text=True,timeout=30)
    return bool(result.stdout.strip())

def track_expr(c,key,time):
    track=c["tracks"].get(key)
    return expression(track,key,time,c["motionDuration"]) if track is not None else f(c[key])

def requires_planes(items):
    return any(c["kind"]!="audio" and (VISUAL.intersection(c["effects"]) or any(c[k]!=0 or k in c["tracks"] for k in ("z","rotationX","rotationY","rotation"))) for c in items)

def plan(project, directory, font=None, bold_font=None, spatial_video=None, preflight=False):
    w,h,rate,duration,zoom,items=project
    planes=spatial_video is not None or requires_planes(items)
    if planes and spatial_video is None and not preflight:raise ValueError("3D intermediate required")
    if planes and spatial_video is None:
        from spatial_render import render_planes
        if round(duration*rate)>36000 or w*h>4096*2160:raise ValueError("3D export limits exceeded")
    base=["-i",str(spatial_video)] if spatial_video else ["-f","lavfi","-i",f"color=c=black:s={w}x{h}:r={f(rate)}:d={f(duration)}"]
    args=["ffmpeg","-hide_banner","-nostdin","-v","error","-filter_complex_threads","1",*base,"-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
    graph=["[0:v]format=rgba[base0]",f"[1:a]atrim=duration={f(duration)},asetpts=PTS-STARTPTS[a0]"]
    idx=2; last="base0"; audio=["a0"]
    for n,c in enumerate(items):
        k=c["kind"]; start=c["start"]; length=c["length"]; end=start+length
        if planes and k in ("image","text"):
            if preflight and k=="text":subtitle_png({**c,"scale":100},directory,zoom,font,bold_font)
            continue
        if k=="text":
            dynamic="scale" in c["tracks"]
            path=subtitle_png({**c,"scale":100} if dynamic else c,directory,zoom,font,bold_font)
            if dynamic:
                from PIL import Image
                with Image.open(path) as im:
                    factor=max_scale(c["tracks"]["scale"])/100
                    if im.width*factor>8192 or im.height*factor>8192 or im.width*im.height*factor**2>32000000:raise ValueError("animated subtitle raster too large")
        else:
            path=c["path"]
        if k in ("image","text"):
            args+=["-loop","1","-framerate",f(rate),"-t",f(length),"-protocol_whitelist","file,pipe","-i",str(path)]
        else:
            args+=["-ss",f(c["offset"]),"-t",f(length),"-protocol_whitelist","file,pipe","-i",str(path)]
        if k!="audio" and not planes:
            filters=[f"fps={f(rate)}",f"trim=duration={f(length)}","setpts=PTS-STARTPTS","format=rgba"]
            # Apply per-frame opacity while the source dimensions are stable.
            # FFmpeg 9 rejects GEQ reinitialization when animated scale changes
            # frame dimensions downstream of the filter.
            if "opacity" in c["tracks"]:
                opacity=track_expr(c,"opacity","T")
                filters += ["format=gbrap",f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*{opacity}/100'","format=rgba"]
            elif c["opacity"]!=100:
                filters += [f"colorchannelmixer=aa={f(c['opacity']/100)}"]
            if "scale" in c["tracks"]:
                scale=track_expr(c,"scale","t")
                a,b=("iw","ih") if k=="text" else (str(w),str(h))
                fit="" if k=="text" else ":force_original_aspect_ratio=decrease"
                filters += [f"scale=w='max(2,round({a}*{scale}/100))':h='max(2,round({b}*{scale}/100))':eval=frame"+fit,"setsar=1"]
            elif k!="text":
                sw=max(2,round(w*c["scale"]/100));sh=max(2,round(h*c["scale"]/100))
                filters+=[f"scale={sw}:{sh}:force_original_aspect_ratio=decrease","setsar=1"]
            for key,typ,at in [("fadeIn","in",0),("fadeOut","out",length-c["fadeOut"])]:
                if c[key]:
                    filters += [f"fade=t={typ}:st={f(at)}:d={f(c[key])}:alpha=1"]
            filters += [f"setpts=PTS+{f(start)}/TB"]
            graph.append(f"[{idx}:v]"+",".join(filters)+f"[v{n}]")
            local=f"t-{f(start)}"
            x=f"{f(w/2)}+{f(zoom)}*{track_expr(c,'x',local)}";y=f"{f(h/2)}+{f(zoom)}*{track_expr(c,'y',local)}"
            graph.append(f"[{last}][v{n}]overlay=x='{x}-overlay_w/2':y='{y}-overlay_h/2':eval=frame:enable='gte(t,{f(start)})*lt(t,{f(end)})':eof_action=pass:repeatlast=0:format=auto[base{n+1}]")
            last=f"base{n+1}"
        audio_available = has_audio(path) if k in ("audio","video") else False
        if k=="audio" and not audio_available:
            raise ValueError(f"#{c['id']}: audio stream missing")
        if k in ("audio","video") and not c["muted"] and (c["volume"]>0 or "volume" in c["tracks"]) and audio_available:
            af=[f"atrim=duration={f(length)}","asetpts=PTS-STARTPTS","aformat=sample_rates=48000:channel_layouts=stereo",*audio_filters(c["effects"]),f"volume='{track_expr(c,'volume','t')}/100':eval=frame"]
            if c["fadeIn"]:
                af+=[f"afade=t=in:st=0:d={f(c['fadeIn'])}"]
            if c["fadeOut"]:
                af+=[f"afade=t=out:st={f(length-c['fadeOut'])}:d={f(c['fadeOut'])}"]
            if k=="video":
                # Preview plays only the highest active image/video's audio.
                for above in items[n+1:]:
                    if above["kind"] not in ("image","video"):continue
                    lo=max(start,above["start"]);hi=min(end,above["start"]+above["length"])
                    if hi>lo:
                        af+=[f"volume=0:enable='gte(t,{f(lo-start)})*lt(t,{f(hi-start)})'"]
            af += [f"adelay={round(start*48000)}S:all=1"]
            graph.append(f"[{idx}:a]"+",".join(af)+f"[a{n+1}]")
            audio.append(f"a{n+1}")
        idx+=1
    graph.append(f"[{last}]format=yuv420p[vout]")
    graph.append("".join(f"[{a}]" for a in audio)+f"amix=inputs={len(audio)}:duration=first:normalize=0,atrim=duration={f(duration)}[aout]")
    graph_text=";".join(graph)
    if len(graph_text)>2_000_000:raise ValueError("animation filter graph too large")
    script=directory/"filters.txt"
    script.write_text(graph_text,encoding="utf-8")
    args += ["-filter_complex_script",str(script),"-map","[vout]","-map","[aout]","-t",f(duration)]
    return filter_complex_file_args(args,script,filter_complex_file_mode())

def render(project, output, font=None, bold_font=None, quality="standard", start=None, end=None):
    output=output.resolve()
    if output.exists() or output.suffix.lower() not in (".mp4",".webm"):
        raise ValueError("choose a new .mp4 or .webm output")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise ValueError("FFmpeg and ffprobe must be installed")
    codec=codec_options(output.suffix,quality)
    rate,duration=project[2:4]
    frame_range(rate,round(duration*rate),start,end)
    # Stage inside destination directory; never overwrite the user's existing output.
    with tempfile.TemporaryDirectory(prefix="tokie-render-",dir=output.parent) as tmp:
        directory=Path(tmp)
        stage=directory/("video"+output.suffix)
        spatial_video=None
        if requires_planes(project[-1]):
            from spatial_render import render_planes
            spatial_video=render_planes(project,directory,subtitle_png,font,bold_font)
        progress=["-progress","pipe:1","-nostats"] if os.environ.get("TOKIE_RENDER_PROGRESS")=="1" else []
        if progress:print("TOKIE_PHASE encode",flush=True)
        hidden_run(range_options(plan(project,directory,font,bold_font,spatial_video),rate,round(duration*rate),start,end)+codec+progress+["-n",str(stage)],check=True)
        with output.open("xb") as dst, stage.open("rb") as src:
            shutil.copyfileobj(src,dst)
    return output

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("project",type=Path)
    p.add_argument("--media-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--width",type=int);p.add_argument("--height",type=int);p.add_argument("--fps",type=float)
    p.add_argument("--font",type=Path);p.add_argument("--bold-font",type=Path)
    p.add_argument("--check",action="store_true")
    add_cli_options(p)
    a=p.parse_args()
    try:
        if a.project.stat().st_size>32*1024*1024:raise ValueError("project too large")
        doc=json.loads(a.project.read_text(encoding="utf-8-sig"))
        project=load_project(doc,a.media_dir,a.width,a.height,a.fps)
        frame_range(project[2],round(project[3]*project[2]),a.start,a.end)
        if a.check:
            with tempfile.TemporaryDirectory() as d:plan(project,Path(d),a.font,a.bold_font,preflight=True)
            print("preflight OK")
        else:print(render(project,a.output,a.font,a.bold_font,a.quality,a.start,a.end))
    except (ValueError,TypeError,KeyError,OSError,RuntimeError,ImportError,subprocess.SubprocessError) as exc:
        p.exit(1,f"render failed: {exc}\n")

if __name__=="__main__":
    main()
