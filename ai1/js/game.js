/* game.js - neon reaction sprint. Levels, streaks, best times.
 * Each [data-reaction-game] block is an independent instance.
 * Best times use localStorage guarded for file:// safety.
 * Classic script, no dependencies. */
(function () {
  "use strict";

  var LEVELS = {
    chill: { min: 1500, max: 3500, label: "Chill" },
    classic: { min: 1200, max: 4000, label: "Classic" },
    blazing: { min: 600, max: 1800, label: "Blazing" }
  };

  function read(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function store(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* ignore */ }
  }

  function setup(box) {
    var stage = box.querySelector("[data-rg-stage]");
    var startBtn = box.querySelector("[data-rg-start]");
    var bestEl = box.querySelector("[data-rg-best]");
    var streakEl = box.querySelector("[data-rg-streak]");
    var log = box.querySelector("[data-rg-log]");
    var levelBtns = box.querySelectorAll("[data-rg-level]");
    if (!stage || !startBtn) { return; }

    var level = "classic";
    var state = "idle";
    var startTime = 0;
    var timer = null;
    var streak = 0;

    function bestKey() { return "valley-best-" + level; }
    function best() {
      var v = parseInt(read(bestKey()) || "", 10);
      return isNaN(v) ? null : v;
    }
    function paintBest() {
      var b = best();
      if (bestEl) { bestEl.textContent = (b === null) ? "\u2014" : String(b) + " ms"; }
    }
    function paintStreak() {
      if (streakEl) {
        streakEl.textContent = streak > 1
          ? ("\u{1F525} x" + streak)
          : String(streak);
      }
    }
    function setStage(cls, text) {
      stage.className = "game-stage" + (cls ? " " + cls : "");
      stage.textContent = text;
    }
    function logMsg(msg) {
      if (!log) { return; }
      var li = document.createElement("li");
      li.textContent = msg;
      log.insertBefore(li, log.firstChild);
      while (log.children.length > 6) { log.removeChild(log.lastChild); }
    }
    function arm() {
      var cfg = LEVELS[level];
      state = "waiting";
      setStage("waiting", "Wait for green (" + cfg.label + ")...");
      var delay = cfg.min + Math.random() * (cfg.max - cfg.min);
      if (timer) { window.clearTimeout(timer); }
      timer = window.setTimeout(function () {
        state = "ready";
        startTime = Date.now();
        setStage("ready", "CLICK NOW!");
      }, delay);
    }

    for (var i = 0; i < levelBtns.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          level = btn.getAttribute("data-rg-level") || "classic";
          for (var j = 0; j < levelBtns.length; j++) {
            levelBtns[j].setAttribute("aria-pressed", levelBtns[j] === btn ? "true" : "false");
          }
          paintBest();
          setStage("", "Level: " + LEVELS[level].label + ". Press Start, then wait...");
        });
      })(levelBtns[i]);
    }

    startBtn.addEventListener("click", arm);
    stage.addEventListener("click", function () {
      if (state === "waiting") {
        window.clearTimeout(timer);
        state = "idle";
        streak = 0;
        paintStreak();
        setStage("", "Too soon! Streak reset. Press Start and wait for green.");
        logMsg("False start (" + LEVELS[level].label + ").");
      } else if (state === "ready") {
        var ms = Date.now() - startTime;
        state = "idle";
        streak += 1;
        paintStreak();
        setStage("", "Your time: " + ms + " ms. Press Start to go again.");
        logMsg(ms + " ms (" + LEVELS[level].label + ").");
        var b = best();
        if (b === null || ms < b) {
          store(bestKey(), ms);
          logMsg("New " + LEVELS[level].label + " best!");
        }
        paintBest();
      }
    });
    stage.setAttribute("aria-live", "polite");
    stage.setAttribute("tabindex", "0");
    stage.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        stage.click();
      }
    });

    paintBest();
    paintStreak();
  }

  function init() {
    var boxes = document.querySelectorAll("[data-reaction-game]");
    for (var i = 0; i < boxes.length; i++) { setup(boxes[i]); }
  }

  window.ValleyGame = { init: init, levels: LEVELS };
  document.addEventListener("DOMContentLoaded", init);
})();
