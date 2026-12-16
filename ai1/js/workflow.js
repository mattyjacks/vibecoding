/* workflow.js - animated stepper for the Matthew -> Valley ->
 * Tailscale -> Muse Code Spark flow. Click a step or press Play
 * to run the loop hands-free. Classic script, no dependencies. */
(function () {
  "use strict";

  var STEPS = [
    { key: "matthew", label: "1. Matthew",
      text: "Matthew sends one plain-English sentence from anywhere — even his phone. Example: 'build a neon reaction game page.'" },
    { key: "valley", label: "2. Valley",
      text: "Valley Net, Matthew's AI concierge, plans the files, pages, styles, and checks, then drafts every change for review." },
    { key: "tailscale", label: "3. Tailscale SSH",
      text: "The session reaches the home lab over Tailscale SSH on a private Tailnet. No open ports, no dashboards to babysit." },
    { key: "muse", label: "4. Muse Code Spark",
      text: "Muse Code Spark (v1.3, contributor mode) applies the edits, runs the checks, and reports counts back to Matthew — plain HTML, CSS, and JS that host anywhere." },
    { key: "ship", label: "5. This site",
      text: "Static output lands here: ai.mattyjacks.com. Relative paths, no build step, works from file:// or any static host. DIE TRYING." }
  ];

  function init() {
    var bar = document.getElementById("workflowSteps");
    var detail = document.getElementById("workflowDetail");
    var progress = document.getElementById("workflowProgress");
    var play = document.getElementById("workflowPlay");
    if (!bar || !detail) { return; }

    var timer = null, idx = 0;
    var reduce = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function show(i) {
      idx = (i + STEPS.length) % STEPS.length;
      var step = STEPS[idx];
      detail.innerHTML = "<b>" + step.label + ".</b> " + step.text;
      var btns = bar.querySelectorAll("button");
      for (var j = 0; j < btns.length; j++) {
        btns[j].setAttribute("aria-pressed", j === idx ? "true" : "false");
      }
      if (progress) {
        progress.style.width = Math.round(((idx + 1) / STEPS.length) * 100) + "%";
      }
    }

    bar.innerHTML = "";
    STEPS.forEach(function (step, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-small";
      b.textContent = step.label;
      b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
      b.addEventListener("click", function () { stop(); show(i); });
      bar.appendChild(b);
    });

    function stop() {
      if (timer) { window.clearInterval(timer); timer = null; }
      if (play) { play.textContent = "Play the loop"; }
    }

    if (play) {
      play.addEventListener("click", function () {
        if (timer) { stop(); return; }
        if (reduce) { show(idx + 1); return; }
        play.textContent = "Pause";
        timer = window.setInterval(function () {
          show(idx + 1);
          if (idx === STEPS.length - 1) { stop(); }
        }, 2200);
      });
    }

    show(0);
  }

  window.ValleyWorkflow = { init: init, steps: STEPS };
})();
