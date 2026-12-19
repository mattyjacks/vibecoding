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


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print("PASS", name)
    print("ALL PASS")
