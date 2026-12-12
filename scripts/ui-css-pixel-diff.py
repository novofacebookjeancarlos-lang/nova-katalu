#!/usr/bin/env python3
"""Visual pixel diff of Playwright PNG images. Stdlib only, no downloaded library.
Usage: python3 scripts/ui-css-pixel-diff.py before/ after/ report.json [exceptions.json]"""
import json, os, struct, sys, zlib
from pathlib import Path

SIGNATURE = b"\x89PNG\r\n\x1a\n"
def decode_png(file):
    raw = Path(file).read_bytes()
    if raw[:8] != SIGNATURE:
        raise ValueError(f"not PNG: {file}")
    pos, w, h, typ, payload = 8, None, None, None, bytearray()
    while pos < len(raw):
        n = struct.unpack_from(">I", raw, pos)[0]
        kind = raw[pos+4:pos+8]
        data = raw[pos+8:pos+8+n]
        pos += 12+n
        if kind == b"IHDR":
            w,h,depth,typ,compress,filt,interlace = struct.unpack(">IIBBBBB",data)
            if depth != 8 or typ not in (2,6) or interlace != 0:
                raise ValueError(f"unsupported PNG mode: {file} {depth} {typ} {interlace}")
        elif kind == b"IDAT":
            payload.extend(data)
        elif kind == b"IEND":
            break
    ch = 3 if typ == 2 else 4
    length = w*ch
    decompressed = zlib.decompress(bytes(payload))
    result = bytearray(w*h*3)
    previous = bytearray(length)
    offset = 0
    for y in range(h):
        filt = decompressed[offset]
        current = bytearray(decompressed[offset+1:offset+1+length])
        offset += 1+length
        for x in range(length):
            left = current[x-ch] if x>=ch else 0
            up = previous[x]
            upper_left = previous[x-ch] if x>=ch else 0
            if filt == 1:
                current[x] = (current[x]+left) & 255
            elif filt == 2:
                current[x] = (current[x]+up) & 255
            elif filt == 3:
                current[x] = (current[x]+((left+up)//2)) & 255
            elif filt == 4:
                p=left+up-upper_left
                da,db,dc=abs(p-left),abs(p-up),abs(p-upper_left)
                prediction = left if da<=db and da<=dc else up if db<=dc else upper_left
                current[x] = (current[x]+prediction) & 255
            elif filt != 0:
                raise ValueError(f"bad PNG filter: {filt}")
        for x in range(w):
            i=(y*w+x)*3
            result[i:i+3]=current[x*ch:x*ch+3]
        previous=current
    return w,h,result

def run():
    before, after, report_path = map(Path,sys.argv[1:4])
    exceptions = json.loads(Path(sys.argv[4]).read_text())["exceptions"] if len(sys.argv)>4 else []
    max_channel_delta=24
    default_fraction=0.12
    old={str(p.relative_to(before)):p for p in before.rglob("*.png")}
    new={str(p.relative_to(after)):p for p in after.rglob("*.png")}
    entries=[]
    fail=[]
    for filename in sorted(old.keys()|new.keys()):
        if filename not in old or filename not in new:
            fail.append(f"{filename}: faltou imagem antes ou depois")
            continue
        w1,h1,a=decode_png(old[filename])
        w2,h2,b=decode_png(new[filename])
        item={"file":filename,"before":[w1,h1],"after":[w2,h2]}
        exception=next((x for x in exceptions if x.get("file")==filename),None)
        if exception and len(exception.get("reason",""))<25:
            fail.append(f"{filename}: exceção sem justificativa")
        limit=exception.get("maxChangedFraction",default_fraction) if exception else default_fraction
        if w1!=w2:
            item["difference"]="width_mismatch"
            fail.append(f"{filename}: largura mudou {w1} -> {w2}; revisar layout")
        else:
            # Compare common rows and count absent bottom rows as changed pixels.
            # Small scroll-height changes are explicitly recorded; larger changes require
            # a file-specific, reasoned exception in the reviewed JSON.
            overlap=min(h1,h2)
            pixels=w1*max(h1,h2)
            changed=w1*abs(h1-h2)+sum(
                1 for i in range(0,w1*overlap*3,3)
                if max(abs(a[i+k]-b[i+k]) for k in range(3))>max_channel_delta)
            item["heightDelta"]=h2-h1
            item["changedFraction"]=round(changed/pixels,6)
            item["changedPixels"]=changed
            if abs(h2-h1)>max(16,int(max(h1,h2)*0.01)):
                if not(exception and exception.get("allowSizeChange") and exception.get("reason")):
                    fail.append(f"{filename}: altura mudou {h1} -> {h2} além de 16px/1%; precisa justificativa")
            if changed/pixels>limit:
                fail.append(f"{filename}: mudança {changed/pixels:.2%} > tolerância {limit:.2%}")
        entries.append(item)
    if not old or not new:
        fail.append("antes/depois sem PNGs")
    report={"tolerance":{"maxRgbChannelDelta":max_channel_delta,"defaultChangedFraction":default_fraction},
            "beforeFiles":len(old),"afterFiles":len(new),"files":entries,"failures":fail}
    report_path.parent.mkdir(parents=True,exist_ok=True)
    report_path.write_text(json.dumps(report,indent=2)+"\n")
    print("Visual diff:",len(entries),"imagens; violações:",len(fail))
    for item in fail:
        print("ERRO:",item,file=sys.stderr)
    sys.exit(1 if fail else 0)
if __name__=="__main__":
    run()
