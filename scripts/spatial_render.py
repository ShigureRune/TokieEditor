"""CPU planar 3D compositor with the editor's CSS transform order."""
import math
import os
import subprocess
from win_process import hidden_run, hidden_popen
from PIL import Image
from motion_render import intervals, ease, bezier
from effects_render import visual_filter

SPATIAL = ("z", "rotationX", "rotationY")

def spatial(c):
    return any(c.get(k, 0) != 0 or k in c["tracks"] for k in SPATIAL)

def clamp(v, lo, hi):
    return min(hi, max(lo, v))

def sample(c, key, local):
    track = c["tracks"].get(key)
    if track is None:
        return c[key]
    t = clamp(local / c["motionDuration"], 0, 1)
    for start, end, a, b, name, control in intervals(track, key):
        if t <= end:
            u = clamp((t-start)/(end-start), 0, 1)
            q = (1 if u == 1 else 0) if name == "step" else bezier(u, control) if control else ease(name, u)
            value = a + (b-a)*q
            return clamp(value, 1, 1000) if key == "scale" else clamp(value, 0, 100) if key == "opacity" else value
    raise ValueError("invalid animation interval")

def project_matrix(iw, ih, w, h, zoom, values, perspective):
    """Map source pixels to output pixels; CSS Rz*Ry*Rx, then translation."""
    x, y, z, rx, ry, rz, scale = values
    x, y, z = x*zoom, y*zoom, z*zoom
    ax, ay, az = (math.radians(v % 360) for v in (rx,ry,rz))
    cx,sx,cy,sy,cz,sz = math.cos(ax),math.sin(ax),math.cos(ay),math.sin(ay),math.cos(az),math.sin(az)
    s=scale/100
    a=(s*cz*cy,s*sz*cy,-s*sy)
    b=(s*(cz*sy*sx-sz*cx),s*(sz*sy*sx+cz*cx),s*cy*sx)
    focal=max(2000*zoom,2*w)
    den=(-a[2],-b[2],focal-z+a[2]*iw/2+b[2]*ih/2) if perspective else (0.,0.,focal)
    px=(a[0],b[0],x-a[0]*iw/2-b[0]*ih/2)
    py=(a[1],b[1],y-a[1]*iw/2-b[1]*ih/2)
    mat=tuple(tuple(focal*p+center*d for p,d in zip(row,den)) for row,center in ((px,w/2),(py,h/2)))+(den,)
    corners=[]
    for u,v in ((0,0),(iw,0),(iw,ih),(0,ih)):
        d=den[0]*u+den[1]*v+den[2]
        if d<=focal*.001:raise ValueError("3D plane crosses camera near plane; reduce scale or Z")
        corners.append(tuple((row[0]*u+row[1]*v+row[2])/d for row in mat[:2]))
    return mat,corners

def inverse(m):
    a,b,c=m[0];d,e,f=m[1];g,h,i=m[2]
    adj=((e*i-f*h,c*h-b*i,b*f-c*e),(f*g-d*i,a*i-c*g,c*d-a*f),(d*h-e*g,b*g-a*h,a*e-b*d))
    det=a*adj[0][0]+b*adj[1][0]+c*adj[2][0]
    if abs(det)<1e-10*max(1,abs(a),abs(b),abs(d),abs(e))**2*max(1,abs(i)):return None
    return adj

def paint(canvas, source, zoom, values, perspective, opacity):
    if opacity<=0:return
    w,h=canvas.size;iw,ih=source.size
    m,points=project_matrix(iw,ih,w,h,zoom,values,perspective)
    inv=inverse(m)
    if inv is None:return
    x0=max(0,math.floor(min(p[0] for p in points)));y0=max(0,math.floor(min(p[1] for p in points)))
    x1=min(w,math.ceil(max(p[0] for p in points)));y1=min(h,math.ceil(max(p[1] for p in points)))
    if x1<=x0 or y1<=y0:return
    local=[(a,b,c+a*x0+b*y0) for a,b,c in inv]
    norm=local[2][2]
    if abs(norm)<1e-12:raise ValueError("singular perspective raster origin")
    coeff=tuple(v/norm for row in local for v in row)[:8]
    patch=source.transform((x1-x0,y1-y0),Image.Transform.PERSPECTIVE,coeff,Image.Resampling.BICUBIC,fillcolor=(0,0,0,0))
    if opacity<1:patch.putalpha(patch.getchannel("A").point([round(i*opacity) for i in range(256)]))
    canvas.alpha_composite(patch,(x0,y0))

