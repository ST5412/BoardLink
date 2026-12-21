"""Verify two pinned EAGLE archives offline. Only JP1 nets enter the snapshots."""
import argparse
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
# Source, revision, stem, board, hashes of the schematic and board, JP1 nets in pad order.
CASES = [
    ("Arduino_Pro_Mini_328", "bcf8de441f8ebe9e21377c4a0d12794670dc2551",
     "Arduino-Pro-Mini", "mini",
     "05e41905d4be346e311d8fff4afbac6e67aae2ce3136643a9ae5ddeba838d427",
     "16289dc5b73358750107f1c3d6d0795b22178065970fd66f5c594a1a615c0879",
     ["DTR", "TXO", "RXI", "VCC", "GND", "GND"]),
    ("FTDI_Basic_Breakout-3.3V", "7f19f16b62e3f3e857c6f2e4e682809e38ac6ba8",
     "FTDI Basic-3.3V", "ftdi",
     "bed8729268cd5576574bbfd564e97b9c427429aafd9d46e33dbfd7ed36758dc2",
     "b7e1e0d6bef629496df6b4ad42805ee3c59f931e4a5e743dc12374c363efc3a2",
     ["GND", "CTS", "POWER", "TXO", "RXI", "DTR"])
]


def read_xml(archive, name, sha):
    matches = [m for m in archive.infolist() if m.filename.endswith("/Hardware/" + name)]
    if len(matches) != 1 or matches[0].file_size > 2_000_000:
        raise ValueError("Expected a single original hardware file: " + name)
    data = archive.read(matches[0])
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError("Wrong revision: " + name)
    return ET.fromstring(data)


def schematic(sch):
    # Resolve symbol pin -> physical pad without consulting the board layout.
    devices = {(lib.get("name"), ds.get("name"), dev.get("name")): dev
               for lib in sch.findall(".//libraries/library")
               for ds in lib.findall("devicesets/deviceset")
               for dev in ds.findall("devices/device")}
    parts = {p.get("name"): p for p in sch.findall(".//parts/part")}
    pads, labels = {}, {}
    for ref, part in parts.items():
        dev = devices[part.get("library"), part.get("deviceset"), part.get("device")]
        labels[ref] = part.get("value") or part.get("deviceset")
        for p in dev.findall("connects/connect"):
            pads[ref, p.get("gate"), p.get("pin")] = p.get("pad").split()
    points = {}
    for net in sch.findall(".//nets/net"):
        for p in net.findall(".//pinref"):
            ref, pin = p.get("part"), p.get("pin")
            for pad in pads.get((ref, p.get("gate"), pin), []):
                key, value = (ref, pad), (net.get("name"), pin)
                if points.setdefault(key, value) != value:
                    raise ValueError("Ambiguous pad " + str(key))
    return points, labels


def verify(folder, case):
    repo, rev, stem, key, sha_sch, sha_brd, expected = case
    with ZipFile(folder / (repo + ".zip")) as z:
        points, labels = schematic(read_xml(z, stem + ".sch", sha_sch))
        brd = read_xml(z, stem + ".brd", sha_brd)
    pcb = {(p.get("element"), p.get("pad")): net.get("name")
           for net in brd.findall(".//signals/signal") for p in net.findall("contactref")}
    nets = {net for (ref, _), (net, _) in points.items() if ref == "JP1"}
    from_sch = {p: net for p, (net, _) in points.items() if net in nets}
    from_pcb = {p: net for p, net in pcb.items() if net in nets or p[0] == "JP1"}
    if from_sch != from_pcb:
        raise ValueError(f"{key}: SCH/PCB differences: {from_sch.items() ^ from_pcb.items()}")
    if [from_pcb["JP1", str(i)] for i in range(1, 7)] != expected:
        raise ValueError("JP1 pad order does not match the reference")
    comps = {}
    for ref, pad in sorted(from_sch):
        net, pin = points[ref, pad]
        comp = comps.setdefault(ref, {"name": labels[ref], "pins": {}})
        comp["pins"][pad] = {"name": pin, "net": net}
    print(f"{key}: {len(nets)} nets, {len(from_sch)} pads including JP1, SCH = PCB")
    return {"sparkfun": key, "revision": rev, "components": comps}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archives", type=Path, help="directory containing both original zip files")
    cli.add_argument("--out", type=Path, help="also write the snapshots to a NEW directory")
    args = cli.parse_args()
    results = [verify(args.archives, case) for case in CASES]
    if args.out:
        args.out.mkdir(parents=True, exist_ok=False)
    for data in results:
        name = data["sparkfun"] + ".json"
        if args.out:
            (args.out / name).write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        saved = ROOT / "examples" / "sparkfun" / name
        if not saved.exists() or data != json.loads(saved.read_text(encoding="utf-8")):
            raise ValueError("Snapshot missing or inconsistent: " + name)
        print(name + " verified")


if __name__ == "__main__":
    main()
