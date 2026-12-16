/* site-config.js — THE ONE FILE Matthew edits at events.
 *
 * How to use (takes ~1 minute):
 *   1. Change any value below (colors, hero text, links...).
 *   2. Save, refresh the browser. Done — pages that load this file
 *      pick up the new values automatically via window.SiteConfig.
 *
 * Classic script, no dependencies. Keep the property names as-is;
 * generated pages (templates/*.html, people/*.html) read from them.
 */
(function () {
  "use strict";

  window.SiteConfig = {
    siteName: "Valley's AI Playground",
    tagline: "ai.mattyjacks.com · MattyJacks LLC",
    owner: "Matthew Jackson",
    concierge: "Valley Net",
    email: "matt@mattyjacks.com",

    colors: {
      bg: "#070b1a",
      bg2: "#0b1230",
      ink: "#eef4ff",
      muted: "#aab8d8",
      pink: "#ff4fd8",
      blue: "#38e1ff",
      gold: "#ffcf5c"
    },

    navLinks: [
      { label: "Home", href: "../index.html" },
      { label: "Demos", href: "../demos.html" },
      { label: "Game", href: "../game.html" },
      { label: "Prompts", href: "../prompts.html" },
      { label: "Workflow", href: "../workflow.html" },
      { label: "About", href: "../about.html" },
      { label: "Contact", href: "../contact.html" },
      { label: "People", href: "index.html" }
    ],

    hero: {
      kicker: "Made live at an event · Directed by Matthew Jackson",
      title: "Made for you, in minutes",
      sub: "Matthew spun up this page live — plain HTML, CSS, and JavaScript. No frameworks. No tracking. Just neon and DIE TRYING energy."
    },

    services: [
      { title: "Live AI demos", text: "Counters, cards, and theme tools running in plain JavaScript." },
      { title: "Neon reaction game", text: "Wait for green, then strike. Best time tracked per session." },
      { title: "Prompt techniques", text: "Copy-paste patterns Valley actually uses." }
    ],

    socials: [
      { label: "Email", href: "mailto:matt@mattyjacks.com" },
      { label: "Main site", href: "https://mattyjacks.com" }
    ],

    footerNote: "An AI-made page by MattyJacks LLC. Content is AI-assisted and human-reviewed."
  };

  /* Optional auto-apply: on pages that opt in, reflect brand colors and
   * text without editing each page. Elements opt in with data attributes:
   *   data-site-name, data-site-tagline, data-owner-email, data-hero-*
   * Never throws — if the DOM has no hooks, this is a no-op. */
  function applyConfig() {
    var cfg = window.SiteConfig;
    if (!cfg || !document || !document.querySelectorAll) { return; }
    try {
      var root = document.documentElement;
      if (cfg.colors) {
        if (cfg.colors.bg) { root.style.setProperty("--bg", cfg.colors.bg); }
        if (cfg.colors.bg2) { root.style.setProperty("--bg-2", cfg.colors.bg2); }
        if (cfg.colors.ink) { root.style.setProperty("--ink", cfg.colors.ink); }
        if (cfg.colors.muted) { root.style.setProperty("--muted", cfg.colors.muted); }
        if (cfg.colors.pink) { root.style.setProperty("--pink", cfg.colors.pink); }
        if (cfg.colors.blue) { root.style.setProperty("--blue", cfg.colors.blue); }
        if (cfg.colors.gold) { root.style.setProperty("--gold", cfg.colors.gold); }
      }
      var hooks = {
        "site-name": cfg.siteName,
        "site-tagline": cfg.tagline,
        "owner-email": cfg.email,
        "hero-kicker": cfg.hero && cfg.hero.kicker,
        "hero-title": cfg.hero && cfg.hero.title,
        "hero-sub": cfg.hero && cfg.hero.sub
      };
      Object.keys(hooks).forEach(function (key) {
        var value = hooks[key];
        if (value === undefined || value === null) { return; }
        var nodes = document.querySelectorAll("[data-" + key + "]");
        for (var i = 0; i < nodes.length; i++) {
          if (key === "owner-email" && nodes[i].tagName === "A") {
            nodes[i].setAttribute("href", "mailto:" + value);
          }
          nodes[i].textContent = value;
        }
      });
    } catch (err) { /* decorative only — never break the page */ }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyConfig);
  } else {
    applyConfig();
  }
})();
