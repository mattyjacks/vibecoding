import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


def base(**kw):
    p = {"prompt": "A fictional adult woman age 21 waves at the camera",
         "attest_adult_fictional": True}
    p.update(kw)
    return p


def test_frames():
    assert app.frames_for_seconds(2) == 49
    assert app.frames_for_seconds(5) == 121
    assert app.frames_for_seconds(1) == 25
    assert app.frames_for_seconds(99) == app.frames_for_seconds(10)


def test_validate_requires_attestation():
    clean, err = app.validate({"prompt": "x"})
    assert clean is None and "Attestation" in err


def test_validate_bounds():
    assert app.validate(base(seconds=99))[0] is None
    assert app.validate(base(steps=999))[0] is None
    assert app.validate(base(resolution="9999x9999"))[0] is None
    clean, err = app.validate(base(seed=-1))
    assert err is None and clean["seed"] >= 0


def test_workflow_text_to_video():
    clean, _ = app.validate(base())
    wf = app.build_workflow(clean)
    assert "7" not in wf
    assert "start_image" not in wf["8"]["inputs"]
    assert wf["8"]["inputs"]["length"] == 49
    assert wf["12"]["class_type"] == "SaveVideo"


def test_workflow_image_to_video():
    clean, _ = app.validate(base(image_name="valley-start.png", seconds=5,
                                 resolution="704x1280"))
    wf = app.build_workflow(clean)
    assert wf["7"]["inputs"]["image"] == "valley-start.png"
    assert wf["8"]["inputs"]["start_image"] == ["7", 0]
    assert wf["8"]["inputs"]["length"] == 121
    assert (wf["8"]["inputs"]["width"], wf["8"]["inputs"]["height"]) == (704, 1280)


def test_page_guardrails_and_no_em_dash():
    assert "Adult fictional characters age 21" in app.PAGE
    assert "No real-person impersonation" in app.PAGE
    assert "\u2014" not in app.PAGE and "\u2013" not in app.PAGE
    for word in ["Valley Video UI", "Wan 2.2", "MattyJacks", "GiveGigs",
                 "DIE TRYING!!!", "Queue render", "Gallery"]:
        assert word in app.PAGE, word




def test_expand_batch_lines_and_variations():
    jobs, err = app.expand_batch(base(
        prompts_text="prompt one\n\nprompt two\nprompt three",
        variations=3, seed=100, seed_mode="increment"))
    assert err is None and len(jobs) == 9
    assert [j["seed"] for j in jobs] == list(range(100, 109))
    assert jobs[0]["prompt"] == "prompt one"
    assert jobs[-1]["prompt"] == "prompt three"


def test_expand_batch_seed_modes_and_caps():
    jobs, _ = app.expand_batch(base(prompts_text="a\nb", variations=2,
                                    seed=7, seed_mode="fixed"))
    assert [j["seed"] for j in jobs] == [7, 7, 7, 7]
    jobs, _ = app.expand_batch(base(prompts_text="a", variations=4,
                                    seed_mode="random"))
    assert len({j["seed"] for j in jobs}) == 4
    assert app.expand_batch(base(prompts_text="a", variations=99))[0] is None
    many = "\n".join("p%d" % i for i in range(51))
    assert app.expand_batch(base(prompts_text=many))[0] is None
    big = "\n".join("p%d" % i for i in range(50))
    assert app.expand_batch(base(prompts_text=big, variations=3))[0] is None
    assert app.expand_batch({"prompts_text": "a"})[0] is None  # no attest


def test_job_progress_live_step():
    job = {"state": "running", "steps": 20, "seconds": 2,
           "resolution": "480x832", "started_at": 1000}
    p = app.job_progress(job, {"step": 10, "step_max": 20, "node": "9"},
                         now=1100)
    assert p["percent"] == 50 and p["phase"] == "sampling"
    assert p["step"] == 10 and p["step_max"] == 20 and p["source"] == "live"
    assert p["eta_seconds"] > 0
    p = app.job_progress(job, {"node": "10"}, now=1100)
    assert p["percent"] == 92 and p["phase"] == "decoding"
    p = app.job_progress({"state": "done"}, None)
    assert p["percent"] == 100
    p = app.job_progress({"state": "waiting"}, None)
    assert p["percent"] == 0


def test_job_progress_estimate_fallback():
    job = {"state": "running", "steps": 20, "seconds": 2,
           "resolution": "480x832", "started_at": 1000}
    p = app.job_progress(job, {}, now=1000 + app.est_seconds(job) / 2)
    assert p["source"] == "estimate" and 40 < p["percent"] < 50


def test_batch_summary_overall_percent():
    jobs = [
        {"id": "a", "batch_id": "b1", "state": "done", "queued_at": 5},
        {"id": "b", "batch_id": "b1", "state": "running", "steps": 20,
         "seconds": 2, "resolution": "480x832", "prompt_id": "p2",
         "queued_at": 5},
        {"id": "c", "batch_id": "b1", "state": "waiting", "queued_at": 5},
        {"id": "d", "batch_id": "b1", "state": "cancelled", "queued_at": 5},
    ]
    s = app.batch_summaries(jobs, {"p2": {"step": 10, "step_max": 20}},
                            now=1000)[0]
    assert s["total"] == 4 and s["counts"]["done"] == 1
    assert s["percent"] == 50.0  # (100 + 50 + 0) / 3, cancelled excluded


def test_ws_frame_parse_and_message():
    import json as _json
    payload = _json.dumps({"type": "progress", "data": {
        "value": 3, "max": 20, "node": "9", "prompt_id": "abc"}}).encode()
    frame = bytes([0x81, len(payload)]) + payload
    frames, rest = app._ws_frames(frame + b"\x81")
    assert rest == b"\x81" and len(frames) == 1
    app.handle_ws_message(_json.loads(frames[0][1]))
    assert app.LIVE["abc"]["step"] == 3
    assert app.LIVE["abc"]["step_max"] == 20


def test_page_batch_and_progress_words():
    for word in ["Batch: many videos at once", "Queue batch",
                 "Pause queue", "Resume queue", "Cancel pending batch",
                 "Batch progress", "Batch gallery", "Variations per prompt",
                 "Seed mode", "one per line"]:
        assert word in app.PAGE, word



def test_lipsync_validation_and_page():
    for word in ["Lip-sync: MuseTalk 1.5", "Lip-sync this clip",
                 "Gallery video", "Voice audio", "bbox_shift"]:
        assert word in app.PAGE, word
    assert app.validate_lipsync({"video_name": "x.mp4"})[0] is None
    assert app.validate_lipsync(base(video_name="x.txt",
        audio_name="a.mp3", audio_base64="AA=="))[0] is None
    assert app.validate_lipsync(base(video_name="missing.mp4",
        audio_name="a.mp3", audio_base64="AA=="))[0] is None
    assert app.validate_lipsync(base(video_name="x.mp4",
        audio_name="a.exe", audio_base64="AA=="))[0] is None
    cmd = app.lipsync_command({}, None, "res", "cfg.yaml")
    assert cmd[1:3] == ["-m", "scripts.inference"]
    assert "v15" in cmd and "--use_float16" in cmd
    st = app.musetalk_status()
    assert set(st["checks"]) == {"dir", "python", "unet", "config"}

if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print("PASS", name)
    print("ALL PASS")
