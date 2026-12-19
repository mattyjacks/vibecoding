"""Valley Video UI - localhost interface for local Wan 2.2 in ComfyUI.

Stdlib only. Binds 127.0.0.1 only. Talks to ComfyUI at 127.0.0.1:8188
on the same machine (matt-pc). No cloud calls, no spend, nothing public.

Run:  py -3.13 app.py            (then open http://127.0.0.1:8777)
Env:  VALLEY_VIDEO_PORT, COMFYUI_BASE, COMFYUI_OUTPUT
"""
import base64
import json
import os
import re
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
        return json.loads(JOBS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_job(job):
    jobs = load_jobs()
    jobs.insert(0, job)
    JOBS_FILE.write_text(json.dumps(jobs[:100], indent=2), encoding="utf-8")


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
button.ghost{background:#1a2250;width:auto;padding:8px 14px;margin:8px 0 0}
.guard{background:#2a1030;border:1px solid #7a2b63;border-radius:10px;padding:12px;
font-size:14px;line-height:1.5;margin-top:16px}
.attest{display:flex;gap:10px;align-items:flex-start;font-weight:500}
.attest input{width:auto;margin-top:4px}
#status{white-space:pre-wrap;color:#b9c4ff;font-size:14px;margin-top:12px}
.pill{display:inline-block;background:#1a2250;border:1px solid #33408a;border-radius:999px;
padding:3px 12px;font-size:13px;margin-right:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}
.grid figure{margin:0;background:#0a0f2c;border:1px solid #26306b;border-radius:12px;overflow:hidden}
.grid video,.grid img{width:100%;display:block;aspect-ratio:9/12;object-fit:cover;background:#000}
.grid figcaption{padding:8px 10px;font-size:12px;color:#b9c4ff;word-break:break-all}
#preview{max-width:180px;border-radius:10px;margin-top:8px;display:none}
h2{margin:0 0 12px;font-size:20px}
.job{border-top:1px solid #26306b;padding:9px 0;font-size:14px;color:#dbe2ff}
footer{padding:0 28px 26px;color:#8b96d9;font-size:13px}
</style></head><body>
<header>
<h1><span class="pink">Valley</span> Video UI <span class="cyan">- Local Wan 2.2</span></h1>
<div class="sub">MattyJacks x GiveGigs. Runs on your RTX 3060 through ComfyUI.
No cloud filter, no per-render cost. DIE TRYING!!!</div>
<div style="margin-top:10px"><span class="pill" id="comfyPill">ComfyUI: checking</span>
<span class="pill" id="queuePill">Queue: -</span></div>
</header>
<main>
<section class="card">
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
</section>
<section>
<div class="card"><h2>Queue and jobs</h2><div id="jobs">No jobs queued from this page yet.</div></div>
<div class="card" style="margin-top:20px"><h2>Gallery</h2>
<div class="grid" id="gallery">Loading gallery.</div></div>
</section>
</main>
<footer>Valley Video UI - Wan 2.2 TI2V-5B in ComfyUI at 127.0.0.1:8188.
One big GPU job at a time: do not run Qwen voice generation while a render runs.
First render after a ComfyUI restart pays the model load cost.</footer>
<script>
const $=id=>document.getElementById(id);
let imageData=null,imageName=null;
$("image").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f)return;
  imageName=f.name;
  const r=new FileReader();
  r.onload=()=>{imageData=r.result;$("preview").src=r.result;$("preview").style.display="block";};
  r.readAsDataURL(f);
});
$("clearImage").onclick=()=>{imageData=null;imageName=null;$("image").value="";
  $("preview").style.display="none";};
async function refresh(){
  try{
    const s=await (await fetch("/api/status")).json();
    $("comfyPill").textContent=s.comfy_ok?("ComfyUI: up ("+s.version+")"):"ComfyUI: DOWN";
    $("queuePill").textContent="Queue: "+s.running+" running, "+s.pending+" pending";
    const jobs=s.jobs||[];
    $("jobs").innerHTML=jobs.length?jobs.map(j=>
      '<div class="job"><strong>'+j.state+'</strong> - '+j.resolution+', '+
      j.seconds+'s, '+j.steps+' steps, seed '+j.seed+'<br>'+j.prompt.slice(0,140)+
      '</div>').join(""):"No jobs queued from this page yet.";
  }catch(e){$("comfyPill").textContent="ComfyUI: unreachable";}
  try{
    const g=await (await fetch("/api/gallery")).json();
    $("gallery").innerHTML=g.items.length?g.items.map(i=>{
      const src="/media/"+encodeURIComponent(i.name);
      const media=i.name.endsWith(".mp4")||i.name.endsWith(".webm")
        ?'<video src="'+src+'" controls preload="metadata"></video>'
        :'<img src="'+src+'" alt="">';
      return "<figure>"+media+"<figcaption>"+i.name+" ("+
        Math.round(i.bytes/1024)+" KB)</figcaption></figure>";
    }).join(""):"No clips in the ComfyUI output folder yet.";
  }catch(e){}
}
$("queueBtn").onclick=async()=>{
  const btn=$("queueBtn");btn.disabled=true;
  $("status").textContent="Queueing.";
  const body={prompt:$("prompt").value,negative:$("negative").value,
    seconds:parseFloat($("seconds").value),resolution:$("resolution").value,
    steps:parseInt($("steps").value),seed:parseInt($("seed").value),
    cfg:parseFloat($("cfg").value),attest_adult_fictional:$("attest").checked,
    image_name:imageName,image_base64:imageData};
  try{
    const r=await fetch("/api/queue",{method:"POST",
      headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const j=await r.json();
    $("status").textContent=r.ok
      ?("Queued. Prompt ID "+j.prompt_id+". A 2 second draft took about 6 minutes "+
        "including model load on this PC. Watch the queue and gallery.")
      :("Error: "+(j.error||r.status));
  }catch(e){$("status").textContent="Error: "+e;}
  btn.disabled=false;refresh();
};
refresh();setInterval(refresh,8000);
</script></body></html>
""".replace("__NEGATIVE__", DEFAULT_NEGATIVE)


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
            out = {"comfy_ok": False, "version": None, "running": 0,
                   "pending": 0, "jobs": load_jobs()[:10]}
            try:
                stats = comfy_get("/system_stats", timeout=8)
                out["comfy_ok"] = True
                out["version"] = stats.get("system", {}).get("comfyui_version")
                q = comfy_get("/queue", timeout=8)
                out["running"] = len(q.get("queue_running", []))
                out["pending"] = len(q.get("queue_pending", []))
                running_ids = {str(x[1]) for x in q.get("queue_running", []) if len(x) > 1}
                pending_ids = {str(x[1]) for x in q.get("queue_pending", []) if len(x) > 1}
                for job in out["jobs"]:
                    pid = str(job.get("prompt_id", ""))
                    if pid in running_ids:
                        job["state"] = "running"
                    elif pid in pending_ids:
                        job["state"] = "pending"
                    elif job.get("state") in ("running", "pending", "queued"):
                        try:
                            hist = comfy_get(f"/history/{pid}", timeout=8)
                            job["state"] = "done" if pid in hist else "queued"
                        except Exception:
                            pass
            except Exception as e:
                out["error"] = str(e)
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
                            "comfy": COMFY})
        else:
            self.send_json({"error": "not found"}, 404)

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/api/queue":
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
        clean, err = validate(payload)
        if err:
            self.send_json({"error": err}, 400)
            return
        try:
            if payload.get("image_base64") and clean["image_name"]:
                raw = str(payload["image_base64"])
                if "," in raw:
                    raw = raw.split(",", 1)[1]
                data = base64.b64decode(raw)
                if len(data) > MAX_IMAGE_BYTES:
                    self.send_json({"error": "image over 20 MB"}, 413)
                    return
                up = comfy_upload_image(clean["image_name"], data)
                clean["image_name"] = up.get("name", clean["image_name"])
            res = comfy_post_json("/prompt", {"prompt": build_workflow(clean)})
            pid = res.get("prompt_id")
            if not pid:
                self.send_json({"error": f"ComfyUI rejected: {res}"}, 502)
                return
            save_job({"prompt_id": pid, "state": "queued",
                      "queued_at": int(time.time()), **clean})
            self.send_json({"ok": True, "prompt_id": pid})
        except urllib.error.URLError as e:
            self.send_json({"error": f"ComfyUI unreachable at {COMFY}: {e}"}, 502)
        except Exception as e:
            self.send_json({"error": str(e)}, 500)


def main():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Valley Video UI at http://{HOST}:{PORT} (ComfyUI {COMFY})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
