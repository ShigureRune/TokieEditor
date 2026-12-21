"""Mux screen audio using the camera-relative route samples from the renderer."""
import math
from pathlib import Path
from effects_render import audio_filters
from render_project import has_audio
from win_process import hidden_run
from ffmpeg_compat import filter_complex_file_args, filter_complex_file_mode


def mux_screen_audio(video, output, frames, rate, duration, paths):
    routes={}
    for n, rows in enumerate(frames):
        for row in rows:
            key=row["key"]
            if key not in routes:
                routes[key]={"meta":row,"samples":{}}
            routes[key]["samples"][n]=row
    if not routes:
        return False
    if len(routes)>32 or sum(len(r["samples"]) for r in routes.values())>12000:
        raise ValueError("screen audio route sample limit exceeded")
    args=["ffmpeg","-hide_banner","-nostdin","-v","error","-filter_complex_threads","1","-i",str(video),
          "-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
    graph=[f"[1:a]atrim=duration={duration:.9f},asetpts=PTS-STARTPTS[silence]"]
    labels=["silence"]
    index=2
    for route in routes.values():
        meta=route["meta"]
        path=paths[meta["asset"]]
        if not has_audio(path):
            continue
        start,length,offset=meta["start"],meta["length"],meta["offset"]
        if not all(math.isfinite(x) for x in (start,length,offset)) or min(start,offset)<0 or length<=0:
            raise ValueError("invalid screen audio timing")
        args+=["-ss",f"{offset:.9f}","-t",f"{length:.9f}","-i",str(path)]
        samples=route["samples"]
        def envelope(channel):
            spans=[]
            for n,row in sorted(samples.items()):
                gain=max(0,min(1,float(row["gain"])))
                pan=max(-1,min(1,float(row["pan"])/100))
                # Stereo balance preserves the source channels at center.
                factor=math.cos(abs(pan)*math.pi/2) if (channel==0 and pan>0 or channel==1 and pan<0) else 1
                value=round(gain*factor,6)
                lo=max(0,n/rate-start);hi=min(length,(n+1)/rate-start)
                if hi<=lo or value==0:continue
                if spans and spans[-1][1]==lo and spans[-1][2]==value:
                    spans[-1]=(spans[-1][0],hi,value)
                else:spans.append((lo,hi,value))
            return "+".join(f"({v:.6f}*gte(t,{lo:.9f})*lt(t,{hi:.9f}))" for lo,hi,v in spans) or "0"
        left,right=envelope(0),envelope(1)
        if len(left)+len(right)>200000:
            raise ValueError("screen audio envelope too large")
        fx=audio_filters(meta.get("effects",{}))
        chain=[f"atrim=duration={length:.9f}","asetpts=PTS-STARTPTS",
               "aformat=sample_rates=48000:channel_layouts=stereo",*fx]
        graph.append(f"[{index}:a]"+",".join(chain)+f",channelsplit=channel_layout=stereo[l{index}][r{index}]")
        graph.append(f"[l{index}]volume='{left}':eval=frame[ll{index}]")
        graph.append(f"[r{index}]volume='{right}':eval=frame[rr{index}]")
        graph.append(f"[ll{index}][rr{index}]join=inputs=2:channel_layout=stereo:map=0.0-FL|1.0-FR,adelay={round(start*48000)}S:all=1[m{index}]")
        labels.append(f"m{index}")
        index+=1
    if len(labels)==1:return False
    graph.append("".join(f"[{label}]" for label in labels)+f"amix=inputs={len(labels)}:duration=first:normalize=0,atrim=duration={duration:.9f}[out]")
    script=Path(output).with_suffix(".filters.txt")
    script.write_text(";".join(graph),encoding="utf-8")
    codec=["-c:a","aac"] if Path(output).suffix.lower()==".mp4" else ["-c:a","libopus"]
    # Both syntaxes keep long graphs out of the command line. Probe the
    # installed FFmpeg because older Linux builds lack the newer syntax.
    command=args+["-filter_complex_script",str(script),"-map","0:v:0","-map","[out]","-c:v","copy",*codec,"-n",str(output)]
    hidden_run(filter_complex_file_args(command,script,filter_complex_file_mode()),check=True)
    return True
