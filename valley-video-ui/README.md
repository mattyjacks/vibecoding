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
