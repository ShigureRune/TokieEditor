"""Validated output options shared by the CLI and local job manager."""
import math

QUALITIES=("fast","standard","high")
def codec_options(suffix,quality="standard"):
    if quality not in QUALITIES:raise ValueError("invalid quality")
    if suffix.lower()==".mp4":
        preset,crf,audio={"fast":("veryfast","26","128k"),"standard":("medium","20","192k"),"high":("slow","17","256k")}[quality]
        return ["-c:v","libx264","-preset",preset,"-crf",crf,"-c:a","aac","-b:a",audio,"-movflags","+faststart"]
    if suffix.lower()==".webm":
        crf,speed,audio={"fast":("36","4","96k"),"standard":("30","2","128k"),"high":("24","1","192k")}[quality]
        return ["-c:v","libvpx-vp9","-crf",crf,"-b:v","0","-cpu-used",speed,"-c:a","libopus","-b:a",audio]
    raise ValueError("invalid format")

def frame_range(rate,total_frames,start=None,end=None):
    if type(rate) not in (int,float) or not math.isfinite(rate) or rate<=0 or type(total_frames) is not int or total_frames<1:raise ValueError("invalid render duration")
    if start is None and end is None:return 0,total_frames
    if any(type(v) not in (int,float) or not math.isfinite(v) or v<0 for v in (start,end)):raise ValueError("invalid output range")
    if start>=end or end>total_frames/rate+1e-8:raise ValueError("output range outside timeline")
    a=math.floor(start*rate+.5);b=min(total_frames,math.floor(end*rate+.5))
    if a>=b:raise ValueError("output range must contain at least one frame")
    return a,b

def range_options(args,rate,total_frames,start=None,end=None):
    a,b=frame_range(rate,total_frames,start,end)
    if start is None:return args
    if args[-2]!="-t":raise ValueError("unexpected output argument layout")
    return args[:-2]+["-ss",format(a/rate,".12g"),"-t",format((b-a)/rate,".12g")]

def add_cli_options(parser):
    parser.add_argument("--quality",choices=QUALITIES,default="standard")
    parser.add_argument("--start",type=float,help="output start seconds")
    parser.add_argument("--end",type=float,help="output end seconds (exclusive)")


# Optional camera fields must match the native JavaScript schema before rendering.
CAMERA_FIELDS=("camera","cameraKeys","cameraView","cameraEffects","cameraLenses")
_CAMERA_FRAME={"x":(-3840,3840),"y":(-2160,2160),"zoom":(10,400),"roll":(-180,180)}
def _camera_number(value,limits,label):
    if type(value) not in (int,float) or not limits[0]<=value<=limits[1] or not math.isfinite(value):
        raise ValueError("invalid camera "+label)
    return value

def _camera_object(value,fields,label):
    if not isinstance(value,dict) or set(value)!=set(fields):
        raise ValueError("invalid camera "+label)

def _camera_frame(value):
    _camera_object(value,_CAMERA_FRAME,"frame")
    for key,limits in _CAMERA_FRAME.items():
        _camera_number(value[key],limits,key)

def validate_camera_fields(doc):
    if "camera" in doc:
        _camera_frame(doc["camera"])
    if "cameraKeys" in doc:
        keys=doc["cameraKeys"]
        if not isinstance(keys,list) or len(keys)>128:
            raise ValueError("invalid camera keyframes")
        previous=-1
        for key in keys:
            _camera_object(key,("time","frame","ease"),"keyframe")
            time=_camera_number(key["time"],(0,14400),"time")
            if time<=previous or key["ease"] not in ("linear","smooth","hold"):
                raise ValueError("invalid camera keyframe order or easing")
            _camera_frame(key["frame"])
            previous=time
    if "cameraView" in doc:
        v=doc["cameraView"]
        _camera_object(v,("enabled","yaw","pitch","fov"),"view")
        if type(v["enabled"]) is not bool:
            raise ValueError("invalid camera enabled")
        for key,limits in (("yaw",(-30,30)),("pitch",(-30,30)),("fov",(15,90))):
            _camera_number(v[key],limits,key)

    if "cameraEffects" in doc:
        rows=doc["cameraEffects"]
        if not isinstance(rows,list) or len(rows)>64:
            raise ValueError("invalid camera effects")
        limits={"start":(0,14400),"duration":(.001,14400),"x":(0,1000),"y":(0,1000),
                "roll":(0,45),"zoom":(0,100),"frequency":(.1,30),"fadeIn":(0,14400),
                "fadeOut":(0,14400),"seed":(0,2147483647)}
        for row in rows:
            _camera_object(row,("type","enabled",*limits),"effect")
            if row["type"] not in ("shake","quake","handheld","impact","pulse","sway") or type(row["enabled"]) is not bool:
                raise ValueError("invalid camera effect type")
            for key,bounds in limits.items():
                _camera_number(row[key],bounds,key)
            if row["seed"]%1 or row["start"]+row["duration"]>14400+1e-8 or row["fadeIn"]+row["fadeOut"]>row["duration"]+1e-8:
                raise ValueError("invalid camera effect timing or seed")

    if "cameraLenses" in doc:
        rows=doc["cameraLenses"]
        if not isinstance(rows,list) or len(rows)>64:
            raise ValueError("invalid camera lenses")
        limits={"start":(0,14400),"duration":(.001,14400),"strength":(-100,100),"fadeIn":(0,14400),"fadeOut":(0,14400)}
        for row in rows:
            _camera_object(row,("type","enabled",*limits),"lens")
            if row["type"] not in ("defocus","vignette","exposure","saturation","motion") or type(row["enabled"]) is not bool:
                raise ValueError("invalid camera lens type")
            for key,bounds in limits.items():
                _camera_number(row[key],bounds,key)
            if row["start"]+row["duration"]>14400+1e-8 or row["fadeIn"]+row["fadeOut"]>row["duration"]+1e-8 or (row["type"] not in ("exposure","saturation") and row["strength"]<0):
                raise ValueError("invalid camera lens timing or strength")
