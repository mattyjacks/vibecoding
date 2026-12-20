# Valley Video UI - local Wan 2.2 interface (Dec 19, 2026)

Simple localhost UI wrapping the existing ComfyUI Wan2.2 TI2V-5B install
on matt-pc. No cloud filter in the loop, no per-render cost, no spend,
nothing public. Stdlib-only Python, zero installs.

## Run on matt-pc

1. ComfyUI must be up at `http://127.0.0.1:8188` (it was verified live
   Dec 19, 2026, version 0.49.0). If it is down, start it with the flags
   in `~/workspace/wan22-comfyui-dec19/README.md`:
   `main.py --listen 127.0.0.1 --port 8188 --reserve-vram 2 --disable-dynamic-vram --disable-fast-disk --lowvram --disable-mmap --cache-none`
2. `cd C:\AI\valley-video-ui` then `.\run.ps1` (or `py -3.13 app.py`).
3. Open `http://127.0.0.1:8777`.

Also copied into the vibecoding repo at `valley-video-ui/` (local commit
only, no push; autopush stays disabled).

## What it does

- Prompt and negative prompt.
- Optional start image upload (image-to-video), uploaded to ComfyUI
  through its own `/upload/image` API. No image means text-to-video.
- Duration 1 to 10 seconds (24 fps, Wan 4n+1 frame lengths), resolution
  presets 480x832 up to 1280x704, steps, seed (-1 random), CFG.
- Queue button posts the same workflow shape as the verified
  `queue_valley.py` test (UNETLoader, CLIPLoader wan, VAELoader,
  ModelSamplingSD3 shift 8, Wan22ImageToVideoLatent, KSampler uni_pc,
  VAEDecode, CreateVideo, SaveVideo mp4 h264).
- Queue and jobs panel polls ComfyUI `/queue` and `/history`.
- Gallery lists and plays clips from `C:\AI\ComfyUI\output`.
- Binds `127.0.0.1:8777` only. ComfyUI stays `127.0.0.1:8188` only.

## Guardrails (in the UI, enforced server-side)

- Adult fictional characters age 21 and over only.
- No real-person impersonation: no uploading or describing a real
  person, celebrity, influencer or creator as the character.
- No minors, no non-consensual scenarios.
- Attestation checkbox required before queueing; the server rejects
  queue requests without it.
- Label AI-generated video when sharing.

## Limits

- One big GPU tenant at a time on the RTX 3060 12GB. Do not run Qwen
  voice generation while a render runs.
- A 2 second 480x832 draft took 379 seconds including model load in
  the Dec 19 test; sampling was about 93 seconds warm. Bigger and
  longer scales up hard (1280x704, 5s measured elsewhere about 16 min).
- Gallery serves whole files (no range streaming); fine for short clips.

## Files

- `app.py` - the whole app (page, API, workflow builder).
- `run.ps1` - launcher.
- `tests/test_app.py` - workflow, validation, guardrail and spelling tests.
- `jobs.json` - created at runtime on matt-pc, queue history.
- `screenshot.png` - verified UI screenshot, spelling checked.

## Progress bars and batching (added Dec 19, 2026)

- Per-job progress bar: real KSampler step value/max from the ComfyUI
  websocket (`/ws?clientId=...`, stdlib client, auto-reconnect), mapped
  to percent with loading, sampling, decoding and saving phases, step
  count and ETA. If the websocket is down, a labelled time estimate
  (calibrated on the Dec 19 test render) fills in.
- Overall batch progress bar: average percent across the batch,
  cancelled videos excluded, with done/running/waiting counts.
- Batch card: paste many prompts, one per line (50 lines max),
  variations per prompt (1 to 20), seed mode increment/random/fixed,
  100 videos max per batch. Settings and start image come from the
  Create card; the image uploads once and is shared.
- Sequential GPU queue: jobs wait in the UI (`jobs.json`) and the
  dispatcher sends one at a time to ComfyUI, only when ComfyUI is
  idle, so a render already running is never interrupted.
- Pause/resume queue (global or per batch via API) and cancel pending
  batch videos; a running render is never interrupted by cancel.
- Batch gallery: finished batch videos with batch id, index and prompt.
- API: `POST /api/batch`, `POST /api/pause`, `POST /api/cancel`,
  `GET /api/status` now carries per-job `progress`, `batches`
  summaries, `paused` and `ws_ok`.

## Lip-sync: MuseTalk 1.5 (added Dec 19, 2026)

- Why MuseTalk: MIT license, audio-driven mouth repaint on an existing
  clip, about 7.6 GB VRAM in cited tests so it fits the RTX 3060 12GB.
  LivePortrait needs a driving video, not audio, and its InsightFace
  models are non-commercial. Wav2Lip is non-commercial and softer.
  LatentSync 1.6 needs about 18 GB VRAM, too big for this card.
- Install: `C:\AI\MuseTalk`, isolated Python 3.10 venv `.venv`,
  torch 2.0.1 cu118, mmcv 2.0.1, mmdet 3.1.0, mmpose 1.1.0,
  weights in `models/` (musetalkV15, sd-vae, whisper, dwpose,
  syncnet, face-parse-bisent). Env overrides: `MUSETALK_DIR`,
  `MUSETALK_PYTHON`.
- Use: Lip-sync card in the UI. Pick a finished gallery clip, upload
  voice audio (mp3/wav/m4a/ogg, Kyla or Kokoro or Qwen), optional
  mouth shift (bbox_shift -20 to 20, default 0), attestation required.
  `POST /api/lipsync` refuses while Wan is rendering or another
  lip-sync runs (one GPU tenant). Result copies into the ComfyUI
  output folder as `valley-lipsync-<id>.mp4` and shows in the gallery.
  Status rides in `GET /api/status` as `lipsync` plus `musetalk`.
- Mouth region is 256x256: best on a clear front-facing Valley clip.
  Head motion and background come from the source clip.
