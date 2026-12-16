/* Valley showcase — workflow diagram rendering + staggered reveal animation.
   Steps render into #flow from data below. Classic script, file:// safe. */
(function () {
  "use strict";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var STEPS = [
    { title: "1 \u2014 Matthew", lines: ["client dream", "DIE TRYING brief"] },
    { title: "2 \u2014 Valley", lines: ["Matthew\u2019s Muse", "build order"] },
    { title: "3 \u2014 Tailscale SSH", lines: ["secure pipe", "to Matty\u2019s PC"] },
    { title: "4 \u2014 Muse Code CLI", lines: ["agent writes", "new folder only"] },
    { title: "5 \u2014 Folder", lines: ["valley-showcase-dec16", "multi-file, offline"] },
    { title: "6 \u2014 Verified result", lines: ["sizes + checks", "shipped \u2713"], done: true }
  ];

  var flow = document.getElementById("flow");
  if (!flow) return;

  STEPS.forEach(function (st) {
    var li = document.createElement("li");
    if (st.done) li.className = "done";
    var strong = document.createElement("strong");
    strong.textContent = st.title;
    var span = document.createElement("span");
    span.appendChild(document.createTextNode(st.lines[0]));
    span.appendChild(document.createElement("br"));
    span.appendChild(document.createTextNode(st.lines[1]));
    li.appendChild(strong);
    li.appendChild(span);
    flow.appendChild(li);
  });

  /* Staggered reveal as the diagram scrolls into view. Final state matches
     the static design; reduced-motion users see everything immediately. */
  if (reduceMotion) return;
  var items = flow.querySelectorAll("li");
  items.forEach(function (li) {
    li.style.opacity = "0";
    li.style.transform = "translateY(8px)";
    li.style.transition = "opacity .5s ease, transform .5s ease";
  });
  function reveal(row) {
    if (row >= items.length) return;
    items[row].style.opacity = "1";
    items[row].style.transform = "none";
    setTimeout(function () { reveal(row + 1); }, 160);
  }
  if ("IntersectionObserver" in window) {
    var seen = false;
    var ob = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && !seen) { seen = true; reveal(0); ob.disconnect(); }
      });
    }, { threshold: 0.2 });
    ob.observe(flow);
  } else {
    reveal(0);
  }
})();
