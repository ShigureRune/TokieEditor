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
