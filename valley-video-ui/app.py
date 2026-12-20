"""Valley Video UI - localhost interface for local Wan 2.2 in ComfyUI.

Stdlib only. Binds 127.0.0.1 only. Talks to ComfyUI at 127.0.0.1:8188
on the same machine (matt-pc). No cloud calls, no spend, nothing public.

Features: lip-sync (MuseTalk 1.5, optional audio plus video step), single renders, batch renders (many prompts, seed variations,
queued sequentially on the one GPU, pause/cancel pending), real per-job
progress from the ComfyUI websocket (KSampler step value/max) with a
time-based estimate fallback, overall batch progress bar, batch gallery.

Run:  py -3.13 app.py            (then open http://127.0.0.1:8777)
Env:  VALLEY_VIDEO_PORT, COMFYUI_BASE, COMFYUI_OUTPUT
"""
import base64
import json
import os
import re
import shutil
import socket
import subprocess
import struct
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

HOST = "127.0.0.1"
PORT = int(os.environ.get("VALLEY_VIDEO_PORT", "8777"))
COMFY = os.environ.get("COMFYUI_BASE", "http://127.0.0.1:8188").rstrip("/")
OUTPUT_DIR = Path(os.environ.get("COMFYUI_OUTPUT", r"C:\AI\ComfyUI\output"))
HERE = Path(__file__).resolve().parent
JOBS_FILE = HERE / "jobs.json"
STATE_FILE = HERE / "state.json"
CLIENT_ID = "valley-video-ui-" + uuid.uuid4().hex[:12]

RESOLUTIONS = {
    "480x832": (480, 832),
    "832x480": (832, 480),
    "640x640": (640, 640),
    "704x1280": (704, 1280),
    "1280x704": (1280, 704),
}
DEFAULT_NEGATIVE = (
    "blurry, static, frozen, subtitles, watermark, deformed hands, "
    "extra fingers, bad face, distorted eyes, low quality, worst quality, "
    "jpeg artifacts, cluttered background"
)
MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_BATCH_JOBS = 100
MAX_BATCH_LINES = 50
MAX_VARIATIONS = 20
MUSETALK_DIR = Path(os.environ.get("MUSETALK_DIR", r"C:\AI\MuseTalk"))
MUSETALK_PYTHON = Path(os.environ.get(
    "MUSETALK_PYTHON", str(MUSETALK_DIR / ".venv" / "Scripts" / "python.exe")))
MAX_AUDIO_BYTES = 20 * 1024 * 1024
LIPSYNC = {"state": "idle", "message": "", "output": None,
           "started_at": None, "finished_at": None, "video": None,
           "audio": None}

LOCK = threading.RLock()
LIVE = {}          # prompt_id -> {step, step_max, node, updated, phase}
WS_CONNECTED = {"ok": False}
STATE = {"paused": False, "paused_batches": []}


def frames_for_seconds(seconds):
    """Wan length must be 4n+1 frames at 24 fps. 2s -> 49, 5s -> 121."""
    seconds = max(1.0, min(10.0, float(seconds)))
    n = round((seconds * 24 - 1) / 4)
    return int(4 * max(1, n) + 1)


def validate(payload):
    """Return (clean_dict, error_str)."""
    if not payload.get("attest_adult_fictional"):
        return None, "Attestation required: adult fictional characters only."
    prompt = str(payload.get("prompt", "")).strip()
    if not prompt:
        return None, "Prompt is required."
    if len(prompt) > 4000:
        return None, "Prompt too long (4000 chars max)."
    res = str(payload.get("resolution", "480x832"))
    if res not in RESOLUTIONS:
        return None, "Unknown resolution."
    try:
        seconds = float(payload.get("seconds", 2))
        steps = int(payload.get("steps", 20))
        seed = int(payload.get("seed", 42))
        cfg = float(payload.get("cfg", 5.0))
    except (TypeError, ValueError):
        return None, "Seconds, steps, seed and cfg must be numbers."
    if not (1 <= seconds <= 10):
        return None, "Duration must be 1 to 10 seconds."
    if not (5 <= steps <= 50):
        return None, "Steps must be 5 to 50."
    if not (1.0 <= cfg <= 12.0):
        return None, "CFG must be 1 to 12."
    if seed < 0:
        seed = int(time.time()) % 2_147_483_647
    image_name = payload.get("image_name") or None
    if image_name is not None:
        image_name = Path(str(image_name)).name
        if not re.fullmatch(r"[\w.\- ]+", image_name):
            return None, "Bad image name."
    return {
        "prompt": prompt,
        "negative": str(payload.get("negative", DEFAULT_NEGATIVE)).strip()[:2000],
        "resolution": res,
        "seconds": seconds,
        "steps": steps,
        "seed": seed,
        "cfg": cfg,
        "image_name": image_name,
    }, None


def expand_batch(payload):
    """Expand a batch request into a list of clean job dicts.

    Accepts prompts_text (one prompt per line) or prompts (list).
    variations = renders per prompt. seed_mode: increment, random, fixed.
    Returns (jobs, error).
    """
    if not payload.get("attest_adult_fictional"):
        return None, "Attestation required: adult fictional characters only."
    prompts = payload.get("prompts")
    if not prompts:
        text = str(payload.get("prompts_text", ""))
        prompts = [ln.strip() for ln in text.splitlines() if ln.strip()]
    prompts = [str(p).strip() for p in prompts if str(p).strip()]
    if not prompts:
        return None, "Paste at least one prompt, one per line."
    if len(prompts) > MAX_BATCH_LINES:
        return None, f"Too many prompt lines ({MAX_BATCH_LINES} max)."
    try:
        variations = int(payload.get("variations", 1))
    except (TypeError, ValueError):
        return None, "Variations must be a number."
    if not (1 <= variations <= MAX_VARIATIONS):
        return None, f"Variations must be 1 to {MAX_VARIATIONS}."
    total = len(prompts) * variations
    if total > MAX_BATCH_JOBS:
        return None, (f"Batch too big: {total} videos "
                      f"({MAX_BATCH_JOBS} max per batch).")
    seed_mode = str(payload.get("seed_mode", "increment"))
    if seed_mode not in ("increment", "random", "fixed"):
        return None, "Seed mode must be increment, random or fixed."
    base_seed_raw = payload.get("seed", 42)
    jobs = []
    index = 0
    for prompt in prompts:
        for v in range(variations):
            one = dict(payload)
            one["prompt"] = prompt
            if seed_mode == "random":
                one["seed"] = -1
            elif seed_mode == "fixed":
                one["seed"] = base_seed_raw
            else:  # increment from base, wrapping the int32 seed space
                try:
                    base = int(base_seed_raw)
                except (TypeError, ValueError):
                    return None, "Seed must be a number."
                one["seed"] = (base + index) % 2_147_483_647 if base >= 0 else -1
            clean, err = validate(one)
            if err:
                return None, err
            if seed_mode == "random":
                clean["seed"] = uuid.uuid4().int % 2_147_483_647
            jobs.append(clean)
            index += 1
    return jobs, None


