"""Shared bundle packing/unpacking for the SXS binary contract (schema v2)."""
import hashlib, json
import numpy as np

HORIZON_CH = [f"{k}{h}{ax}" for k, axes in (("pos", "xyz"), ("chi", "xyz")) for h in "ABC" for ax in axes]


def channel_names(modes):
    ch = [f"pos{h}_{a}" for h in "ABC" for a in "xyz"]
    ch += [f"mass{h}" for h in "ABC"]
    ch += [f"chi{h}_{a}" for h in "ABC" for a in "xyz"]
    for l, m in modes:
        s = f"{l}{'m' if m < 0 else ''}{abs(m)}"
        ch += [f"h{s}_re", f"h{s}_im"]
    return ch


def pack(meta: dict, data: dict):
    """data: channel name -> float array of len numSamples. Returns (bin bytes, meta with checksums)."""
    n = meta["numSamples"]
    blob = b"".join(np.asarray(data[c], dtype="<f4").reshape(n).tobytes() for c in meta["channels"])
    meta = {**meta, "binBytes": len(blob), "binSha256": hashlib.sha256(blob).hexdigest()}
    return blob, meta


def unpack(meta: dict, blob: bytes):
    n = meta["numSamples"]
    arr = np.frombuffer(blob, dtype="<f4")
    assert arr.size == n * len(meta["channels"]), "size mismatch"
    return {c: arr[i * n:(i + 1) * n] for i, c in enumerate(meta["channels"])}
