/* speed.js - demo 5: typing-speed sprint. 30 seconds, random Valley
 * sentences, live WPM + accuracy. Classic script, no dependencies. */
(function () {
  "use strict";

  var SENTENCES = [
    "Valley wires neon pages with plain HTML and CSS.",
    "Die trying means ship it then make it better.",
    "No frameworks no tracking just curiosity and neon.",
    "Matthew texts a goal and Valley drafts the change.",
    "Tailscale carries the session home privately and fast.",
    "GiveGigs connects local gigs with local talent.",
    "Static hosting keeps every page quick and honest."
  ];

  function init() {
    var target = document.getElementById("speedTarget");
    var input = document.getElementById("speedInput");
    var start = document.getElementById("speedStart");
    var timeEl = document.getElementById("speedTime");
    var wpmEl = document.getElementById("speedWpm");
    var accEl = document.getElementById("speedAcc");
    if (!target || !input || !start) { return; }

    var sentence = "", t0 = 0, timer = null, left = 30, live = false, typed = 0;

    function paint() {
      var val = input.value;
      var html = "";
      for (var i = 0; i < sentence.length; i++) {
        var ch = sentence[i];
        var cls = "todo";
        if (i < val.length) { cls = (val[i] === ch) ? "done" : "current"; }
        else if (i === val.length) { cls = live ? "current" : "todo"; }
        html += '<span class="' + cls + '">' + (ch === " " ? "&nbsp;" : ch) + "</span>";
      }
      target.innerHTML = html;
    }

    function stats() {
      var val = input.value;
      var correct = 0;
      for (var i = 0; i < val.length; i++) {
        if (val[i] === sentence[i]) { correct += 1; }
      }
      var mins = (30 - left) / 60;
      var wpm = mins > 0.02 ? Math.round((correct / 5) / mins) : 0;
      var acc = val.length ? Math.round((correct / val.length) * 100) : 100;
      if (wpmEl) { wpmEl.textContent = String(wpm); }
      if (accEl) { accEl.textContent = String(acc) + "%"; }
    }

    function stop(msg) {
      live = false;
      input.disabled = true;
      if (timer) { window.clearInterval(timer); timer = null; }
      stats();
      target.innerHTML += "<br><b>" + msg + "</b>";
    }

    start.addEventListener("click", function () {
      sentence = SENTENCES[Math.floor(Math.random() * SENTENCES.length)];
      input.value = "";
      input.disabled = false;
      input.focus();
      typed = 0; left = 30; live = true;
      if (timeEl) { timeEl.textContent = "30"; }
      paint(); stats();
      if (timer) { window.clearInterval(timer); }
      timer = window.setInterval(function () {
        left -= 1;
        if (timeEl) { timeEl.textContent = String(left); }
        if (left <= 0) { stop("Time!"); }
      }, 1000);
    });

    input.addEventListener("input", function () {
      if (!live) { return; }
      typed = input.value.length;
      if (typed >= sentence.length) { stop("Finished with " + left + "s left!"); return; }
      paint(); stats();
    });

    input.disabled = true;
    sentence = SENTENCES[0];
    paint();
  }

  window.ValleySpeed = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