def fitted(source,w,h):
    factor=min(w/source.width,h/source.height)
    return source.resize((max(1,round(source.width*factor)),max(1,round(source.height*factor))),Image.Resampling.BICUBIC)

def terminate(proc):
    if proc.poll() is None:proc.kill()
    if proc.stdin:proc.stdin.close()
    if proc.stdout:proc.stdout.close()
    proc.wait()

class Frames:
    def __init__(self,c,w,h,rate,first):
        self.proc=hidden_popen(["ffmpeg","-v","error","-nostdin","-ss",str(c["offset"]+max(0,first/rate-c["start"])),"-protocol_whitelist","file,pipe","-i",str(c["path"]),"-map","0:v:0","-an","-vf",f"fps={rate},scale={w}:{h}:force_original_aspect_ratio=decrease,format=rgba,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=rgba","-threads","1","-f","rawvideo","-pix_fmt","rgba","pipe:1"],stdout=subprocess.PIPE)
        self.w,self.h=w,h
    def read(self):
        data=self.proc.stdout.read(self.w*self.h*4)
        if len(data)!=self.w*self.h*4:raise ValueError("video ended before clip duration")
        return Image.frombytes("RGBA",(self.w,self.h),data)
    def close(self):terminate(self.proc)

def render_planes(project,directory,subtitle_png,font=None,bold_font=None):
    w,h,rate,duration,zoom,items=project
    out=directory/"spatial.mkv"
    count=round(duration*rate)
    if count>36000 or w*h>4096*2160:raise ValueError("3D export limit: 36,000 frames and 4096x2160 pixels")
    visuals=[c for c in items if c["kind"]!="audio"]
    spans=[(max(0,math.ceil(c["start"]*rate-1e-8)),min(count,math.ceil((c["start"]+c["length"])*rate-1e-8)),c) for c in visuals]
    sources={};decoders={}
    encoder=hidden_popen(["ffmpeg","-v","error","-nostdin","-f","rawvideo","-pix_fmt","rgba","-s",f"{w}x{h}","-r",str(rate),"-i","pipe:0","-an","-c:v","ffv1","-pix_fmt","bgra","-threads","1","-n",str(out)],stdin=subprocess.PIPE)
    try:
        for n in range(count):
            at=n/rate
            active=[(first,c) for first,last,c in spans if first<=n<last]
            if len(active)>16:raise ValueError("3D export limit: 16 simultaneous visual items")
            ids={c["id"] for _,c in active}
            for key in list(decoders):
                if key not in ids:decoders.pop(key).close()
            for key in list(sources):
                if key not in ids:del sources[key]
            depth=any(spatial(c) for _,c in active)
            active.sort(key=lambda pair:(sample(pair[1],"z",at-pair[1]["start"]) if depth else 0,pair[1]["layer"],pair[1]["id"]))
            canvas=Image.new("RGBA",(w,h),(0,0,0,255))
            for first,c in active:
                key=c["id"];local=max(0,at-c["start"])
                if c["kind"]=="video":
                    if key not in decoders:decoders[key]=Frames(c,w,h,rate,first)
                    source=visual_filter(decoders[key].read(),c.get("effects",{}),zoom)
                else:
                    if key not in sources:
                        path=subtitle_png({**c,"scale":100},directory,zoom,font,bold_font) if c["kind"]=="text" else c["path"]
                        with Image.open(path) as img:
                            source=img.convert("RGBA")
                        source=source if c["kind"]=="text" else fitted(source,w,h)
                        sources[key]=visual_filter(source,c.get("effects",{}),zoom)
                    source=sources[key]
                values=[sample(c,k,local) for k in ("x","y","z","rotationX","rotationY","rotation","scale")]
                fade=min(clamp(local/c["fadeIn"],0,1) if c["fadeIn"] else 1,clamp((c["length"]-local)/c["fadeOut"],0,1) if c["fadeOut"] else 1)
                paint(canvas,source,zoom,values,spatial(c),sample(c,"opacity",local)/100*fade)
            encoder.stdin.write(canvas.tobytes())
            if os.environ.get("TOKIE_RENDER_PROGRESS")=="1" and (n%max(1,round(rate))==0 or n+1==count):print(f"frames {n+1}/{count}",flush=True)
        encoder.stdin.close();encoder.stdin=None
        if encoder.wait()!=0:raise RuntimeError("3D intermediate encoding failed")
    finally:
        for decoder in decoders.values():decoder.close()
        terminate(encoder)
    return out
