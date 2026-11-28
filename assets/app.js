/* CarDNA — shared UI behaviour */
(function () {
  "use strict";

  /* ---------------------------------------------------------------- theme
     Dark by default; light when the visitor picks it, remembered per browser.
     The toggle sits in the header actions so it is reachable on every page.
     The control carries the icon of what pressing it does — a sun while the page is dark — because
     a one-word label ("Light") read as a statement of the current mode to some people. The words
     live in the accessible name and the tooltip instead. */
  var THEME_KEY = "cardna.theme";
  var root = document.documentElement;

  var SUN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4' +
    'M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" stroke-linecap="round"/></svg>';

  var MOON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'aria-hidden="true" focusable="false"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function applyTheme(theme) {
    if (theme === "light") { root.setAttribute("data-theme", "light"); }
    else { root.removeAttribute("data-theme"); }

    var light = theme === "light";
    document.querySelectorAll("[data-theme-toggle]").forEach(function (button) {
      button.innerHTML = light ? MOON_ICON : SUN_ICON;
      button.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
      button.title = light ? "Switch to dark mode" : "Switch to light mode";
    });
  }

  function currentTheme() {
    try { return window.localStorage.getItem(THEME_KEY) || "dark"; }
    catch (err) { return "dark"; }
  }

  applyTheme(currentTheme());

  function addToggle() {
    var host = document.querySelector(".header-actions") || document.querySelector(".nav");
    if (!host || host.querySelector("[data-theme-toggle]")) { return; }

    var button = document.createElement("button");
    button.type = "button";
    button.className = "theme-toggle";
    button.setAttribute("data-theme-toggle", "");
    if (host.classList.contains("nav")) { button.style.marginLeft = "6px"; }
    button.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      try { window.localStorage.setItem(THEME_KEY, next); } catch (err) { /* ignore */ }
      applyTheme(next);
    });
    host.appendChild(button);
    applyTheme(currentTheme());
  }

  addToggle();

  /* mobile navigation */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");

  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.getAttribute("data-open") === "true";
      nav.setAttribute("data-open", open ? "false" : "true");
      toggle.setAttribute("aria-expanded", open ? "false" : "true");
    });

    nav.addEventListener("click", function (event) {
      if (event.target.tagName === "A") {
        nav.setAttribute("data-open", "false");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* current year */
  var year = document.getElementById("year");
  if (year) { year.textContent = String(new Date().getFullYear()); }

  /* ---------------------------------------------------------------- copy
     One way to put text on the clipboard. navigator.clipboard needs a secure context and is
     missing in some in-app browsers, so a textarea route backs it up. Resolves true only when
     the text really reached the clipboard, so a control can say so instead of pretending. */
  function legacyCopy(text) {
    var holder = document.createElement("textarea");
    holder.value = text;
    holder.setAttribute("readonly", "");
    holder.style.position = "fixed";
    holder.style.top = "-1000px";
    holder.style.opacity = "0";
    document.body.appendChild(holder);

    var copied = false;
    try {
      holder.select();
      holder.setSelectionRange(0, text.length);
      copied = document.execCommand("copy");
    } catch (err) {
      copied = false;
    }
    holder.remove();
    return copied;
  }

  function copyText(value) {
    var text = String(value == null ? "" : value);
    if (!text) { return Promise.resolve(false); }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; },
        function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  window.CarDNACopy = { text: copyText };

  /* copy-to-clipboard buttons (delegated, so results rendered later work too) */
  document.addEventListener("click", function (event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-copy]") : null;
    if (!button) { return; }

    var value = button.getAttribute("data-copy");
    if (!value) { return; }

    var original = button.textContent;
    copyText(value).then(function (ok) {
      button.textContent = ok ? "Copied" : "Copy failed";
      if (!ok) {
        button.setAttribute("title", "This browser blocked the copy. Select the link and copy it.");
      }
      window.setTimeout(function () { button.textContent = original; }, 1600);
    });
  });

  /* ---------------------------------------------------------------- tabs */
  var tablist = document.querySelector(".tabbar-inner");
  if (!tablist) { return; }

  var tabs = Array.prototype.slice.call(tablist.querySelectorAll("[data-tab]"));
  var panels = Array.prototype.slice.call(document.querySelectorAll(".panel[role='tabpanel']"));
  var tabbar = tablist.closest ? tablist.closest(".tabbar") : null;

  function updateTabOverflowHint() {
    if (!tabbar) { return; }
    var hasMore = tablist.scrollWidth > tablist.clientWidth + 1 &&
      tablist.scrollLeft + tablist.clientWidth < tablist.scrollWidth - 1;
    tabbar.classList.toggle("has-more-tabs", hasMore);
  }

  function activate(name, updateHash) {
    var found = false;

    tabs.forEach(function (tab) {
      var selected = tab.getAttribute("data-tab") === name;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.setAttribute("tabindex", selected ? "0" : "-1");
      if (selected) {
        found = true;
        /* Adjust only the horizontal tab scroller; scrollIntoView can move the page itself. */
        var tabRect = tab.getBoundingClientRect();
        var listRect = tablist.getBoundingClientRect();
        var padding = window.getComputedStyle(tablist);
        var leftEdge = listRect.left + (parseFloat(padding.paddingLeft) || 0);
        var rightEdge = listRect.right - (parseFloat(padding.paddingRight) || 0);
        if (tabRect.left < leftEdge) {
          tablist.scrollLeft -= leftEdge - tabRect.left;
        } else if (tabRect.right > rightEdge) {
          tablist.scrollLeft += tabRect.right - rightEdge;
        }
      }
    });

    if (!found) { return false; }

    panels.forEach(function (panel) {
      panel.hidden = panel.id !== "panel-" + name;
    });

    var navKey = name === "overview" ? "home" : name;
    document.querySelectorAll(".site-header .nav [data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === navKey) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    var scroller = document.querySelector(".app-scroll");
    if (scroller) { scroller.scrollTop = 0; }

    if (updateHash !== false && window.history.replaceState) {
      window.history.replaceState({}, "", "#" + name);
    }
    updateTabOverflowHint();
    return true;
  }

  tablist.addEventListener("scroll", updateTabOverflowHint, { passive: true });
  window.addEventListener("resize", updateTabOverflowHint);

  tablist.addEventListener("click", function (event) {
    var tab = event.target.closest ? event.target.closest("[data-tab]") : null;
    if (!tab) { return; }
    activate(tab.getAttribute("data-tab"), true);
  });

  tablist.addEventListener("keydown", function (event) {
    var keys = { ArrowRight: 1, ArrowLeft: -1 };
    if (!(event.key in keys)) { return; }
    event.preventDefault();

    var current = tabs.findIndex(function (tab) {
      return tab.getAttribute("aria-selected") === "true";
    });
    var next = (current + keys[event.key] + tabs.length) % tabs.length;
    activate(tabs[next].getAttribute("data-tab"), true);
    tabs[next].focus();
  });

  /* deep links: index.html#catalogue → open that tab */
  var fromHash = (window.location.hash || "").replace("#", "");
  if (!activate(fromHash, false)) { activate("overview", false); }

  window.addEventListener("hashchange", function () {
    activate((window.location.hash || "").replace("#", ""), false);
  });

  /* links on this page that point at a tab */
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    if (link.closest(".tabbar")) { return; }
    link.addEventListener("click", function () {
      activate(link.getAttribute("href").slice(1), true);
    });
  });
})();
