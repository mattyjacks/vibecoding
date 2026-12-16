/* Valley showcase — neon reaction game.
   Score, 30s timer, streaks (+ best), difficulty ramp every 5 hits,
   Start/Restart, mouse + touch + keyboard (1-9). Classic script, file:// safe. */
(function () {
  "use strict";
  var ROUND = 30;
  var score = 0, streak = 0, best = 0, timeLeft = ROUND, level = 1;
  var playing = false, target = -1, moveTimer = null, tickTimer = null;
  var arena = document.getElementById("arena");
  var scoreV = document.getElementById("scoreV");
  var timeV = document.getElementById("timeV");
  var streakV = document.getElementById("streakV");
  var levelV = document.getElementById("levelV");
  var msg = document.getElementById("gameMsg");
  var cells = [];
  if (!arena || !scoreV || !msg) return;

  function windowFor(sc) {
    var lv = 1 + Math.floor(sc / 5);
    return { level: lv, windowMs: Math.max(450, 1200 - (lv - 1) * 150) };
  }
  function render() {
    scoreV.textContent = score;
    timeV.textContent = timeLeft + "s";
    streakV.textContent = streak;
    levelV.textContent = level;
  }
  function clearTarget() {
    cells.forEach(function (c) { c.classList.remove("target"); });
  }
  function placeTarget() {
    if (!playing) return;
    clearTarget();
    var next = Math.floor(Math.random() * 9);
    if (next === target) next = (next + 1 + Math.floor(Math.random() * 8)) % 9;
    target = next;
    cells[next].classList.add("target");
    cells[next].focus({ preventScroll: true });
    var w = windowFor(score);
    level = w.level;
    render();
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(function () {
      if (!playing) return;
      streak = 0;
      render();
      msg.innerHTML = "Too slow &#8212; streak reset. <strong>DIE TRYING, hit it!</strong>";
      placeTarget();
    }, w.windowMs);
  }
  function hit(idx) {
    if (!playing) { msg.innerHTML = "Press <strong>Start</strong> first."; return; }
    if (idx === target) {
      score++;
      streak++;
      if (streak > best) best = streak;
      var w = windowFor(score);
      level = w.level;
      render();
      msg.innerHTML = "Hit! Streak <strong>" + streak + "</strong> (best " + best + "), level " + level + ".";
      placeTarget();
    } else {
      streak = 0;
      render();
      msg.innerHTML = "Miss &#8212; streak reset. The pink tile is the target.";
    }
  }
  function stopTimers() {
    if (moveTimer) clearTimeout(moveTimer);
    if (tickTimer) clearInterval(tickTimer);
    moveTimer = null; tickTimer = null;
  }
  function endRound() {
    playing = false;
    stopTimers();
    clearTarget();
    render();
    msg.innerHTML = "Time! Final score <strong>" + score + "</strong>, best streak <strong>" + best + "</strong>. Press Restart to go again.";
    document.getElementById("startBtn").textContent = "Play again";
  }
  function startRound() {
    stopTimers();
    score = 0; streak = 0; timeLeft = ROUND; level = 1; target = -1;
    playing = true;
    render();
    msg.innerHTML = "Go! Hit the <strong>pink tile</strong>. Keys 1&#8211;9 work too.";
    document.getElementById("startBtn").textContent = "Restart";
    placeTarget();
    tickTimer = setInterval(function () {
      timeLeft--;
      render();
      if (timeLeft <= 0) endRound();
    }, 1000);
  }
  for (var i = 0; i < 9; i++) {
    (function (idx) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "cell";
      b.setAttribute("aria-label", "Tile " + (idx + 1));
      b.innerHTML = (idx + 1) + "<small>key " + (idx + 1) + "</small>";
      b.addEventListener("click", function () { hit(idx); });
      arena.appendChild(b);
      cells.push(b);
    })(i);
  }
  document.getElementById("startBtn").addEventListener("click", startRound);
  document.getElementById("resetBtn").addEventListener("click", startRound);
  document.addEventListener("keydown", function (e) {
    if (e.key >= "1" && e.key <= "9") hit(parseInt(e.key, 10) - 1);
  });
  render();
})();
