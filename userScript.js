/*
 * Page helper for a TV browser: remote-control navigation and page tidying.
 * Keep the syntax no newer than ES2020 (Chromium 94).
 */
(function () {
  "use strict";
  if (window.__a13tv) return;
  window.__a13tv = true;

  var isTop = window.top === window;

  // ---------------------------------------------------------------------------------------
  // 1. Advertising
  // ---------------------------------------------------------------------------------------

  // Hosts that only serve ads, ad auctions or ad tracking on this site.
  var AD_HOSTS = [
    "doubleclick.net",
    "googlesyndication.com",
    "googletagservices.com",
    "googleadservices.com",
    "imasdk.googleapis.com",
    "taboola.com",
    "tblcontent.com",
    "valuad.cloud",
    "dxmdp.com",
    "minute-ly.com",
    "outbrain.com",
    "criteo.com",
    "criteo.net",
    "amazon-adsystem.com",
    "adnxs.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "adsrvr.org",
    "moatads.com",
    "scorecardresearch.com",
  ];

  function isAdUrl(value) {
    if (!value) return false;
    var host;
    try {
      host = new URL(String(value), location.href).hostname;
    } catch (e) {
      return false;
    }
    for (var i = 0; i < AD_HOSTS.length; i++) {
      var h = AD_HOSTS[i];
      if (host === h || host.slice(-h.length - 1) === "." + h) return true;
    }
    return false;
  }

  // An empty script that loads successfully. 13tv decides whether to show its player by
  // loading Google's video-ad library and refusing to play if that load fails; a script that
  // loads but contains nothing satisfies the check without running any ad code.
  var EMPTY_SCRIPT = "data:text/javascript;charset=utf-8,";

  function patchUrlProperty(proto, name, replacement) {
    var descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor || !descriptor.set) return;
    Object.defineProperty(proto, name, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: descriptor.get,
      set: function (value) {
        descriptor.set.call(this, isAdUrl(value) ? replacement : value);
      },
    });
  }
  patchUrlProperty(HTMLScriptElement.prototype, "src", EMPTY_SCRIPT);
  patchUrlProperty(HTMLIFrameElement.prototype, "src", "about:blank");
  patchUrlProperty(HTMLImageElement.prototype, "src", "data:image/gif;base64,R0lGODlhAQABAAAAACw=");

  var nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (typeof name === "string" && name.toLowerCase() === "src" && isAdUrl(value)) {
      if (this.tagName === "SCRIPT") value = EMPTY_SCRIPT;
      else if (this.tagName === "IFRAME") value = "about:blank";
    }
    return nativeSetAttribute.call(this, name, value);
  };

  // Ad requests made from code: fail them the way a blocked request fails.
  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url;
      if (isAdUrl(url)) return Promise.reject(new TypeError("Failed to fetch"));
      return nativeFetch.call(this, input, init);
    };
  }
  var nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__a13Blocked = isAdUrl(url);
    return nativeOpen.apply(this, arguments);
  };
  var nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (this.__a13Blocked) {
      var xhr = this;
      setTimeout(function () {
        xhr.dispatchEvent(new Event("error"));
        xhr.dispatchEvent(new Event("loadend"));
      }, 0);
      return undefined;
    }
    return nativeSend.apply(this, arguments);
  };
  if (navigator.sendBeacon) {
    var nativeBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      return isAdUrl(url) ? true : nativeBeacon(url, data);
    };
  }

  // ---------------------------------------------------------------------------------------
  // 2. Tidying up
  // ---------------------------------------------------------------------------------------

  var AD_LABEL = "פרסומת"; // "advertisement"

  var STYLE = [
    "[data-a13-hidden]{display:none!important}",
    // Frame around the item the remote is on
    "#a13-ring{position:fixed;left:0;top:0;border:5px solid #ff4d8d;border-radius:12px;box-sizing:border-box;",
    "box-shadow:0 0 0 3px #fff;z-index:2147483647;pointer-events:none;display:none}",
    "html.a13-full #a13-ring{display:none!important}",
    // Full-screen video mode: the video covers the screen, its wrappers are flattened
    "html.a13-full,html.a13-full body{overflow:hidden!important;background:#000!important}",
    "html.a13-full .a13-target{position:fixed!important;top:0!important;left:0!important;width:100vw!important;",
    "height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;",
    "border:0!important;transform:none!important;z-index:2147483646!important;background:#000!important}",
    "html.a13-full video.a13-target{object-fit:contain!important}",
    "html.a13-full .a13-chain{position:static!important;transform:none!important;filter:none!important;",
    "perspective:none!important;contain:none!important;will-change:auto!important;isolation:auto!important;",
    "opacity:1!important;z-index:auto!important;overflow:visible!important;clip-path:none!important}",
    // Hint and progress bar shown in full-screen mode
    "#a13-osd{position:fixed;left:0;right:0;bottom:0;padding:28px 60px 36px;z-index:2147483647;display:none;",
    "background:linear-gradient(transparent,rgba(0,0,0,.85));color:#fff;font:28px/1.3 sans-serif;direction:ltr}",
    "html.a13-full #a13-osd.a13-show{display:block}",
    "#a13-osd .bar{height:8px;background:rgba(255,255,255,.3);border-radius:4px;margin-top:16px;overflow:hidden}",
    "#a13-osd .bar>i{display:block;height:100%;width:0;background:#ff4d8d}",
    "#a13-osd .row{display:flex;justify-content:space-between}",
  ].join("");

  function addStyle() {
    if (document.getElementById("a13-style")) return;
    var style = document.createElement("style");
    style.id = "a13-style";
    style.textContent = STYLE;
    (document.head || document.documentElement).appendChild(style);
  }

  function isAdLabelOnly(el) {
    var text = el.textContent.trim();
    if (text === AD_LABEL) return true;
    if (text !== "") return false;
    var pseudo = ["::before", "::after"];
    for (var i = 0; i < pseudo.length; i++) {
      if (getComputedStyle(el, pseudo[i]).content.indexOf(AD_LABEL) !== -1) return true;
    }
    return false;
  }

  // With the ads gone the site still leaves boxes labelled "advertisement"; hide each one.
  function hideAdBoxes() {
    if (!document.body) return;
    var candidates = document.querySelectorAll(
      "div:not([data-a13-hidden]),aside:not([data-a13-hidden]),section:not([data-a13-hidden])",
    );
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.childElementCount > 3 || el.querySelector("video,img[src],a[href]")) continue;
      if (!isAdLabelOnly(el)) continue;
      var box = el;
      while (
        box.parentElement &&
        box.parentElement !== document.body &&
        box.parentElement.childElementCount === 1 &&
        box.parentElement.textContent.trim().replace(AD_LABEL, "") === ""
      ) {
        box = box.parentElement;
      }
      box.setAttribute("data-a13-hidden", "ad-box");
    }
    // Frames that were pointed at an ad host before this script could intercept them.
    var frames = document.querySelectorAll("iframe[src]");
    for (var j = 0; j < frames.length; j++) {
      if (isAdUrl(frames[j].getAttribute("src"))) frames[j].setAttribute("data-a13-hidden", "ad-frame");
    }
  }

  var sweepTimer = 0;
  var lastKey = 0;
  function scheduleSweep(delay) {
    if (sweepTimer) return;
    sweepTimer = setTimeout(function () {
      sweepTimer = 0;
      if (isFull()) return;
      if (Date.now() - lastKey < 1500) scheduleSweep(1500);
      else hideAdBoxes();
    }, delay || 2000);
  }

  // ---------------------------------------------------------------------------------------
  // 3. Remote control
  // ---------------------------------------------------------------------------------------
  // Only the top page handles keys; frames (if any) are driven through it.

  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: 10009, // Samsung remote "Return"
    PLAY: 415, PAUSE: 19, STOP: 413, PLAY_PAUSE: 10252, REWIND: 412, FAST_FORWARD: 417,
  };

  var ring = null;
  var osd = null;
  var current = null; // the element the remote is on
  var osdTimer = 0;

  function mainVideo() {
    var videos = document.querySelectorAll("video");
    var best = null;
    var bestArea = 0;
    for (var i = 0; i < videos.length; i++) {
      var r = videos[i].getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) {
        best = videos[i];
        bestArea = area;
      }
    }
    return best;
  }

  function isFull() {
    return document.documentElement.classList.contains("a13-full");
  }

  function setFull(on) {
    var rootEl = document.documentElement;
    var marked = document.querySelectorAll(".a13-target,.a13-chain");
    for (var i = 0; i < marked.length; i++) marked[i].classList.remove("a13-target", "a13-chain");
    if (!on) {
      rootEl.classList.remove("a13-full");
      return;
    }
    var video = mainVideo();
    if (!video) return;
    video.classList.add("a13-target");
    for (var el = video.parentElement; el && el !== rootEl; el = el.parentElement) el.classList.add("a13-chain");
    rootEl.classList.add("a13-full");
    showOsd();
  }

  function fmt(seconds) {
    if (!isFinite(seconds)) return "LIVE";
    var s = Math.max(0, Math.floor(seconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
  }

  function showOsd() {
    var video = mainVideo();
    if (!osd || !video) return;
    var live = !isFinite(video.duration);
    osd.querySelector(".time").textContent = live ? "LIVE" : fmt(video.currentTime) + " / " + fmt(video.duration);
    osd.querySelector(".state").textContent = video.paused ? "❚❚" : "▶";
    osd.querySelector(".bar>i").style.width = live ? "100%" : (100 * video.currentTime) / video.duration + "%";
    osd.classList.add("a13-show");
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () {
      if (!mainVideo() || !mainVideo().paused) osd.classList.remove("a13-show");
    }, 4000);
  }

  function togglePlay() {
    var video = mainVideo();
    if (!video) return;
    if (video.paused) {
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      video.pause();
    }
    setTimeout(showOsd, 50);
  }

  function seek(delta) {
    var video = mainVideo();
    if (!video || !isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration - 1, video.currentTime + delta));
    showOsd();
  }

  var NATIVE = "a[href],button,input:not([type=hidden]),select,textarea,video,[role=button],[role=link]," +
    "[role=tab],[role=menuitem],[onclick],[tabindex]:not([tabindex='-1'])";

  function isShown(el) {
    var r = rectOf(el);
    if (r.width < 14 || r.height < 14) return false;
    for (var n = el; n && n !== document.documentElement; n = n.parentElement) {
      var st = getComputedStyle(n);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      if (n.getAttribute("aria-hidden") === "true" || n.hasAttribute("data-a13-hidden")) return false;
    }
    // Something fixed on top of it (a dialog, a banner) means it cannot be chosen.
    var x = r.left + r.width / 2;
    var y = r.top + r.height / 2;
    if (x < 0 || x >= window.innerWidth || y < window.innerHeight * 0.2 || y >= window.innerHeight) return true;
    var hit = document.elementFromPoint(x, y);
    if (!hit || el.contains(hit) || hit.contains(el)) return true;
    for (var h = hit; h && h !== document.body; h = h.parentElement) {
      if (getComputedStyle(h).position === "fixed") return h.contains(el);
    }
    return true;
  }

  // Whether an element is a control, or a plain box the site makes clickable. Remembered,
  // because asking for the style of every box on each key press is what makes a TV crawl.
  var kinds = new WeakMap();
  function isClickable(el) {
    var known = kinds.get(el);
    if (known !== undefined) return known;
    var result = el.matches(NATIVE);
    if (!result && getComputedStyle(el).cursor === "pointer") {
      result = !(el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer") &&
        !el.closest(NATIVE) && !el.querySelector(NATIVE);
    }
    kinds.set(el, result);
    return result;
  }

  // Everything that could be chosen within about a screen of what is visible.
  function candidates() {
    var all = document.querySelectorAll(NATIVE + ",div,span,li,img,svg,label");
    var h = window.innerHeight;
    var w = window.innerWidth;
    var list = [];
    for (var i = 0; i < all.length; i++) {
      var r = rectOf(all[i]);
      if (r.width < 14 || r.height < 14 || r.bottom < -h || r.top > 2 * h || r.right < -w || r.left > 2 * w) continue;
      if (isClickable(all[i])) list.push(all[i]);
    }
    return list;
  }

  // A link wrapped around a floated or absolutely placed picture has no useful size of its own.
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    if ((r.width < 14 || r.height < 14) && el.firstElementChild) return el.firstElementChild.getBoundingClientRect();
    return r;
  }

  function drawRing() {
    if (!ring) return;
    if (!current || !current.isConnected) {
      ring.style.display = "none";
      return;
    }
    var r = rectOf(current);
    var key = r.left + "," + r.top + "," + r.width + "," + r.height;
    if (ring.__a13At === key && ring.style.display === "block") return;
    ring.__a13At = key;
    ring.style.display = r.width ? "block" : "none";
    ring.style.transform = "translate(" + (r.left - 6) + "px," + (r.top - 6) + "px)";
    ring.style.width = r.width + 12 + "px";
    ring.style.height = r.height + 12 + "px";
  }

  function select(el) {
    current = el;
    var r = rectOf(el);
    var h = window.innerHeight;
    var w = window.innerWidth;
    if (r.top < h * 0.15 || r.bottom > h * 0.9 || r.left < 0 || r.right > w) {
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    }
    fire(el, "mouseover"); // opens hover menus
    drawRing();
  }

  function selectFirst(list) {
    var visible = list.filter(function (el) {
      var r = rectOf(el);
      return r.top >= 0 && r.top < window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
    });
    var cards = visible.filter(function (el) {
      var r = rectOf(el);
      return r.width > 150 && r.height > 90;
    });
    var el = cards.find(isShown) || visible.find(isShown) || list.find(isShown);
    if (el) select(el);
  }

  // The nearest item in the pressed direction. Left/right stay on the same row.
  function nearest(list, dx, dy) {
    var from = rectOf(current);
    var fx = from.left + from.width / 2;
    var fy = from.top + from.height / 2;
    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === current || el.contains(current) || current.contains(el)) continue;
      var r = rectOf(el);
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var ahead = (cx - fx) * dx + (cy - fy) * dy;
      if (ahead <= 4) continue;
      var gap, side;
      if (dx) {
        if (Math.min(r.bottom, from.bottom) - Math.max(r.top, from.top) <= 0) continue;
        gap = Math.max(0, dx > 0 ? r.left - from.right : from.left - r.right);
        side = Math.abs(cy - fy);
      } else {
        // Must clear the current row, not merely sit a few pixels lower beside it.
        if (dy > 0 ? cy < from.bottom - 4 : cy > from.top + 4) continue;
        gap = Math.max(0, dy > 0 ? r.top - from.bottom : from.top - r.bottom);
        side = Math.max(0, r.left - from.right, from.left - r.right) * 3 + Math.abs(cx - fx) * 0.2;
      }
      scored.push({ el: el, score: gap * 2 + side + ahead * 0.1 });
    }
    scored.sort(function (a, b) { return a.score - b.score; });
    for (var j = 0; j < scored.length; j++) {
      if (isShown(scored[j].el)) return scored[j].el;
    }
    return null;
  }

  function move(dx, dy) {
    var list = candidates();
    if (!current || !current.isConnected || !isShown(current)) {
      selectFirst(list);
      return;
    }
    var next = nearest(list, dx, dy);
    if (next) {
      select(next);
      return;
    }
    // Nothing further: scroll, which also makes the site load more rows.
    if (dy) window.scrollBy({ top: dy * window.innerHeight * 0.6, behavior: "instant" });
    drawRing();
  }

  function fire(el, type) {
    var r = rectOf(el);
    var init = {
      bubbles: true, cancelable: true, view: window, button: 0,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
    };
    try {
      if (type.indexOf("pointer") === 0 && window.PointerEvent) {
        init.pointerId = 1;
        init.pointerType = "mouse";
        init.isPrimary = true;
        el.dispatchEvent(new PointerEvent(type, init));
      } else {
        el.dispatchEvent(new MouseEvent(type, init));
      }
    } catch (e) {
      /* ignore */
    }
  }

  function press() {
    if (!current || !current.isConnected) {
      selectFirst(candidates());
      return;
    }
    // OK on a playing video goes back to full screen.
    var video = mainVideo();
    if (video && !video.paused) {
      var v = video.getBoundingClientRect();
      var r = rectOf(current);
      var x = r.left + r.width / 2;
      var y = r.top + r.height / 2;
      if (v.width > 200 && x >= v.left && x <= v.right && y >= v.top && y <= v.bottom) {
        setFull(true);
        return;
      }
    }
    if (current.tagName === "VIDEO") {
      togglePlay();
      return;
    }
    var editable = /^(INPUT|TEXTAREA|SELECT)$/.test(current.tagName);
    fire(current, "pointerdown");
    fire(current, "mousedown");
    if (editable) current.focus();
    fire(current, "pointerup");
    fire(current, "mouseup");
    if (current.click) current.click();
    else fire(current, "click");
  }

  function onKeyDown(event) {
    var code = event.keyCode;
    var handled = true;
    if (event.repeat && Date.now() - lastKey < 150) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    if (isFull()) {
      switch (code) {
        case KEY.ENTER: togglePlay(); break;
        case KEY.LEFT: seek(-10); break;
        case KEY.RIGHT: seek(10); break;
        case KEY.UP: case KEY.DOWN: showOsd(); break;
        case KEY.BACK: case KEY.STOP: setFull(false); break;
        case KEY.PLAY: case KEY.PAUSE: case KEY.PLAY_PAUSE: togglePlay(); break;
        case KEY.REWIND: seek(-30); break;
        case KEY.FAST_FORWARD: seek(30); break;
        default: handled = false;
      }
    } else {
      // While typing in a text field, leave the keys to the on-screen keyboard.
      var active = document.activeElement;
      var typing = active && /^(INPUT|TEXTAREA)$/.test(active.tagName);
      switch (code) {
        case KEY.LEFT: if (typing) handled = false; else move(-1, 0); break;
        case KEY.RIGHT: if (typing) handled = false; else move(1, 0); break;
        case KEY.UP: if (typing) active.blur(); move(0, -1); break;
        case KEY.DOWN: if (typing) active.blur(); move(0, 1); break;
        case KEY.ENTER: if (typing) handled = false; else press(); break;
        case KEY.BACK:
          if (typing) active.blur();
          else if (history.length > 1) history.back();
          else handled = false; // let the TV close the app
          break;
        case KEY.PLAY: case KEY.PAUSE: case KEY.PLAY_PAUSE: togglePlay(); break;
        case KEY.STOP: { var v = mainVideo(); if (v) v.pause(); break; }
        case KEY.REWIND: seek(-30); break;
        case KEY.FAST_FORWARD: seek(30); break;
        default: handled = false;
      }
    }

    lastKey = Date.now(); // measured after the work, so queued repeats are dropped
    if (handled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function buildUi() {
    if (!isTop || !document.body || document.getElementById("a13-ring")) return;
    ring = document.createElement("div");
    ring.id = "a13-ring";
    osd = document.createElement("div");
    osd.id = "a13-osd";
    osd.innerHTML =
      '<div class="row"><span class="state"></span><span class="time"></span></div><div class="bar"><i></i></div>';
    document.body.appendChild(ring);
    document.body.appendChild(osd);
    // Keeps the frame on its item while the page scrolls, slides or reloads.
    setInterval(drawRing, 250);
    window.addEventListener("scroll", drawRing, true);
  }

  // ---------------------------------------------------------------------------------------
  // Start-up
  // ---------------------------------------------------------------------------------------

  if (isTop) {
    window.addEventListener("keydown", onKeyDown, true);
    // Leaving a video page (the site navigates without reloading) must leave full-screen mode.
    window.addEventListener("popstate", function () { setFull(false); });
    // Going full screen automatically when playback starts keeps the remote flow short.
    document.addEventListener(
      "playing",
      function (event) {
        var t = event.target;
        if (t && t.tagName === "VIDEO" && t === mainVideo() && !t.muted && !isFull()) setFull(true);
      },
      true,
    );
    document.addEventListener(
      "ended",
      function (event) {
        if (event.target && event.target.tagName === "VIDEO") setFull(false);
      },
      true,
    );
    document.addEventListener("timeupdate", function () {
      if (isFull() && osd && osd.classList.contains("a13-show")) showOsd();
    }, true);
  }

  // The site caps its player at a low bitrate (about 480p). Pick the best picture the video
  // offers, once per video, so a choice made later in the player's own menu is kept.
  function useBestQuality() {
    var api = window.KalturaPlayer;
    if (!api || !api.getPlayers) return;
    var players = api.getPlayers();
    Object.keys(players).forEach(function (id) {
      try {
        var tracks = players[id].getTracks("video").slice();
        if (!tracks.length) return;
        tracks.sort(function (a, b) {
          return b.height - a.height || b.bandwidth - a.bandwidth;
        });
        var best = tracks[0];
        if (best.__a13Picked) return;
        best.__a13Picked = true;
        players[id].selectTrack(best);
      } catch (e) {
        /* player not ready yet */
      }
    });
  }

  function start() {
    setInterval(useBestQuality, 2000);
    addStyle();
    buildUi();
    hideAdBoxes();
    new MutationObserver(function () {
      scheduleSweep();
      // The site replaces <body> content on navigation; keep our frame attached.
      if (isTop && ring && !ring.isConnected) {
        document.body.appendChild(ring);
        document.body.appendChild(osd);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
