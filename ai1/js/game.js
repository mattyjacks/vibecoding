/* game.js - neon reaction game. Wait for green, click fast. */
(function () {
  "use strict";
  var state = "idle";
  var startTime = 0;
  var timer = null;
  var best = null;
  function setStage(cls, text) {
    var stage = document.getElementById("reactionStage");
    if (!stage) { return; }
    stage.className = "game-stage " + cls;
    stage.textContent = text;
  }
  function log(msg) {
    var list = document.getElementById("reactionLog");
    if (!list) { return; }
    var li = document.createElement("li");
    li.textContent = msg;
    list.insertBefore(li, list.firstChild);
  }
  function arm() {
    state = "waiting";
    setStage("waiting", "Wait for green...");
    var delay = 1200 + Math.random() * 2800;
    timer = setTimeout(function () {
      state = "ready";
      startTime = Date.now();
      setStage("ready", "CLICK NOW!");
    }, delay);
  }
  function init() {
    var stage = document.getElementById("reactionStage");
    var startBtn = document.getElementById("reactionStart");
    var bestEl = document.getElementById("reactionBest");
    if (!stage || !startBtn) { return; }
    startBtn.addEventListener("click", function () { arm(); });
    stage.addEventListener("click", function () {
      if (state === "waiting") {
        clearTimeout(timer);
        state = "idle";
        setStage("", "Too soon! Press Start and wait for green.");
        log("False start.");
      } else if (state === "ready") {
        var ms = Date.now() - startTime;
        state = "idle";
        setStage("", "Your time: " + ms + " ms. Press Start to play again.");
        log(ms + " ms attempt.");
        if (best === null || ms < best) {
          best = ms;
          if (bestEl) { bestEl.textContent = String(best) + " ms"; }
        }
      }
    });
  }
  window.ValleyGame = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