def build_workflow(clean):
    width, height = RESOLUTIONS[clean["resolution"]]
    latent = {
        "vae": ["3", 0], "width": width, "height": height,
        "length": frames_for_seconds(clean["seconds"]), "batch_size": 1,
    }
    wf = {
        "1": {"class_type": "UNETLoader", "inputs": {
            "unet_name": "wan2.2_ti2v_5B_fp16.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
            "type": "wan", "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "wan2.2_vae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {
            "text": clean["prompt"], "clip": ["2", 0]}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {
            "text": clean["negative"], "clip": ["2", 0]}},
        "6": {"class_type": "ModelSamplingSD3", "inputs": {
            "model": ["1", 0], "shift": 8.0}},
        "8": {"class_type": "Wan22ImageToVideoLatent", "inputs": latent},
        "9": {"class_type": "KSampler", "inputs": {
            "model": ["6", 0], "positive": ["4", 0], "negative": ["5", 0],
            "latent_image": ["8", 0], "seed": clean["seed"],
            "steps": clean["steps"], "cfg": clean["cfg"],
            "sampler_name": "uni_pc", "scheduler": "simple", "denoise": 1.0}},
        "10": {"class_type": "VAEDecode", "inputs": {
            "samples": ["9", 0], "vae": ["3", 0]}},
        "11": {"class_type": "CreateVideo", "inputs": {
            "images": ["10", 0], "fps": 24.0}},
        "12": {"class_type": "SaveVideo", "inputs": {
            "video": ["11", 0], "filename_prefix": "valley-video-ui",
            "format": "mp4", "codec": "h264"}},
    }
    if clean["image_name"]:
        wf["7"] = {"class_type": "LoadImage", "inputs": {"image": clean["image_name"]}}
        latent["start_image"] = ["7", 0]
    return wf


def est_seconds(clean):
    """Rough render time estimate, calibrated on the Dec 19 test:
    20 steps, 480x832, 49 frames sampled in about 93s warm, plus load."""
    width, height = RESOLUTIONS.get(clean.get("resolution", "480x832"), (480, 832))
    frames = frames_for_seconds(clean.get("seconds", 2))
    scale = (width * height / (480 * 832)) * (frames / 49)
    return 30 + clean.get("steps", 20) * 4.65 * scale


def job_progress(job, live=None, now=None):
    """Percent, phase, step and ETA for one job. Live websocket step data
    wins; otherwise a labelled time estimate."""
    now = now or time.time()
    state = job.get("state", "waiting")
    out = {"percent": 0, "phase": state, "step": None, "step_max": None,
           "eta_seconds": None, "source": "state"}
    if state == "done":
        out.update(percent=100, phase="done", eta_seconds=0)
        return out
    if state in ("cancelled", "error"):
        out.update(percent=0, phase=state)
        return out
    if state == "waiting":
        out.update(percent=0, phase="waiting in batch queue")
        return out
    # running or queued inside ComfyUI
    live = live or {}
    step, step_max = live.get("step"), live.get("step_max")
    node = str(live.get("node") or "")
    if step is not None and step_max:
        frac = max(0.0, min(1.0, step / step_max))
        out.update(percent=round(10 + 80 * frac, 1), phase="sampling",
                   step=step, step_max=step_max, source="live",
                   eta_seconds=int(max(0, (step_max - step)) *
                                   est_seconds(job) / max(1, job.get("steps", 20))))
        return out
    if node in ("10",):
        out.update(percent=92, phase="decoding", source="live", eta_seconds=20)
        return out
    if node in ("11", "12"):
        out.update(percent=96, phase="saving video", source="live", eta_seconds=10)
        return out
    if node:
        out.update(percent=5, phase="loading model and encoding",
                   source="live", eta_seconds=int(est_seconds(job)))
        return out
    started = job.get("started_at") or job.get("queued_at") or now
    elapsed = max(0, now - started)
    expected = est_seconds(job)
    out.update(percent=round(min(90.0, elapsed / expected * 90), 1),
               phase="rendering (estimate)", source="estimate",
               eta_seconds=int(max(0, expected - elapsed)))
    return out


def batch_summaries(jobs, live_map=None, now=None):
    """Overall progress per batch, newest batch first."""
    live_map = live_map or {}
    groups = {}
    order = []
    for job in jobs:
        bid = job.get("batch_id") or job.get("id") or "single"
        if bid not in groups:
            groups[bid] = []
            order.append(bid)
        groups[bid].append(job)
    summaries = []
    for bid in order:
        members = groups[bid]
        active = [j for j in members if j.get("state") != "cancelled"]
        pcts = [job_progress(j, live_map.get(str(j.get("prompt_id"))), now)["percent"]
                for j in active]
        counts = {}
        for j in members:
            counts[j.get("state", "waiting")] = counts.get(j.get("state", "waiting"), 0) + 1
        summaries.append({
            "batch_id": bid,
            "total": len(members),
            "counts": counts,
            "percent": round(sum(pcts) / len(pcts), 1) if pcts else 100,
            "queued_at": max(j.get("queued_at", 0) for j in members),
        })
    summaries.sort(key=lambda s: s["queued_at"], reverse=True)
    return summaries


def comfy_get(path, timeout=15):
    with urllib.request.urlopen(COMFY + path, timeout=timeout) as r:
        return json.load(r)


def comfy_post_json(path, payload, timeout=60):
    req = urllib.request.Request(
        COMFY + path, data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def comfy_upload_image(filename, data):
    boundary = "----valley" + uuid.uuid4().hex
    body = b""
    body += f"--{boundary}\r\n".encode()
    body += (f'Content-Disposition: form-data; name="image"; '
             f'filename="{filename}"\r\n').encode()
    body += b"Content-Type: application/octet-stream\r\n\r\n" + data + b"\r\n"
    body += f"--{boundary}\r\n".encode()
    body += b'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n'
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        COMFY + "/upload/image", data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def load_jobs():
    try:
        jobs = json.loads(JOBS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []
    migrated = False
    for job in jobs:  # migrate pre-batch job records
        if "id" not in job:
            migrated = True
        job.setdefault("id", uuid.uuid4().hex[:12])
        job.setdefault("batch_id", job["id"])
        job.setdefault("batch_index", 0)
        job.setdefault("batch_total", 1)
        if job.get("state") == "queued":
            job["state"] = "running"
    if migrated:
        try:
            save_jobs(jobs)
        except Exception:
            pass
    return jobs


def save_jobs(jobs):
    JOBS_FILE.write_text(json.dumps(jobs[:500], indent=2), encoding="utf-8")


def load_state():
    try:
        saved = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        STATE["paused"] = bool(saved.get("paused"))
        STATE["paused_batches"] = list(saved.get("paused_batches", []))
    except Exception:
        pass


def save_state():
    STATE_FILE.write_text(json.dumps(STATE, indent=2), encoding="utf-8")


def enqueue(clean_list, batch_id=None):
    """Append jobs to the local sequential queue. Returns the batch id.
    The dispatcher sends them to ComfyUI one at a time, after whatever
    is already rendering, so pause and cancel pending really work."""
    batch_id = batch_id or uuid.uuid4().hex[:12]
    with LOCK:
        jobs = load_jobs()
        now = int(time.time())
        for i, clean in enumerate(clean_list):
            jobs.insert(0, {
                "id": uuid.uuid4().hex[:12],
                "batch_id": batch_id,
                "batch_index": i,
                "batch_total": len(clean_list),
                "prompt_id": None,
                "state": "waiting",
                "queued_at": now,
                "started_at": None,
                "finished_at": None,
                "output": None,
                "error": None,
                **clean,
            })
        save_jobs(jobs)
    return batch_id


def cancel_pending(batch_id=None, job_id=None):
    """Cancel waiting jobs, plus any already pending inside ComfyUI.
    A running render is never interrupted here. Returns count cancelled."""
    cancelled = 0
    comfy_delete = []
    with LOCK:
        jobs = load_jobs()
        for job in jobs:
            if batch_id and job.get("batch_id") != batch_id:
                continue
            if job_id and job.get("id") != job_id:
                continue
            if job.get("state") == "waiting":
                job["state"] = "cancelled"
                job["finished_at"] = int(time.time())
                cancelled += 1
            elif job.get("state") == "queued" and job.get("prompt_id"):
                comfy_delete.append(str(job["prompt_id"]))
                job["state"] = "cancelled"
                job["finished_at"] = int(time.time())
                cancelled += 1
        save_jobs(jobs)
    if comfy_delete:
        try:
            comfy_post_json("/queue", {"delete": comfy_delete}, timeout=15)
        except Exception:
            pass
    return cancelled


def gallery_items(limit=60):
    items = []
    if OUTPUT_DIR.is_dir():
        files = [p for p in OUTPUT_DIR.iterdir()
                 if p.is_file() and p.suffix.lower() in (".mp4", ".webm", ".webp", ".gif")]
        files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        for p in files[:limit]:
            st = p.stat()
            items.append({"name": p.name, "bytes": st.st_size,
                          "mtime": int(st.st_mtime)})
    return items


# --- ComfyUI websocket progress (stdlib client, no installs) ---

def _ws_connect():
    parsed = urlparse(COMFY)
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or 8188
    sock = socket.create_connection((host, port), timeout=15)
    key = base64.b64encode(uuid.uuid4().bytes).decode()
    req = (f"GET /ws?clientId={CLIENT_ID} HTTP/1.1\r\n"
           f"Host: {host}:{port}\r\n"
           "Upgrade: websocket\r\nConnection: Upgrade\r\n"
           f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
    sock.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            raise ConnectionError("websocket handshake closed")
        buf += chunk
    head, rest = buf.split(b"\r\n\r\n", 1)
    if b" 101" not in head.split(b"\r\n")[0]:
        raise ConnectionError("websocket handshake refused: " +
                              head.split(b"\r\n")[0].decode(errors="replace"))
    sock.settimeout(90)
    return sock, rest


def _ws_send_frame(sock, opcode, payload=b""):
    mask = uuid.uuid4().bytes[:4]
    header = bytes([0x80 | opcode])
    length = len(payload)
    if length < 126:
        header += bytes([0x80 | length])
    elif length < 65536:
        header += bytes([0x80 | 126]) + struct.pack(">H", length)
    else:
        header += bytes([0x80 | 127]) + struct.pack(">Q", length)
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    sock.sendall(header + mask + masked)


def _ws_frames(buf):
    """Return ([(opcode, payload, fin)], leftover) for complete frames."""
    frames = []
    while True:
        if len(buf) < 2:
            return frames, buf
        fin_op, b1 = buf[0], buf[1]
        opcode = fin_op & 0x0F
        length = b1 & 0x7F
        offset = 2
        if length == 126:
            if len(buf) < offset + 2:
                return frames, buf
            length = struct.unpack(">H", buf[offset:offset + 2])[0]
            offset += 2
        elif length == 127:
            if len(buf) < offset + 8:
                return frames, buf
            length = struct.unpack(">Q", buf[offset:offset + 8])[0]
            offset += 8
        if b1 & 0x80:  # masked (servers should not, handle anyway)
            if len(buf) < offset + 4:
                return frames, buf
            mask = buf[offset:offset + 4]
            offset += 4
        else:
            mask = None
        if len(buf) < offset + length:
            return frames, buf
        payload = buf[offset:offset + length]
        if mask:
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        buf = buf[offset + length:]
        frames.append((opcode, payload, bool(fin_op & 0x80)))


def handle_ws_message(msg):
    mtype = msg.get("type")
    data = msg.get("data") or {}
    pid = str(data.get("prompt_id") or "")
    if not pid:
        return
    with LOCK:
        entry = LIVE.setdefault(pid, {})
        entry["updated"] = time.time()
        if mtype == "progress":
            entry["step"] = data.get("value")
            entry["step_max"] = data.get("max")
            entry["node"] = str(data.get("node") or "9")
        elif mtype == "executing":
            entry["node"] = str(data.get("node") or "")
        elif mtype in ("execution_success", "execution_error",
                       "execution_interrupted"):
            entry["node"] = ""
            entry["finished"] = mtype


def ws_loop():
    while True:
        try:
            sock, buf = _ws_connect()
            WS_CONNECTED["ok"] = True
            fragments = b""
            while True:
                frames, buf = _ws_frames(buf)
                for opcode, payload, fin in frames:
                    if opcode == 9:      # ping -> pong
                        _ws_send_frame(sock, 10, payload)
                    elif opcode == 8:    # close
                        raise ConnectionError("websocket closed by ComfyUI")
                    elif opcode in (0, 1, 2):
                        fragments += payload
                        if fin:
                            try:
                                handle_ws_message(json.loads(fragments))
                            except Exception:
                                pass
                            fragments = b""
                chunk = sock.recv(65536)
                if not chunk:
                    raise ConnectionError("websocket stream ended")
                buf += chunk
        except Exception:
            WS_CONNECTED["ok"] = False
            time.sleep(5)


# --- sequential dispatcher + state sync ---

def sync_jobs():
    """Refresh dispatched jobs from ComfyUI queue/history. Returns the
    ComfyUI queue dict, or None if ComfyUI is unreachable."""
    try:
        queue = comfy_get("/queue", timeout=8)
    except Exception:
        return None
    running_ids = {str(x[1]) for x in queue.get("queue_running", []) if len(x) > 1}
    pending_ids = {str(x[1]) for x in queue.get("queue_pending", []) if len(x) > 1}
    with LOCK:
        jobs = load_jobs()
        changed = False
        for job in jobs:
            pid = str(job.get("prompt_id") or "")
            if not pid or job.get("state") not in ("running", "queued"):
                continue
            if pid in running_ids:
                if job["state"] != "running":
                    job["state"] = "running"
                    changed = True
            elif pid in pending_ids:
                if job["state"] != "queued":
                    job["state"] = "queued"
                    changed = True
            else:
                try:
                    hist = comfy_get(f"/history/{pid}", timeout=8)
                except Exception:
                    continue
                if pid in hist:
                    entry = hist[pid]
                    status = entry.get("status", {})
                    job["finished_at"] = int(time.time())
                    if status.get("status_str") == "error":
                        job["state"] = "error"
                        job["error"] = "ComfyUI reported an execution error."
                    else:
                        job["state"] = "done"
                        for node_out in (entry.get("outputs") or {}).values():
                            for key in ("videos", "gifs", "images"):
                                files = node_out.get(key) or []
                                if files:
                                    job["output"] = Path(
                                        files[0].get("filename", "")).name
                                    break
                            if job["output"]:
                                break
                    changed = True
        if changed:
            save_jobs(jobs)
    return queue


def dispatcher_loop():
    """Send waiting jobs to ComfyUI one at a time. Waits while any other
    render is running or pending, so an in-progress render is never
    interrupted and the GPU stays sequential."""
    while True:
        try:
            queue = sync_jobs()
            if queue is not None and not STATE["paused"]:
                busy = bool(queue.get("queue_running") or
                            queue.get("queue_pending"))
                if not busy:
                    with LOCK:
                        jobs = load_jobs()
                        waiting = [j for j in jobs
                                   if j.get("state") == "waiting"
                                   and j.get("batch_id") not in
                                   STATE["paused_batches"]]
                        waiting.sort(key=lambda j: (j.get("queued_at", 0),
                                                    j.get("batch_index", 0)))
                        nxt = waiting[0] if waiting else None
                    if nxt:
                        res = comfy_post_json("/prompt", {
                            "prompt": build_workflow(nxt),
                            "client_id": CLIENT_ID})
                        pid = res.get("prompt_id")
                        with LOCK:
                            jobs = load_jobs()
                            for job in jobs:
                                if job.get("id") == nxt.get("id"):
                                    if pid:
                                        job["prompt_id"] = pid
                                        job["state"] = "running"
                                        job["started_at"] = int(time.time())
                                    else:
                                        job["state"] = "error"
                                        job["error"] = f"ComfyUI rejected: {res}"
                            save_jobs(jobs)
        except Exception:
            pass
        time.sleep(2)


def musetalk_status():
    """Installed means repo, venv python and 1.5 weights all present."""
    checks = {
        "dir": MUSETALK_DIR.is_dir(),
        "python": MUSETALK_PYTHON.is_file(),
        "unet": (MUSETALK_DIR / "models" / "musetalkV15" / "unet.pth").is_file(),
        "config": (MUSETALK_DIR / "models" / "musetalkV15" / "musetalk.json").is_file(),
    }
    return {"installed": all(checks.values()), "checks": checks,
            "dir": str(MUSETALK_DIR)}


def validate_lipsync(payload):
    """Return (clean, error). Video must be a gallery clip, audio an
    uploaded mp3/wav/m4a/ogg, attestation required (same guardrails)."""
    if not payload.get("attest_adult_fictional"):
        return None, "Attestation required: adult fictional characters only."
    video = Path(str(payload.get("video_name", ""))).name
    if not video or Path(video).suffix.lower() not in (".mp4", ".webm"):
        return None, "Pick a gallery video clip first."
    if not (OUTPUT_DIR / video).is_file():
        return None, "That video is not in the ComfyUI output folder."
    audio = Path(str(payload.get("audio_name", ""))).name
    if not audio or Path(audio).suffix.lower() not in (
            ".mp3", ".wav", ".m4a", ".ogg"):
        return None, "Upload an audio file (mp3, wav, m4a or ogg)."
    if not payload.get("audio_base64"):
        return None, "Upload an audio file (mp3, wav, m4a or ogg)."
    try:
        bbox_shift = int(payload.get("bbox_shift", 0))
    except (TypeError, ValueError):
        return None, "Mouth shift must be a number."
    if not (-20 <= bbox_shift <= 20):
        return None, "Mouth shift must be -20 to 20."
    return {"video_name": video, "audio_name": audio,
            "bbox_shift": bbox_shift}, None


def lipsync_command(clean, audio_path, result_dir, config_path):
    """MuseTalk 1.5 normal inference command (Windows form)."""
    return [str(MUSETALK_PYTHON), "-m", "scripts.inference",
            "--inference_config", str(config_path),
            "--result_dir", str(result_dir),
            "--unet_model_path", "models/musetalkV15/unet.pth",
            "--unet_config", "models/musetalkV15/musetalk.json",
            "--version", "v15", "--fps", "24",
            "--ffmpeg_path", os.environ.get(
                "FFMPEG_PATH", r"C:\ProgramData\chocolatey\bin"),
            "--use_float16"]


def run_lipsync(clean, audio_bytes):
    """Background worker: one MuseTalk job at a time, result copied
    into the ComfyUI output folder so it shows in the gallery."""
    job_id = uuid.uuid4().hex[:10]
    work = MUSETALK_DIR / "results" / f"valley-{job_id}"
    try:
        work.mkdir(parents=True, exist_ok=True)
        audio_path = work / clean["audio_name"]
        audio_path.write_bytes(audio_bytes)
        video_path = (OUTPUT_DIR / clean["video_name"]).resolve()
        config_path = work / "inference.yaml"
        config_path.write_text(
            "task_0:\n"
            '  video_path: "' + str(video_path).replace("\\", "/") + '"\n'
            '  audio_path: "' + str(audio_path.resolve()).replace("\\", "/") + '"\n'
            f"  bbox_shift: {clean['bbox_shift']}\n",
            encoding="utf-8")
        with LOCK:
            LIPSYNC.update(state="running",
                           message="MuseTalk 1.5 lip-sync running on the RTX 3060.",
                           output=None, started_at=int(time.time()),
                           finished_at=None, video=clean["video_name"],
                           audio=clean["audio_name"])
        proc = subprocess.run(
            lipsync_command(clean, audio_path, work, config_path),
            cwd=str(MUSETALK_DIR), capture_output=True, text=True,
            env={**os.environ, "PYTHONUTF8": "1",
                 "PYTHONIOENCODING": "utf-8"},
            timeout=3600)
        (work / "musetalk.log").write_text(
            (proc.stdout or "") + "\n" + (proc.stderr or ""), encoding="utf-8")
        outputs = sorted(work.rglob("*.mp4"),
                         key=lambda p: p.stat().st_mtime, reverse=True)
        if proc.returncode != 0 or not outputs:
            tail = ((proc.stderr or proc.stdout or "")[-600:]).strip()
            raise RuntimeError(f"MuseTalk failed (exit {proc.returncode}). {tail}")
        final_name = f"valley-lipsync-{job_id}.mp4"
        shutil.copyfile(outputs[0], OUTPUT_DIR / final_name)
        with LOCK:
            LIPSYNC.update(state="done", output=final_name,
                           message=f"Lip-sync done: {final_name}",
                           finished_at=int(time.time()))
    except Exception as e:
        with LOCK:
            LIPSYNC.update(state="error", message=str(e)[:800],
                           finished_at=int(time.time()))



PAGE = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Valley Video UI - Local Wan 2.2</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#070b1e;color:#fff}
header{padding:20px 28px 8px}
h1{margin:0;font-size:30px;letter-spacing:.5px}
h1 .pink{color:#ff4fa3} h1 .cyan{color:#38e1ff}
.sub{color:#b9c4ff;margin-top:4px}
main{display:grid;grid-template-columns:minmax(340px,520px) 1fr;gap:20px;padding:16px 28px 32px}
@media(max-width:900px){main{grid-template-columns:1fr}}
.card{background:#101736;border:1px solid #26306b;border-radius:14px;padding:18px}
label{display:block;font-weight:600;margin:14px 0 6px}
textarea,input,select{width:100%;background:#0a0f2c;color:#fff;border:1px solid #33408a;
border-radius:9px;padding:10px;font:inherit}
textarea{min-height:96px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
button{background:#ff4fa3;color:#fff;border:0;border-radius:10px;padding:13px 18px;
font:inherit;font-weight:700;cursor:pointer;width:100%;margin-top:18px}
button:disabled{opacity:.45;cursor:not-allowed}
button.ghost{background:#1a2250;width:auto;padding:8px 14px;margin:8px 8px 0 0}
button.cyan{background:#0e5a73}
.guard{background:#2a1030;border:1px solid #7a2b63;border-radius:10px;padding:12px;
font-size:14px;line-height:1.5;margin-top:16px}
.attest{display:flex;gap:10px;align-items:flex-start;font-weight:500}
.attest input{width:auto;margin-top:4px}
#status,#batchStatus{white-space:pre-wrap;color:#b9c4ff;font-size:14px;margin-top:12px}
.pill{display:inline-block;background:#1a2250;border:1px solid #33408a;border-radius:999px;
padding:3px 12px;font-size:13px;margin-right:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}
.grid figure{margin:0;background:#0a0f2c;border:1px solid #26306b;border-radius:12px;overflow:hidden}
.grid video,.grid img{width:100%;display:block;aspect-ratio:9/12;object-fit:cover;background:#000}
.grid figcaption{padding:8px 10px;font-size:12px;color:#b9c4ff;word-break:break-all}
#preview{max-width:180px;border-radius:10px;margin-top:8px;display:none}
h2{margin:0 0 12px;font-size:20px}
.job{border-top:1px solid #26306b;padding:9px 0;font-size:14px;color:#dbe2ff}
.bar{background:#0a0f2c;border:1px solid #33408a;border-radius:999px;height:16px;
overflow:hidden;margin:6px 0 4px}
.bar>div{height:100%;background:linear-gradient(90deg,#38e1ff,#ff4fa3);
width:0%;transition:width .6s ease}
.bar.big{height:22px}
.meta{font-size:12px;color:#b9c4ff}
footer{padding:0 28px 26px;color:#8b96d9;font-size:13px}
</style></head><body>
<header>
<h1><span class="pink">Valley</span> Video UI <span class="cyan">- Local Wan 2.2</span></h1>
<div class="sub">MattyJacks x GiveGigs. Runs on your RTX 3060 through ComfyUI.
No cloud filter, no per-render cost. DIE TRYING!!!</div>
<div style="margin-top:10px"><span class="pill" id="comfyPill">ComfyUI: checking</span>
<span class="pill" id="queuePill">Queue: -</span>
<span class="pill" id="wsPill">Progress feed: checking</span></div>
</header>
<main>
<section>
<div class="card">
<h2>Create a clip</h2>
<label for="prompt">Prompt</label>
<textarea id="prompt">A fictional adult woman, age 21, with long blonde hair and a black gaming headset smiles, blinks and talks to the camera like a lively streamer in a dark neon pink and cyan studio. Smooth natural motion, cinematic lighting.</textarea>
<label for="negative">Negative prompt</label>
<textarea id="negative" style="min-height:64px">__NEGATIVE__</textarea>
<label for="image">Start image (optional, image-to-video)</label>
<input type="file" id="image" accept="image/png,image/jpeg,image/webp">
<img id="preview" alt="Start image preview">
<button class="ghost" id="clearImage" type="button">Clear image</button>
<div class="row">
<div><label for="seconds">Duration (seconds)</label>
<input type="number" id="seconds" min="1" max="10" step="0.5" value="2"></div>
<div><label for="resolution">Resolution</label>
<select id="resolution">
<option value="480x832" selected>480 x 832 vertical (fast draft)</option>
<option value="832x480">832 x 480 wide</option>
<option value="640x640">640 x 640 square</option>
<option value="704x1280">704 x 1280 vertical (slow)</option>
<option value="1280x704">1280 x 704 wide (slow)</option>
</select></div>
</div>
<div class="row">
<div><label for="steps">Steps</label>
<input type="number" id="steps" min="5" max="50" value="20"></div>
<div><label for="seed">Seed (-1 = random)</label>
<input type="number" id="seed" value="42"></div>
</div>
<div class="row">
<div><label for="cfg">CFG</label>
<input type="number" id="cfg" min="1" max="12" step="0.5" value="5"></div>
<div><label>Frame rate</label><input value="24 fps (fixed)" disabled></div>
</div>
<div class="guard"><strong>Guardrails.</strong> Adult fictional characters age 21
and over only. No real-person impersonation: do not upload or describe a real
person, celebrity, influencer or creator as if they were the character.
No minors, no non-consensual scenarios. Label AI-generated video when you
share it. Localhost only: this page never leaves your PC.
<label class="attest"><input type="checkbox" id="attest">
<span>I confirm this clip uses adult fictional characters only and does not
impersonate any real person.</span></label></div>
<button id="queueBtn" type="button">Queue render</button>
<div id="status"></div>
</div>
<div class="card" style="margin-top:20px">
<h2>Batch: many videos at once</h2>
<label for="batchPrompts">Prompts, one per line</label>
<textarea id="batchPrompts" style="min-height:150px" placeholder="One prompt per line. Each line becomes a video. Uses the settings and start image above."></textarea>
<div class="row">
<div><label for="variations">Variations per prompt</label>
<input type="number" id="variations" min="1" max="20" value="1"></div>
<div><label for="seedMode">Seed mode</label>
<select id="seedMode">
<option value="increment" selected>Increment from seed above</option>
<option value="random">Random every video</option>
<option value="fixed">Same seed every video</option>
</select></div>
</div>
<div class="meta" id="batchCount" style="margin-top:8px"></div>
<button class="cyan" id="batchBtn" type="button">Queue batch</button>
<div>
<button class="ghost" id="pauseBtn" type="button">Pause queue</button>
<button class="ghost" id="resumeBtn" type="button">Resume queue</button>
<button class="ghost" id="cancelBtn" type="button">Cancel pending batch</button>
</div>
<div id="batchStatus"></div>
</div>

<div class="card" style="margin-top:20px">
<h2>Lip-sync: MuseTalk 1.5</h2>
<div class="meta">Optional step after a render. Pick a finished gallery clip,
add a voice file (Kyla, Kokoro, Qwen), and MuseTalk repaints the mouth to
match the audio on your RTX 3060. One GPU job at a time: it will not start
while Wan is rendering.</div>
<label for="lipVideo">Gallery video</label>
<select id="lipVideo"></select>
<label for="lipAudio">Voice audio (mp3 or wav)</label>
<input type="file" id="lipAudio" accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.ogg">
<div class="row">
<div><label for="lipShift">Mouth shift (bbox_shift)</label>
<input type="number" id="lipShift" min="-20" max="20" value="0"></div>
<div><label>MuseTalk</label><input id="lipInstalled" value="checking" disabled></div>
</div>
<button class="cyan" id="lipBtn" type="button">Lip-sync this clip</button>
<div id="lipStatus"></div>
<div class="bar big" id="lipBarWrap" style="display:none"><div id="lipBar"></div></div>
<div id="lipResult"></div>
</div>
</section>
<section>
<div class="card"><h2>Batch progress</h2>
<div id="batchProgress">No batch yet. Queue a batch and watch it here.</div></div>
<div class="card" style="margin-top:20px"><h2>Queue and jobs</h2>
<div id="jobs">No jobs queued from this page yet.</div></div>
<div class="card" style="margin-top:20px"><h2>Batch gallery</h2>
<div class="grid" id="batchGallery">Finished batch videos land here.</div></div>
<div class="card" style="margin-top:20px"><h2>Gallery</h2>
<div class="grid" id="gallery">Loading gallery.</div></div>
</section>
</main>
<footer>Valley Video UI - Wan 2.2 TI2V-5B in ComfyUI at 127.0.0.1:8188.
One big GPU job at a time: batches render sequentially, and a render already
running is never interrupted. Pause and cancel only affect pending videos.
First render after a ComfyUI restart pays the model load cost.</footer>
<script>
const $=id=>document.getElementById(id);
let imageData=null,imageName=null,latestBatch=null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",
  ">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtEta=s=>s==null?"":(s>=60?("about "+Math.ceil(s/60)+" min left")
  :("about "+Math.max(1,Math.round(s))+" sec left"));
$("image").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f)return;
  imageName=f.name;
  const r=new FileReader();
  r.onload=()=>{imageData=r.result;$("preview").src=r.result;$("preview").style.display="block";};
  r.readAsDataURL(f);
});
$("clearImage").onclick=()=>{imageData=null;imageName=null;$("image").value="";
  $("preview").style.display="none";};
function settings(){
  return {negative:$("negative").value,
    seconds:parseFloat($("seconds").value),resolution:$("resolution").value,
    steps:parseInt($("steps").value),seed:parseInt($("seed").value),
    cfg:parseFloat($("cfg").value),attest_adult_fictional:$("attest").checked,
    image_name:imageName,image_base64:imageData};
}
function batchTotal(){
  const lines=$("batchPrompts").value.split("\n").filter(x=>x.trim()).length;
  const v=parseInt($("variations").value)||1;
  $("batchCount").textContent=lines?("That is "+lines+" prompt(s) x "+v+
    " variation(s) = "+(lines*v)+" video(s), rendered one at a time."):"";
}
$("batchPrompts").addEventListener("input",batchTotal);
$("variations").addEventListener("input",batchTotal);
async function post(path,body){
  const r=await fetch(path,{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  return [r,await r.json()];
}
async function refresh(){
  try{
    const s=await (await fetch("/api/status")).json();
    $("comfyPill").textContent=s.comfy_ok?("ComfyUI: up ("+s.version+")"):"ComfyUI: DOWN";
    $("queuePill").textContent="Queue: "+s.running+" running, "+s.pending+
      " pending"+(s.paused?", PAUSED":"");
    $("wsPill").textContent="Progress feed: "+(s.ws_ok?"live":"estimate mode");
    const lip=s.lipsync||{};
    $("lipInstalled").value=(s.musetalk&&s.musetalk.installed)
      ?"MuseTalk 1.5 ready":"MuseTalk not installed yet";
    if(lip.state&&lip.state!=="idle"){
      $("lipStatus").textContent="Lip-sync "+lip.state+": "+(lip.message||"");
      $("lipBarWrap").style.display="block";
      const el=lip.started_at?(Date.now()/1000-lip.started_at):0;
      $("lipBar").style.width=(lip.state==="done"?100:
        lip.state==="error"?0:Math.min(90,10+el/3))+"%";
      $("lipResult").innerHTML=(lip.state==="done"&&lip.output)
        ?'<video src="/media/'+encodeURIComponent(lip.output)+
          '" controls preload="metadata" style="width:100%;border-radius:12px;margin-top:10px"></video>'
        :"";
    }
    const batches=s.batches||[];
    latestBatch=batches.length?batches[0].batch_id:null;
    $("batchProgress").innerHTML=batches.length?batches.slice(0,3).map(b=>{
      const c=b.counts||{};
      const bits=Object.keys(c).map(k=>c[k]+" "+k).join(", ");
      return '<div class="job"><strong>Batch '+esc(b.batch_id)+'</strong> - '+
        b.total+" video(s): "+esc(bits)+
        '<div class="bar big"><div style="width:'+b.percent+'%"></div></div>'+
        '<div class="meta">Overall '+b.percent+"% complete</div></div>";
    }).join(""):"No batch yet. Queue a batch and watch it here.";
    const jobs=s.jobs||[];
    $("jobs").innerHTML=jobs.length?jobs.map(j=>{
      const p=j.progress||{percent:0,phase:j.state};
      const step=(p.step!=null)?(" step "+p.step+" of "+p.step_max):"";
      return '<div class="job"><strong>'+esc(j.state)+'</strong> - '+
        esc(j.resolution)+", "+j.seconds+"s, "+j.steps+" steps, seed "+j.seed+
        (j.batch_total>1?(" - batch "+(j.batch_index+1)+" of "+j.batch_total):"")+
        '<div class="bar"><div style="width:'+p.percent+'%"></div></div>'+
        '<div class="meta">'+p.percent+"% - "+esc(p.phase)+step+
        (p.eta_seconds?" - "+fmtEta(p.eta_seconds):"")+
        (p.source==="estimate"?" (time estimate)":"")+"</div>"+
        esc(j.prompt.slice(0,140))+"</div>";
    }).join(""):"No jobs queued from this page yet.";
    const done=jobs.filter(j=>j.state==="done"&&j.output);
    $("batchGallery").innerHTML=done.length?done.map(j=>{
      const src="/media/"+encodeURIComponent(j.output);
      return "<figure><video src=\""+src+"\" controls preload=\"metadata\"></video>"+
        "<figcaption>Batch "+esc(j.batch_id)+" #"+(j.batch_index+1)+"<br>"+
        esc(j.prompt.slice(0,110))+"<br>"+esc(j.output)+"</figcaption></figure>";
    }).join(""):"Finished batch videos land here.";
  }catch(e){$("comfyPill").textContent="ComfyUI: unreachable";}
  try{
    const g=await (await fetch("/api/gallery")).json();
    const lipSel=$("lipVideo");const keep=lipSel.value;
    lipSel.innerHTML=g.items.filter(i=>i.name.endsWith(".mp4")).map(i=>
      '<option value="'+esc(i.name)+'">'+esc(i.name)+"</option>").join("");
    if(keep)lipSel.value=keep;
    $("gallery").innerHTML=g.items.length?g.items.map(i=>{
      const src="/media/"+encodeURIComponent(i.name);
      const media=i.name.endsWith(".mp4")||i.name.endsWith(".webm")
        ?'<video src="'+src+'" controls preload="metadata"></video>'
        :'<img src="'+src+'" alt="">';
      return "<figure>"+media+"<figcaption>"+esc(i.name)+" ("+
        Math.round(i.bytes/1024)+" KB)</figcaption></figure>";
    }).join(""):"No clips in the ComfyUI output folder yet.";
  }catch(e){}
}
$("queueBtn").onclick=async()=>{
  const btn=$("queueBtn");btn.disabled=true;
  $("status").textContent="Queueing.";
  try{
    const [r,j]=await post("/api/queue",
      Object.assign({prompt:$("prompt").value},settings()));
    $("status").textContent=r.ok
      ?("Queued as batch "+j.batch_id+". It renders after anything already "+
        "running. Watch the progress bar.")
      :("Error: "+(j.error||r.status));
  }catch(e){$("status").textContent="Error: "+e;}
  btn.disabled=false;refresh();
};
$("batchBtn").onclick=async()=>{
  const btn=$("batchBtn");btn.disabled=true;
  $("batchStatus").textContent="Queueing batch.";
  try{
    const [r,j]=await post("/api/batch",Object.assign({
      prompts_text:$("batchPrompts").value,
      variations:parseInt($("variations").value),
      seed_mode:$("seedMode").value},settings()));
    $("batchStatus").textContent=r.ok
      ?("Batch "+j.batch_id+" queued: "+j.count+" video(s), sequential. "+
        "Pause or cancel pending any time.")
      :("Error: "+(j.error||r.status));
  }catch(e){$("batchStatus").textContent="Error: "+e;}
  btn.disabled=false;refresh();
};
$("pauseBtn").onclick=async()=>{await post("/api/pause",{paused:true});
  $("batchStatus").textContent="Queue paused. The running render finishes; "+
    "pending videos wait.";refresh();};
$("resumeBtn").onclick=async()=>{await post("/api/pause",{paused:false});
  $("batchStatus").textContent="Queue resumed.";refresh();};
$("cancelBtn").onclick=async()=>{
  if(!latestBatch){$("batchStatus").textContent="No batch to cancel.";return;}
  const [r,j]=await post("/api/cancel",{batch_id:latestBatch});
  $("batchStatus").textContent=r.ok
    ?("Cancelled "+j.cancelled+" pending video(s). Running render untouched.")
    :("Error: "+(j.error||r.status));
  refresh();};
let lipAudioData=null,lipAudioName=null;
$("lipAudio").addEventListener("change",e=>{
  const f=e.target.files[0];if(!f)return;lipAudioName=f.name;
  const r=new FileReader();r.onload=()=>{lipAudioData=r.result;};
  r.readAsDataURL(f);});
$("lipBtn").onclick=async()=>{
  const btn=$("lipBtn");btn.disabled=true;
  $("lipStatus").textContent="Starting lip-sync.";
  try{
    const [r,j]=await post("/api/lipsync",{video_name:$("lipVideo").value,
      audio_name:lipAudioName,audio_base64:lipAudioData,
      bbox_shift:parseInt($("lipShift").value),
      attest_adult_fictional:$("attest").checked});
    $("lipStatus").textContent=r.ok
      ?"Lip-sync running. Watch the bar; the result lands in the gallery."
      :("Error: "+(j.error||r.status));
  }catch(e){$("lipStatus").textContent="Error: "+e;}
  btn.disabled=false;refresh();};
refresh();setInterval(refresh,2000);
</script></body></html>
""".replace("__NEGATIVE__", DEFAULT_NEGATIVE)



def prepare_image(payload, clean_list):
    """Upload the optional start image once, share it across the batch.
    Returns an error string or None."""
    if payload.get("image_base64") and clean_list and clean_list[0]["image_name"]:
        raw = str(payload["image_base64"])
        if "," in raw:
            raw = raw.split(",", 1)[1]
        data = base64.b64decode(raw)
        if len(data) > MAX_IMAGE_BYTES:
            return "image over 20 MB"
        up = comfy_upload_image(clean_list[0]["image_name"], data)
        name = up.get("name", clean_list[0]["image_name"])
        for clean in clean_list:
            clean["image_name"] = name
    return None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/":
            data = PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif path == "/api/status":
            queue = sync_jobs()
            with LOCK:
                jobs = load_jobs()
                live_map = dict(LIVE)
            now = time.time()
            shown = sorted(jobs, key=lambda j: (-j.get("queued_at", 0),
                                                j.get("batch_index", 0)))[:60]
            for job in shown:
                job["progress"] = job_progress(
                    job, live_map.get(str(job.get("prompt_id"))), now)
            out = {"comfy_ok": queue is not None, "version": None,
                   "running": 0, "pending": 0, "jobs": shown,
                   "batches": batch_summaries(jobs, live_map, now)[:10],
                   "paused": STATE["paused"],
                   "paused_batches": STATE["paused_batches"],
                   "ws_ok": WS_CONNECTED["ok"],
                   "lipsync": dict(LIPSYNC),
                   "musetalk": musetalk_status()}
            if queue is not None:
                out["running"] = len(queue.get("queue_running", []))
                out["pending"] = len(queue.get("queue_pending", [])) + \
                    sum(1 for j in jobs if j.get("state") == "waiting")
                try:
                    stats = comfy_get("/system_stats", timeout=8)
                    out["version"] = stats.get("system", {}).get("comfyui_version")
                except Exception:
                    pass
            self.send_json(out)
        elif path == "/api/gallery":
            self.send_json({"items": gallery_items()})
        elif path.startswith("/media/"):
            name = Path(unquote(path[len("/media/"):])).name
            target = OUTPUT_DIR / name
            if not target.is_file() or target.suffix.lower() not in (
                    ".mp4", ".webm", ".webp", ".gif"):
                self.send_json({"error": "not found"}, 404)
                return
            data = target.read_bytes()
            ctype = {".mp4": "video/mp4", ".webm": "video/webm",
                     ".webp": "image/webp", ".gif": "image/gif"}[target.suffix.lower()]
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif path == "/api/health":
            self.send_json({"ok": True, "service": "valley-video-ui",
                            "comfy": COMFY, "ws_ok": WS_CONNECTED["ok"],
                            "paused": STATE["paused"],
                            "lipsync": LIPSYNC["state"],
                            "musetalk_installed": musetalk_status()["installed"]})
        else:
            self.send_json({"error": "not found"}, 404)

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/queue", "/api/batch", "/api/pause", "/api/cancel",
                        "/api/lipsync"):
            self.send_json({"error": "not found"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > MAX_IMAGE_BYTES * 2:
                self.send_json({"error": "request too large"}, 413)
                return
            payload = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            self.send_json({"error": "bad JSON"}, 400)
            return
        try:
            if path == "/api/pause":
                with LOCK:
                    batch_id = payload.get("batch_id")
                    if batch_id:
                        paused = set(STATE["paused_batches"])
                        if payload.get("paused"):
                            paused.add(str(batch_id))
                        else:
                            paused.discard(str(batch_id))
                        STATE["paused_batches"] = sorted(paused)
                    else:
                        STATE["paused"] = bool(payload.get("paused"))
                    save_state()
                self.send_json({"ok": True, "paused": STATE["paused"],
                                "paused_batches": STATE["paused_batches"]})
                return
            if path == "/api/lipsync":
                clean, err = validate_lipsync(payload)
                if err:
                    self.send_json({"error": err}, 400)
                    return
                if not musetalk_status()["installed"]:
                    self.send_json({"error": "MuseTalk 1.5 is not installed "
                                    "at " + str(MUSETALK_DIR)}, 503)
                    return
                if LIPSYNC["state"] == "running":
                    self.send_json({"error": "A lip-sync job is already "
                                    "running."}, 409)
                    return
                try:
                    queue = comfy_get("/queue", timeout=8)
                    if queue.get("queue_running") or queue.get("queue_pending"):
                        self.send_json({"error": "Wan is rendering. Lip-sync "
                                        "waits for the GPU to be free."}, 409)
                        return
                except Exception:
                    pass
                raw = str(payload["audio_base64"])
                if "," in raw:
                    raw = raw.split(",", 1)[1]
                audio_bytes = base64.b64decode(raw)
                if len(audio_bytes) > MAX_AUDIO_BYTES:
                    self.send_json({"error": "audio over 20 MB"}, 413)
                    return
                with LOCK:
                    LIPSYNC.update(state="running", message="Starting.",
                                   output=None, started_at=int(time.time()))
                threading.Thread(target=run_lipsync,
                                 args=(clean, audio_bytes),
                                 daemon=True).start()
                self.send_json({"ok": True, "state": "running"})
                return
            if path == "/api/cancel":
                count = cancel_pending(batch_id=payload.get("batch_id"),
                                       job_id=payload.get("job_id"))
                self.send_json({"ok": True, "cancelled": count})
                return
            if path == "/api/batch":
                clean_list, err = expand_batch(payload)
            else:
                clean, err = validate(payload)
                clean_list = [clean] if clean else None
            if err:
                self.send_json({"error": err}, 400)
                return
            err = prepare_image(payload, clean_list)
            if err:
                self.send_json({"error": err}, 413)
                return
            batch_id = enqueue(clean_list)
            self.send_json({"ok": True, "batch_id": batch_id,
                            "count": len(clean_list)})
        except urllib.error.URLError as e:
            self.send_json({"error": f"ComfyUI unreachable at {COMFY}: {e}"}, 502)
        except Exception as e:
            self.send_json({"error": str(e)}, 500)


def main():
    load_state()
    threading.Thread(target=ws_loop, daemon=True).start()
    threading.Thread(target=dispatcher_loop, daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Valley Video UI at http://{HOST}:{PORT} (ComfyUI {COMFY})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
