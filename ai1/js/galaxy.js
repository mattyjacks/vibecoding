/* galaxy.js - animated starfield + nebula canvas behind every page.
 * Classic script, no dependencies, file:// safe. Still image when
 * the user prefers reduced motion or canvas is unavailable. */
(function () {
  "use strict";

  function init() {
    var canvas = document.getElementById("galaxy-canvas");
    if (!canvas || !canvas.getContext) { return; }
    var ctx = canvas.getContext("2d");
    if (!ctx) { return; }

    var reduce = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var W = 0, H = 0, stars = [], shooting = null;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function makeStars() {
      stars = [];
      var n = Math.min(220, Math.floor((W * H) / 9000));
      var colors = ["#ffffff", "#ffffff", "#ff4fd8", "#38e1ff", "#ffcf5c"];
      for (var i = 0; i < n; i++) {
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 0.4 + Math.random() * 1.6,
          c: colors[Math.floor(Math.random() * colors.length)],
          tw: Math.random() * Math.PI * 2,
          sp: 0.2 + Math.random() * 0.9
        });
      }
    }

    function nebula() {
      var g1 = ctx.createRadialGradient(W * 0.15, H * 0.15, 0, W * 0.15, H * 0.15, W * 0.35);
      g1.addColorStop(0, "rgba(255,79,216,0.10)");
      g1.addColorStop(1, "rgba(255,79,216,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      var g2 = ctx.createRadialGradient(W * 0.85, H * 0.25, 0, W * 0.85, H * 0.25, W * 0.4);
      g2.addColorStop(0, "rgba(56,225,255,0.09)");
      g2.addColorStop(1, "rgba(56,225,255,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }

    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      nebula();
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var a = 0.35 + 0.65 * Math.abs(Math.sin(t / 1600 * s.sp + s.tw));
        ctx.globalAlpha = a;
        ctx.fillStyle = s.c;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (shooting) {
        var p = 1 - (shooting.life / shooting.max);
        ctx.strokeStyle = "rgba(255,255,255," + (0.8 * p).toFixed(2) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(shooting.x, shooting.y);
        ctx.lineTo(shooting.x - shooting.vx * 8, shooting.y - shooting.vy * 8);
        ctx.stroke();
      }
    }

    function frame(t) {
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        s.y += s.sp * 0.15;
        if (s.y > H + 2) { s.y = -2; s.x = Math.random() * W; }
      }
      if (!shooting && Math.random() < 0.004) {
        shooting = {
          x: Math.random() * W * 0.7 + W * 0.2, y: Math.random() * H * 0.3,
          vx: 7 + Math.random() * 4, vy: 2 + Math.random() * 2,
          life: 40, max: 40
        };
      }
      if (shooting) {
        shooting.x += shooting.vx; shooting.y += shooting.vy;
        shooting.life -= 1;
        if (shooting.life <= 0) { shooting = null; }
      }
      draw(t || 0);
      window.requestAnimationFrame(frame);
    }

    resize();
    makeStars();
    window.addEventListener("resize", function () { resize(); makeStars(); draw(0); });

    if (reduce || !window.requestAnimationFrame) {
      draw(0); /* one still frame: stars + nebula, no motion */
      return;
    }
    window.requestAnimationFrame(frame);
  }

  window.ValleyGalaxy = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
