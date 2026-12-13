"""Validated animation-to-FFmpeg expressions. No user-authored expressions evaluated."""
import math
import re

LIMITS={"x":(-9007199254740991,9007199254740991),"y":(-9007199254740991,9007199254740991),"z":(-9007199254740991,9007199254740991),"rotationX":(-9007199254740991,9007199254740991),"rotationY":(-9007199254740991,9007199254740991),"rotation":(-9007199254740991,9007199254740991),"scale":(1,9007199254740991),"opacity":(0,100),"volume":(0,100)}
FAMILIES="Sine|Quad|Cubic|Quart|Quint|Expo|Circ|Elastic|Back|Bounce"
MODES="InOut|OutIn|In|Out"

def num(x,lo,hi):
    if type(x) not in (int,float) or not math.isfinite(x) or not lo<=x<=hi:
        raise ValueError("invalid animation value")
    return x

def literal(x):
    return format(x,".12f").rstrip("0").rstrip(".") or "0"

def shape(obj,keys):
    if not isinstance(obj,dict) or set(obj)-set(keys):raise ValueError("invalid animation fields")

def controls(c):
    if not isinstance(c,list) or len(c)!=4:raise ValueError("invalid bezier control")
    for i,x in enumerate(c):num(x,-1 if i%2 else 0,2 if i%2 else 1)
    if c[0]>c[2]:raise ValueError("bezier time order")
    return c

def bezier(t,c):
    if t in (0,1):return t
    def coord(u,a,b):return 3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3
    lo,hi=0.,1.
    # Keep numerical error well below the precision used by the render tests.
    for _ in range(48):
        m=(lo+hi)/2
        x=coord(m,c[0],c[2])
        if x==t:return coord(m,c[1],c[3])
        if x<t:lo=m
        else:hi=m
    return coord((lo+hi)/2,c[1],c[3])

def bounce(t):
    n,d=7.5625,2.75
    if t<1/d:return n*t*t
    if t<2/d:return n*(t-1.5/d)**2+.75
    if t<2.5/d:return n*(t-2.25/d)**2+.9375
    return n*(t-2.625/d)**2+.984375

def ease(name,t):
    if t in (0,1):return t
    if name=="linear":return t
    if name=="easeIn":return t*t
    if name=="easeOut":return 1-(1-t)**2
    if name=="easeInOut":return t*t*(3-2*t)
    m=re.fullmatch(f"ease({MODES})({FAMILIES})",name)
    if not m:raise ValueError("unsupported easing: "+str(name))
    mode,family=m.groups()
    def inward(x):
        if x in (0,1):return x
        if family in ("Quad","Cubic","Quart","Quint"):return x**({"Quad":2,"Cubic":3,"Quart":4,"Quint":5}[family])
        if family=="Sine":return 1-math.cos(x*math.pi/2)
        if family=="Expo":return 2**(10*x-10)
        if family=="Circ":return 1-math.sqrt(max(0,1-x*x))
        if family=="Elastic":return -2**(10*x-10)*math.sin((10*x-10.75)*2*math.pi/3)
        if family=="Back":return 2.70158*x**3-1.70158*x*x
        return 1-bounce(1-x)
    def outward(x):return 1-inward(1-x)
    if mode=="In":return inward(t)
    if mode=="Out":return outward(t)
    if mode=="InOut":return inward(2*t)/2 if t<.5 else .5+outward(2*t-1)/2
    return outward(2*t)/2 if t<.5 else .5+inward(2*t-1)/2

def intervals(track,key):
    if key not in LIMITS:raise ValueError("unsupported animation field: "+key)
    lo,hi=LIMITS[key]
    if not isinstance(track,dict):raise ValueError("invalid track")
    name=track.get("easing","linear")
    if not isinstance(name,str):raise ValueError("invalid easing")
    if name=="segments":
        shape(track,("easing","start","segments"))
        seg=track.get("segments")
        if not isinstance(seg,list) or not 1<=len(seg)<=64:raise ValueError("invalid segments")
        start,value=0,num(track.get("start"),lo,hi)
        out=[]
        for s in seg:
            shape(s,("end","value","control"))
            end,b=num(s.get("end"),0,1),num(s.get("value"),lo,hi)
            if end-start<.00001-1e-12:raise ValueError("segment time order")
            c=controls(s["control"]) if "control" in s else None
            out.append((start,end,value,b,"bezier" if c else "linear",c))
            start,value=end,b
        if start!=1:raise ValueError("last segment must end at 1")
        return out
    shape(track,("easing","values","control"))
    values=track.get("values")
    if not isinstance(values,list) or not 2<=len(values)<=64:raise ValueError("invalid animation values")
    for v in values:num(v,lo,hi)
    if name not in ("linear","step","hold","bezier","easeIn","easeOut","easeInOut") and not re.fullmatch(f"ease({MODES})({FAMILIES})",name):raise ValueError("unsupported easing: "+name)
    c=controls(track.get("control")) if name=="bezier" else None
    if name!="bezier" and "control" in track:raise ValueError("unexpected control")
    if name=="hold":return [(0,1,values[0],values[0],"linear",None)]
    return [(i/(len(values)-1),(i+1)/(len(values)-1),a,b,name,c) for i,(a,b) in enumerate(zip(values,values[1:]))]

def samples(track,key):
    for start,end,a,b,name,c in intervals(track,key):
        if name=="step":
            yield start,end,a,b,True
            continue
        count=1 if name=="linear" else 64 if name.endswith(("Elastic","Bounce","Circ")) else 32
        for j in range(count):
            u,v=j/count,(j+1)/count
            x,y=start+(end-start)*u,start+(end-start)*v
            a0=a+(b-a)*(bezier(u,c) if c else ease(name,u))
            a1=a+(b-a)*(bezier(v,c) if c else ease(name,v))
            yield x,y,a0,a1,False

def max_scale(track):
    return min(9007199254740991,max(1,max(max(a,b) for _,_,a,b,_ in samples(track,"scale"))))

def expression(track,key,time,duration):
    pieces=[]
    for x,y,a0,a1,step in samples(track,key):
        if step:
            part=f"if(gte(ld(0),{literal(y)}),{literal(a1)},{literal(a0)})"
        else:
            part=literal(a0) if a0==a1 else f"({literal(a0)}+({literal(a1-a0)})*clip((ld(0)-{literal(x)})/{literal(y-x)},0,1))"
        pieces.append((y,part))
    def tree(a,b):
        if b-a==1:return pieces[a][1]
        m=(a+b)//2
        return f"if(lte(ld(0),{literal(pieces[m-1][0])}),{tree(a,m)},{tree(m,b)})"
    value=tree(0,len(pieces))
    if key in ("scale","opacity","volume"):
        lo,hi=LIMITS[key];value=f"clip({value},{lo},{hi})"
    return f"(st(0,clip(({time})/{literal(duration)},0,1));{value})"
