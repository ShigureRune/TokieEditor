"""Convert original HYG v4.1 CSV to compact magnitude-sorted catalogue."""
import csv
import math
import struct
import sys
from pathlib import Path

def convert(src, dst):
    stars = []
    with open(src, encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            if row["id"] == "0":  # Sun is already a separate physical object
                continue
            try:
                ra, dec, mag = (float(row[k]) for k in ("rarad", "decrad", "mag"))
            except (ValueError, TypeError):
                continue
            if not all(map(math.isfinite, (ra, dec, mag))) or not 0 <= ra <= 2*math.pi+1e-6 or abs(dec)>math.pi/2+1e-6 or not -5<=mag<=30:
                continue
            try:
                bv = float(row["ci"])
                if not math.isfinite(bv): bv = .65
            except (ValueError, TypeError):
                bv = .65
            stars.append((ra,dec,mag,max(-1,min(5,bv))))
    if not 110000 <= len(stars) <= 130000:
        raise ValueError(f"Unexpected HYG count: {len(stars)}")
    stars.sort(key=lambda v:v[2])
    Path(dst).write_bytes(b"TSC1"+struct.pack("<I",len(stars))+b"".join(struct.pack("<ffff",*v) for v in stars))
    print(f"{len(stars)} stars, {Path(dst).stat().st_size} bytes")

if __name__ == "__main__":
    convert(*sys.argv[1:])
