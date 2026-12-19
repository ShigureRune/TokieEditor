"""Headless local speech synthesis. Vendor SDK files are supplied by the user."""
import argparse
import ctypes as C
import json
import math
import os
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

LIMIT = 32 * 1024 * 1024
VV = "http://127.0.0.1:50021"

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def local_request(route, payload=None, post=False, limit=LIMIT, timeout=100):
    if not route.startswith(("/speakers", "/audio_query?", "/synthesis?")):
        raise ValueError("unsupported VOICEVOX route")
    req = Request(VV + route, data=payload, method="POST" if post else "GET",
                  headers={"Content-Type": "application/json"} if payload is not None else {})
    opener = build_opener(ProxyHandler({}), NoRedirect())
    with opener.open(req, timeout=timeout) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError("engine response too large")
    return data

def validate_text(text):
    if not isinstance(text, str) or not text.strip() or len(text) > 5000 or "\x00" in text:
        raise ValueError("text must contain 1-5000 characters")
    return text.strip()

def validate_wav(data):
    if not 44 <= len(data) <= LIMIT or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise RuntimeError("invalid WAV")
    return data

def voicevox_speakers():
    return json.loads(local_request("/speakers", limit=4*1024*1024))

def voice_options(options=None):
    if options is None:return {}
    bounds={"speedPercent":(50,200),"pitchPercent":(90,110),"intonationPercent":(0,200)}
    if not isinstance(options,dict) or set(options)-set(bounds):raise ValueError("invalid voice options")
    values={k:options.get(k,100) for k in bounds}
    for k,(lo,hi) in bounds.items():
        v=values[k]
        if type(v) not in (int,float) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError("invalid voice option: "+k)
    return {"speedScale":values["speedPercent"]/100,"pitchScale":math.log2(values["pitchPercent"]/100),"intonationScale":values["intonationPercent"]/100}

def voicevox(voice, text, options=None):
    text = validate_text(text)
    if not isinstance(voice, str) or not voice.isascii() or not voice.isdecimal() or len(voice)>15:
        raise ValueError("invalid VOICEVOX style id")
    query = local_request("/audio_query?" + urlencode({"text": text, "speaker": voice}), post=True, limit=4*1024*1024)
    q=json.loads(query)
    if options is not None:
        q.update(voice_options(options))
        query=json.dumps(q).encode("utf-8")
    return validate_wav(local_request("/synthesis?" + urlencode({"speaker": voice}), query, post=True))

def load_lib(path):
    p = Path(path).expanduser().resolve(strict=True)
    if not p.is_file():
        raise ValueError("SDK file required")
    return C.CDLL(str(p))

def phonetic(text, library, dictionary):
    lib = load_lib(library)
    create = lib.AqKanji2Koe_Create
    create.argtypes = [C.c_char_p, C.POINTER(C.c_int)]
    create.restype = C.c_void_p
    convert = lib.AqKanji2Koe_Convert
    convert.argtypes = [C.c_void_p, C.c_char_p, C.POINTER(C.c_char), C.c_int]
    convert.restype = C.c_int
    release = lib.AqKanji2Koe_Release
    release.argtypes, release.restype = [C.c_void_p], None
    err = C.c_int()
    handle = create(os.fsencode(Path(dictionary).expanduser().resolve(strict=True)), C.byref(err))
    if not handle:
        raise RuntimeError(f"AqKanji2Koe_Create: {err.value}")
    try:
        buf = C.create_string_buffer(262144)
        code = convert(handle, text.encode("utf-8"), buf, len(buf))
        if code or not buf.value:
            raise RuntimeError(f"AqKanji2Koe_Convert: {code}")
        return buf.value
    finally:
        release(handle)

def yukkuri_linux(text, library, converter=None, dictionary=None):
    text = validate_text(text)
    if bool(converter) != bool(dictionary):
        raise ValueError("converter and dictionary must be supplied together")
    if converter:
        koe = phonetic(text, converter, dictionary)
    else:
        # No language conversion: the caller must supply AquesTalk phonetic notation.
        koe = text.encode("utf-8")
    lib = load_lib(library)
    synth = lib.AquesTalk_Synthe_Utf8
    synth.argtypes = [C.c_char_p, C.c_int, C.POINTER(C.c_int)]
    synth.restype = C.c_void_p
    free = lib.AquesTalk_FreeWave
    free.argtypes, free.restype = [C.c_void_p], None
    size = C.c_int()
    wav = synth(koe, 100, C.byref(size))
    if not wav:
        raise RuntimeError(f"AquesTalk synthesis: {size.value}")
    try:
        if not 44 <= size.value <= LIMIT:
            raise RuntimeError("invalid WAV size")
        return validate_wav(C.string_at(wav, size.value))
    finally:
        free(wav)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--engine", choices=["voicevox", "yukkuri"], default="voicevox")
    p.add_argument("--list", action="store_true")
    p.add_argument("--voice")
    p.add_argument("--speed-percent",type=float,default=100)
    p.add_argument("--pitch-percent",type=float,default=100)
    p.add_argument("--intonation-percent",type=float,default=100)
    p.add_argument("--text-file", type=Path, help="UTF-8 input; omit to read stdin")
    p.add_argument("--output", type=Path)
    p.add_argument("--f1", type=Path)
    p.add_argument("--f2", type=Path)
    p.add_argument("--converter", type=Path)
    p.add_argument("--dictionary", type=Path)
    args = p.parse_args()
    if args.list:
        if args.engine == "voicevox":
            print(json.dumps(voicevox_speakers(), ensure_ascii=False, indent=2))
        else:
            print(json.dumps([v for v, lib in [("reimu", args.f1), ("marisa", args.f2)] if lib and lib.is_file()]))
        return
    if not args.voice or not args.output:
        p.error("--voice and --output required")
    if args.output.exists():
        p.error("output already exists")
    text = args.text_file.read_text(encoding="utf-8-sig") if args.text_file else sys.stdin.read(20001)
    if args.engine == "voicevox":
        wav = voicevox(args.voice, text, {"speedPercent":args.speed_percent,"pitchPercent":args.pitch_percent,"intonationPercent":args.intonation_percent})
    else:
        if any(v!=100 for v in (args.speed_percent,args.pitch_percent,args.intonation_percent)):p.error("voice adjustment is VOICEVOX only")
        lib = {"reimu": args.f1, "marisa": args.f2}.get(args.voice)
        if not lib:
            p.error("select reimu/f1 or marisa/f2 and supply the SDK file")
        wav = yukkuri_linux(text, lib, args.converter, args.dictionary)
    with args.output.open("xb") as out:
        out.write(wav)
    print(str(args.output))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
