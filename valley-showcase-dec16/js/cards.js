/* Valley showcase — prompt-engineering technique cards.
   Card data + flip/expand rendering into #deck. Classic script, file:// safe. */
(function () {
  "use strict";
  var CARDS = [
    {
      tag: "01 \u2022 Scope", title: "Bounded graph",
      front: "Name exactly what the agent may touch \u2014 and what is off limits.",
      back: "List the allowed folder and forbid everything else. Small graph, no surprises.",
      code: "Work only inside valley-showcase-dec16/. Do not modify any file outside it."
    },
    {
      tag: "02 \u2022 Direction", title: "Positiver steering",
      front: "Say what good looks like, not just what to avoid.",
      back: "Give the positive target first, then the constraint. Agents chase the picture you paint.",
      code: "Build a 30s target game with score, streaks, and a faster level every 5 hits."
    },
    {
      tag: "03 \u2022 Proof", title: "Verification gates",
      front: "Nothing is done until a named check passes.",
      back: "State the exact commands and what counts as green before handoff.",
      code: "Verify: file exists, report bytes + lines, node --check the extracted script."
    },
    {
      tag: "04 \u2022 Shape", title: "Output contracts",
      front: "Spell out the deliverable\u2019s path, parts, and limits.",
      back: "Paths, counts, and bans beat adjectives. One file means one file.",
      code: "Deliver exactly index.html + README.md. No external deps, no network calls."
    },
    {
      tag: "05 \u2022 Truth", title: "Evidence grounding",
      front: "Quote what you observed \u2014 never what you assume.",
      back: "Report real paths, sizes, and outputs. If it was not run or read, say so.",
      code: "Report exact paths, byte sizes, line counts, and the check output you saw."
    },
    {
      tag: "06 \u2022 Sequence", title: "Architect-Then-Ignite",
      front: "Sketch the structure, then build it in order.",
      back: "Lock sections and order first; then write chunk by chunk so nothing gets skipped.",
      code: "Hero, stats, game, deck, workflow, footer \u2014 then verify the final bytes."
    }
  ];

  var deck = document.getElementById("deck");
  if (!deck) return;

  function el(name, cls, text) {
    var n = document.createElement(name);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  CARDS.forEach(function (c) {
    var art = el("article", "card");
    var body = el("div", "card-body");
    body.appendChild(el("div", "tag", c.tag));
    body.appendChild(el("h3", null, c.title));
    body.appendChild(el("p", null, c.front));
    var btn = el("button", "flip-btn", "Flip card");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", function () {
      var open = art.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.textContent = open ? "Close card" : "Flip card";
    });
    body.appendChild(btn);
    var back = el("div", "back");
    back.appendChild(el("p", null, c.back));
    back.appendChild(el("code", null, c.code));
    body.appendChild(back);
    art.appendChild(body);
    deck.appendChild(art);
  });
})();
