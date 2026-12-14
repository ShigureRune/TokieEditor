"""Offline approximation of Tokie static visual and audio filters."""
import math
import re

VISUAL={"blur","color","outline","glow","shadow","chroma","visualChain"}
AUDIO={"audioEQ","audioCompressor"}
SCHEMAS={
    "chroma":{"color":None,"tolerance":(0,100),"softness":(0,100)},
    "color":{"brightness":(0,200),"contrast":(0,200),"saturation":(0,300),"hue":(-180,180),"grayscale":(0,100)},
    "outline":{"width":(0,20),"color":None},
    "glow":{"radius":(0,50),"color":None},
    "shadow":{"x":(-100,100),"y":(-100,100),"radius":(0,50),"color":None},
    "audioEQ":{"low":(-12,12),"mid":(-12,12),"high":(-12,12)},
    "audioCompressor":{"threshold":(-100,0),"ratio":(1,20),"knee":(0,40),"attack":(0,1000),"release":(0,1000)}
}

def num(v,lo,hi):
    if type(v) not in (int,float) or not math.isfinite(v) or not lo<=v<=hi:
        raise ValueError("invalid effect value")
    return v

def validate(effects,kind):
    if not isinstance(effects,dict):raise ValueError("invalid effects")
    allowed=(VISUAL if kind in ("image","video","text") else set())|(AUDIO if kind in ("audio","video") else set())
    result={}
    for k,v in effects.items():
        if k not in allowed:raise ValueError("unsupported effect: "+str(k))
        if v is None:continue
        if k=="visualChain":
            if not isinstance(v,list):raise ValueError("invalid visual chain")
            for stage in v:
                if (not isinstance(stage,dict) or set(stage)!={"type","value"}
                    or not isinstance(stage["type"],str) or stage["type"] not in VISUAL-{"visualChain"}
                    or stage["value"] is None):
                    raise ValueError("invalid visual chain stage")
                validate({stage["type"]:stage["value"]},kind)
        elif k=="blur":num(v,0,50)
        else:
            schema=SCHEMAS[k]
            if not isinstance(v,dict) or set(v)!=set(schema):raise ValueError("invalid "+k+" fields")
            for field,limits in schema.items():
                if limits:num(v[field],*limits)
                elif not isinstance(v[field],str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",v[field]):raise ValueError("invalid color")
        result[k]=v
    return result

def audio_filters(e):
    out=[]
    eq=e.get("audioEQ")
    if eq:
        for key,kind,hz,width in (("low","bass",120,"t=s:w=1"),("mid","equalizer",1000,"t=q:w=1"),("high","treble",6000,"t=s:w=1")):
            if eq[key]:out.append(f"{kind}=f={hz}:{width}:g={eq[key]:.9g}")
    c=e.get("audioCompressor")
    if c and c["ratio"]!=1:
        threshold=max(.000976563,10**(c["threshold"]/20))
        knee=min(8,10**(c["knee"]/20))
        out.append(f"acompressor=threshold={threshold:.12g}:ratio={c['ratio']:.9g}:knee={knee:.9g}:attack={max(.01,c['attack']):.9g}:release={max(.01,c['release']):.9g}:detection=peak:link=maximum")
    return out

def color_adjust(im,c):
    from PIL import Image
    rgb=im.convert("RGB")
    def matrix(rows):
        nonlocal rgb
        rgb=rgb.convert("RGB",tuple(v for row in rows for v in row))
    b=c["brightness"]/100
    matrix(((b,0,0,0),(0,b,0,0),(0,0,b,0)))
    v=c["contrast"]/100;o=127.5*(1-v)
    matrix(((v,0,0,o),(0,v,0,o),(0,0,v,o)))
    sat=c["saturation"]/100
    matrix(tuple(tuple((1-sat)*l+(sat if i==j else 0) for j,l in enumerate((.213,.715,.072)))+(0,) for i in range(3)))
    a=math.radians(c["hue"]);co=math.cos(a);si=math.sin(a)
    base=((.213,.715,.072),)*3
    cos=((.787,-.715,-.072),(-.213,.285,-.072),(-.213,-.715,.928))
    sin=((- .213,-.715,.928),(.143,.140,-.283),(-.787,.715,.072))
    if c["hue"]:matrix(tuple(tuple(base[i][j]+co*cos[i][j]+si*sin[i][j] for j in range(3))+(0,) for i in range(3)))
    gray=c["grayscale"]/100
    if gray:matrix(tuple(tuple(gray*l+(1-gray if i==j else 0) for j,l in enumerate((.2126,.7152,.0722)))+(0,) for i in range(3)))
    rgb.putalpha(im.getchannel("A"))
    return rgb

def chroma_key(source, settings):
    """Non-destructive straight RGB key: preserve original alpha and RGB."""
    im=source.convert("RGBA")
    key=tuple(int(settings["color"][i:i+2],16) for i in (1,3,5))
    low=(settings["tolerance"]/100)**2
    high=(min(100,settings["tolerance"]+settings["softness"])/100)**2
    # Quantize only the final alpha; distance matches the browser filter's metric.
    table=[[((x-k)/255)**2/3 for x in range(256)] for k in key]
    rt,gt,bt=table
    def alpha(r,g,b,a):
        d=rt[r]+gt[g]+bt[b]
        keep=float(d>low) if high==low else max(0,min(1,(d-low)/(high-low)))
        return round(a*keep)
    from PIL import Image
    im.putalpha(Image.frombytes("L",im.size,bytes(alpha(*p) for p in im.getdata())))
    return im

def visual_filter(source,e,zoom):
    from PIL import Image,ImageFilter
    if not VISUAL.intersection(e):return source
    if "visualChain" in e:
        output=visual_filter(source,{k:v for k,v in e.items() if k!="visualChain"},zoom)
        for stage in e["visualChain"]:
            output=visual_filter(output,{stage["type"]:stage["value"]},zoom)
        return output
    if e.get("chroma"):
        source=chroma_key(source,e["chroma"])
        e={k:v for k,v in e.items() if k!="chroma"}
        if not VISUAL.intersection(e):return source
    blur=e.get("blur",0)*zoom
    outline=e.get("outline",{})
    glow=e.get("glow",{})
    shadow=e.get("shadow",{})
    d=round(outline.get("width",0)*zoom/2)
    g=glow.get("radius",0)*zoom
    sx=round(shadow.get("x",0)*zoom);sy=round(shadow.get("y",0)*zoom)
    sr=shadow.get("radius",0)*zoom
    margin=math.ceil(4*(blur+g+sr)+2*d+max(abs(sx),abs(sy)))+2
    w,h=source.width+2*margin,source.height+2*margin
    if w*h>32000000 or max(w,h)>8192:raise ValueError("filtered raster too large")
    im=Image.new("RGBA",(w,h))
    im.paste(source,(margin,margin))
    if blur:im=im.convert("RGBa").filter(ImageFilter.GaussianBlur(blur)).convert("RGBA")
    if e.get("color"):im=color_adjust(im,e["color"])
    def drop(im,dx,dy,radius,color):
        a=im.getchannel("A")
        shifted=Image.new("L",im.size)
        shifted.paste(a,(dx,dy))
        if radius:shifted=shifted.filter(ImageFilter.GaussianBlur(radius))
        layer=Image.new("RGBA",im.size,color)
        layer.putalpha(shifted)
        layer.alpha_composite(im)
        return layer
    if d:
        for dx,dy in ((d,0),(-d,0),(0,d),(0,-d)):im=drop(im,dx,dy,0,outline["color"])
    if g:im=drop(im,0,0,g,glow["color"])
    if shadow:im=drop(im,sx,sy,sr,shadow["color"])
    return im
