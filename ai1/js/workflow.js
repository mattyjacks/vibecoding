/* workflow.js - step-through for the Matthew -> Valley -> Tailscale -> Muse Code flow. */
(function () {
  "use strict";
  function init() {
    var steps = document.querySelectorAll("[data-workflow-step]");
    var detail = document.getElementById("workflowDetail");
    if (!steps.length || !detail) { return; }
    var texts = {
      matthew: "Matthew sends a plain-English goal from anywhere. Example: build a neon reaction game page.",
      valley: "Valley plans the files, pages, styles, and checks needed, then drafts each change.",
      tailscale: "Valley reaches the home lab over Tailscale SSH. No open ports, private Tailnet only.",
      muse: "Muse Code CLI applies the edits, runs checks, and reports counts back to Matthew."
    };
    steps.forEach(function (btn) {
      btn.addEventListener("click", function () {
        steps.forEach(function (b) { b.classList.remove("btn-primary"); });
        btn.classList.add("btn-primary");
        var key = btn.getAttribute("data-workflow-step");
        detail.textContent = texts[key] || "";
      });
    });
  }
  window.ValleyWorkflow = { init: init };
})();
