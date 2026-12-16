/* prompt-builder.js - demo 1: pick a goal, tone, and constraints,
 * assembles a copy-ready prompt. Classic script, no dependencies. */
(function () {
  "use strict";

  function val(id) {
    var el = document.getElementById(id);
    return el ? el.value : "";
  }

  function checked(name) {
    var out = [];
    var boxes = document.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].checked) { out.push(boxes[i].value); }
    }
    return out;
  }

  function build() {
    var goal = val("pbGoal") || "a one-page site";
    var tone = val("pbTone") || "friendly";
    var audience = val("pbAudience").trim();
    var forbid = checked("pbForbid");
    var parts = [];
    parts.push("You are Valley, Matthew Jackson's AI concierge. Build " + goal + ".");
    parts.push("Tone: " + tone + "." + (audience ? " Audience: " + audience + "." : ""));
    parts.push("Constraints: plain HTML + CSS + classic JavaScript only. No CDNs, no tracking, no build step. Relative paths only.");
    if (forbid.length) {
      parts.push("Forbidden moves: " + forbid.join("; ") + ".");
    }
    parts.push("Before finishing, verify: every link resolves, every CSS/JS ref loads, footer reads 'Valley, your AI concierge: ai@givegigs.com'.");
    parts.push("End with: files created, lines added, and anything left unverified.");
    return parts.join("\n\n");
  }

  function init() {
    var out = document.getElementById("pbOutput");
    var btn = document.getElementById("pbBuild");
    var copy = document.getElementById("pbCopy");
    var status = document.getElementById("pbStatus");
    if (!out || !btn) { return; }
    function render() {
      out.textContent = build();
      if (status) { status.textContent = ""; }
    }
    btn.addEventListener("click", render);
    var inputs = document.querySelectorAll("#demo-prompt select, #demo-prompt input");
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener("change", render);
    }
    render();
    if (copy) {
      copy.addEventListener("click", function () {
        var text = out.textContent;
        function ok() { if (status) { status.textContent = "Copied! Paste it into any AI chat."; } }
        function fallback() {
          var ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand("copy"); ok(); }
          catch (e) { if (status) { status.textContent = "Copy failed — select the text manually."; } }
          document.body.removeChild(ta);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(ok, fallback);
        } else { fallback(); }
      });
    }
  }

  window.ValleyPromptBuilder = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
