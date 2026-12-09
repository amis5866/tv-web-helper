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
      if (isFull() || lib.open) return;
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
    if (lib.open) {
      libKey(event);
      return;
    }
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
  // 4. Library: a TV-style screen of shows, seasons and episodes that plays the video itself
  // ---------------------------------------------------------------------------------------
  // The site's page JSON lists the shows; the video service behind the site hands out the
  // stream. Playing that stream in a plain video element skips the site's player and its ads.

  var KALTURA = "https://cdnapisec.kaltura.com/api_v3/service/multirequest";
  var PARTNER = 2748741;
  var STORE = "a13lib";
  var lib = { open: false, build: "", rows: [], r: 0, c: 0, stack: [], render: null, root: null, main: null, head: null, info: null, vid: null, pl: null, msg: null, focused: false, restore: null, series: null, seasons: {}, cur: null, resumeAt: 0, lastSave: 0, plTimer: 0, view: "", hls: null, native: false };

  var LIB_CSS = [
    "#a13-app{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;background:#0d0d14;color:#fff;font:1vw/1.35 sans-serif;direction:rtl;overflow:hidden;display:none}",
    "html.a13-lib #a13-app{display:block}html.a13-lib,html.a13-lib body{overflow:hidden!important}",
    "#a13-app *{box-sizing:border-box}",
    "#a13-head{height:6em;padding:1.6em 3em 0;font-size:2.3em;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    "#a13-main{position:absolute;left:0;right:0;top:6em;bottom:9em;padding:0 3em;overflow:hidden}",
    "#a13-info{position:absolute;left:0;right:0;bottom:0;height:9em;padding:1em 3em;background:#14141f;font-size:1.25em;overflow:hidden}",
    "#a13-info b{display:block;font-size:1.25em;margin-bottom:.25em}#a13-info span{color:#bbb}",
    ".a13-sec{font-size:1.5em;font-weight:bold;margin:.8em 0 .5em;color:#ff7aa8}",
    ".a13-grid{display:grid;gap:1.2em;margin-bottom:1.5em}",
    ".a13-card{position:relative;border-radius:.6em;overflow:hidden;background:#1c1c2a;border:.28em solid transparent;transition:transform .12s}",
    ".a13-card.on{border-color:#ff4d8d;transform:scale(1.06);z-index:2;box-shadow:0 0 0 .15em #fff}",
    ".a13-card .im{width:100%;background:#262636 center/cover no-repeat}",
    ".a13-card.p .im{padding-top:150%}.a13-card.w .im{padding-top:56.25%}",
    ".a13-card .t{padding:.5em .6em;font-size:1.1em;height:3.1em;overflow:hidden}",
    ".a13-card .bar{position:absolute;left:0;right:0;bottom:3.1em;height:.35em;background:rgba(255,255,255,.25)}",
    ".a13-card .bar i{display:block;height:100%;background:#ff4d8d}",
    ".a13-card .ok{position:absolute;top:.4em;left:.4em;background:#2ecc71;border-radius:50%;width:1.6em;height:1.6em;text-align:center;line-height:1.6em;font-size:1em}",
    ".a13-row{padding:.9em 1.2em;margin:.5em 0;border-radius:.6em;background:#1c1c2a;border:.28em solid transparent;font-size:1.6em}",
    ".a13-row.on{border-color:#ff4d8d;background:#2a2a40}",
    ".a13-note{font-size:1.5em;color:#aaa;padding:2em 0}",
    ".a13-card .star{position:absolute;top:.2em;right:.35em;color:#ffd23f;font-size:1.6em;text-shadow:0 0 .3em #000}",
    ".a13-q{font-size:2em;padding:.4em .8em;margin-bottom:.6em;border-radius:.5em;background:#1c1c2a;min-height:1.8em;direction:rtl}",
    ".a13-q.empty{color:#777}",
    ".a13-key{padding:.5em 0;text-align:center;font-size:1.7em;border-radius:.4em;background:#1c1c2a;border:.2em solid transparent}",
    ".a13-key.on{border-color:#ff4d8d;background:#2a2a40}",
    "#a13-pl{position:absolute;left:0;top:0;right:0;bottom:0;background:#000;display:none}",
    "#a13-app.play #a13-pl{display:block}#a13-vid{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;background:#000}",
    "#a13-msg{position:absolute;left:0;right:0;top:45%;text-align:center;font-size:2em;text-shadow:0 0 .4em #000}",
    "#a13-osd2{position:absolute;left:0;right:0;bottom:0;padding:2em 4em 2.4em;background:linear-gradient(transparent,rgba(0,0,0,.9));font-size:1.6em;display:none;direction:ltr}",
    "#a13-osd2.show{display:block}#a13-osd2 .ttl{font-size:1.2em;margin-bottom:.5em;direction:rtl;text-align:right}",
    "#a13-osd2 .row{display:flex;justify-content:space-between}",
    "#a13-osd2 .bar{height:.5em;background:rgba(255,255,255,.3);border-radius:.3em;margin-top:.6em;overflow:hidden}",
    "#a13-osd2 .bar i{display:block;height:100%;width:0;background:#ff4d8d}",
  ].join("");

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function loadStore() {
    try {
      return JSON.parse(localStorage.getItem(STORE)) || {};
    } catch (e) {
      return {};
    }
  }
  function saveStore(s) {
    try {
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch (e) {
      /* storage full or blocked */
    }
  }

  var FAVS = "a13fav";
  function loadFavs() {
    try { return JSON.parse(localStorage.getItem(FAVS)) || []; } catch (e) { return []; }
  }
  function isFav(id) {
    return loadFavs().some(function (f) { return f.id === id; });
  }
  // Adds or removes a show; returns true when it is now a favourite.
  function toggleFav(sr) {
    var list = loadFavs();
    var keep = list.filter(function (f) { return f.id !== sr.id; });
    var now = keep.length === list.length;
    if (now) keep.push({ id: sr.id, name: sr.name, desc: sr.desc, poster: sr.poster });
    try { localStorage.setItem(FAVS, JSON.stringify(keep)); } catch (e) { /* storage blocked */ }
    return now;
  }

  // ----- data
  function readBuild(text) {
    var m = /"buildId":"([^"]+)"/.exec(text);
    return m ? m[1] : "";
  }
  function refreshBuild() {
    return fetch("/allshows/", { credentials: "same-origin" }).then(function (r) { return r.text(); }).then(function (t) {
      lib.build = readBuild(t) || lib.build;
    });
  }
  function api(path, retried) {
    return fetch("/_next/data/" + lib.build + "/he" + path, { credentials: "same-origin" }).then(function (r) {
      if (r.ok) return r.json();
      if (retried) throw new Error("http " + r.status);
      return refreshBuild().then(function () { return api(path, true); });
    });
  }

  function img(images, names, w, h) {
    var url = "";
    for (var n = 0; n < names.length && !url; n++) {
      for (var i = 0; i < (images || []).length; i++) {
        if (images[i].imageTypeName === names[n] || images[i].ratio === names[n]) { url = images[i].url; break; }
      }
    }
    if (!url && images && images[0]) url = images[0].url;
    if (!url) return "";
    return url.indexOf("GetImage") < 0 ? url : url.split("/width/")[0].replace(/\/$/, "") + "/width/" + w + "/height/" + h + "/quality/80";
  }

  function getSeries() {
    if (lib.series) return Promise.resolve(lib.series);
    return api("/allshows/screen/1170108.json?all=screen&all=1170108").then(function (j) {
      var seen = {};
      var out = [];
      (j.pageProps.leafs || []).forEach(function (leaf) {
        (leaf.child || []).forEach(function (s) {
          var id = s.metas && s.metas.SeriesID;
          if (!id || id === "0" || seen[id] || s.metas.MediaType !== "Series") return;
          seen[id] = 1;
          out.push({ id: id, name: (s.name || "").trim(), desc: s.description || "", poster: img(s.images, ["2x3", "Portrait_9_16"], 300, 450) });
        });
      });
      lib.series = out;
      return out;
    });
  }

  function epNumber(e) {
    var m = /פרק\s*(\d+)/.exec(e.name || "");
    if (m) return +m[1];
    var n = e.metas && e.metas.EpisodeNumber;
    return n > 0 ? n : 0;
  }
  function shortName(name) {
    var m = /פרק\s*\d+\s*[:\-–]\s*(.+)$/.exec((name || "").trim());
    return m ? m[1].trim() : (name || "").trim();
  }

  // The seasons of a show, and the episodes of one season (oldest first).
  function getShow(id) {
    return api("/allshows/series/" + id + ".json?all=series&all=" + id).then(function (j) { return j.pageProps.program; });
  }
  function getSeason(series, pos) {
    var key = series.id + "/" + pos;
    if (lib.seasons[key]) return lib.seasons[key];
    var p = api("/allshows/series/" + series.id + "/season/" + pos + ".json?all=series&all=" + series.id + "&all=season&all=" + pos).then(function (j) {
      var prog = j.pageProps.program;
      var list = (prog.episodes || []).filter(function (e) { return e.entryId; }).map(function (e) {
        return {
          entryId: e.entryId, name: shortName(e.name), full: e.name || "", desc: e.description || "", date: e.createDate || 0,
          dur: (e.mediaFiles && e.mediaFiles[0] && e.mediaFiles[0].duration) || 0, num: epNumber(e),
          img: img(e.images, ["16x9", "Landscape"], 480, 270), seriesId: series.id, seriesName: series.name, season: pos,
          seasonName: (prog.season && prog.season.name) || "",
        };
      });
      list.sort(function (a, b) { return (a.num || 1e6) - (b.num || 1e6) || a.date - b.date; });
      return list;
    });
    p.catch(function () { delete lib.seasons[key]; });
    lib.seasons[key] = p;
    return p;
  }

  function getStream(entryId) {
    var body = {
      "1": { service: "session", action: "startWidgetSession", widgetId: "_" + PARTNER },
      "2": { service: "baseEntry", action: "list", ks: "{1:result:ks}", filter: { redirectFromEntryId: entryId },
        responseProfile: { type: 1, fields: "id,name,duration,flavorParamsIds,mediaType,type,tags,status" } },
      "3": { service: "baseEntry", action: "getPlaybackContext", entryId: "{2:result:objects:0:id}", ks: "{1:result:ks}",
        contextDataParams: { objectType: "KalturaContextDataParams", flavorTags: "all" } },
      apiVersion: "3.3.0", format: 1, ks: "", clientTag: "html5:v0.56.1", partnerId: PARTNER,
    };
    return fetch(KALTURA, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (o) {
        var src = ((o[2] && o[2].sources) || []).filter(function (x) { return x.format === "applehttp"; })[0];
        if (!src) throw new Error("no stream");
        return src.url;
      });
  }

  // ----- screen plumbing
  function setHead(text) { lib.head.textContent = text; }
  function clearMain() {
    lib.main.innerHTML = "";
    lib.rows = [];
    lib.focused = false;
    lib.r = 0;
    lib.c = 0;
    lib.info.innerHTML = "";
  }
  function note(text) { lib.main.appendChild(mk("div", "a13-note", text)); }

  // Adds a block of items laid out in `cols` columns; each item is { el, act, info }.
  function addGrid(items, cols) {
    var grid = mk("div", "a13-grid");
    grid.style.gridTemplateColumns = "repeat(" + cols + ",1fr)";
    items.forEach(function (it) { grid.appendChild(it.el); });
    lib.main.appendChild(grid);
    for (var i = 0; i < items.length; i += cols) lib.rows.push(items.slice(i, i + cols));
    if (lib.restore && lib.rows.length > lib.restore.r) {
      var at = lib.restore;
      lib.restore = null;
      focusAt(at.r, at.c);
    } else if (!lib.focused && lib.rows.length) {
      focusAt(0, 0);
    }
  }

  function itemAt(r, c) {
    var row = lib.rows[r];
    return row ? row[Math.min(c, row.length - 1)] : null;
  }
  function focusAt(r, c, first) {
    var it = itemAt(r, c);
    if (!it) return;
    var old = lib.focused ? itemAt(lib.r, lib.c) : null;
    if (old && old.el) old.el.classList.remove("on");
    lib.focused = true;
    lib.r = r;
    lib.c = Math.min(c, lib.rows[r].length - 1);
    it.el.classList.add("on");
    if (r === 0) lib.main.scrollTop = 0;
    else it.el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    if (it.info) it.info(lib.info);
  }

  function go(render) {
    lib.stack.push({ render: lib.render, r: lib.r, c: lib.c });
    lib.restore = null;
    render();
  }
  function back() {
    var prev = lib.stack.pop();
    if (!prev) return false;
    lib.restore = { r: prev.r, c: prev.c };
    prev.render();
    return true;
  }

  function fmtMin(sec) {
    return sec ? Math.round(sec / 60) + " דק׳" : "";
  }
  function fmtDate(sec) {
    if (!sec) return "";
    var d = new Date(sec * 1000);
    return d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear();
  }

  function episodeCard(ep, store) {
    var rec = store[ep.entryId];
    var el = mk("div", "a13-card w");
    var im = mk("div", "im");
    if (ep.img) im.style.backgroundImage = 'url("' + ep.img + '")';
    el.appendChild(im);
    el.appendChild(mk("div", "t", (ep.num ? ep.num + ". " : "") + ep.name));
    var d = rec ? rec.d || ep.dur : 0;
    if (rec && d && rec.t / d > 0.95) el.appendChild(mk("div", "ok", "✓"));
    else if (rec && d && rec.t > 20) {
      var bar = mk("div", "bar");
      var fill = mk("i");
      fill.style.width = Math.min(100, (100 * rec.t) / d) + "%";
      bar.appendChild(fill);
      el.appendChild(bar);
    }
    return {
      el: el,
      act: function () { startPlayer(ep); },
      info: function (box) {
        box.innerHTML = "";
        box.appendChild(mk("b", "", ep.full || ep.name));
        box.appendChild(mk("span", "", [fmtDate(ep.date), fmtMin(ep.dur)].filter(Boolean).join(" · ") + (ep.desc ? " — " + ep.desc : "")));
      },
    };
  }

  // ----- screens
  function seriesCard(sr) {
    var el = mk("div", "a13-card p");
    var im = mk("div", "im");
    if (sr.poster) im.style.backgroundImage = 'url("' + sr.poster + '")';
    el.appendChild(im);
    el.appendChild(mk("div", "t", sr.name));
    if (isFav(sr.id)) el.appendChild(mk("div", "star", "★"));
    return {
      el: el,
      act: function () { go(function () { showSeasons(sr); }); },
      info: function (box) { box.innerHTML = ""; box.appendChild(mk("b", "", sr.name)); box.appendChild(mk("span", "", sr.desc)); },
    };
  }
  function btnItem(text, fn) {
    var el = mk("div", "a13-row", text);
    return { el: el, act: fn, info: function (box) { box.innerHTML = ""; } };
  }

  function showHome() {
    lib.view = "home";
    lib.render = showHome;
    clearMain();
    setHead("רשת 13");
    addGrid([btnItem("🔍  חיפוש תוכנית", function () { go(showSearch); })], 1);
    var store = loadStore();
    var recent = Object.keys(store).map(function (k) { return store[k]; }).filter(function (x) {
      return x.t > 30 && x.d && x.t / x.d < 0.95 && x.ep;
    }).sort(function (a, b) { return b.ts - a.ts; }).slice(0, 8);
    if (recent.length) {
      lib.main.appendChild(mk("div", "a13-sec", "המשך צפייה"));
      var items = recent.map(function (x) {
        var card = episodeCard(x.ep, store);
        card.el.querySelector(".t").textContent = x.ep.seriesName + " · " + (x.ep.num ? x.ep.num + ". " : "") + x.ep.name;
        return card;
      });
      addGrid(items, 4);
    }
    var favs = loadFavs();
    if (favs.length) {
      lib.main.appendChild(mk("div", "a13-sec", "★ המועדפים שלי"));
      addGrid(favs.map(seriesCard), 7);
    }
    lib.main.appendChild(mk("div", "a13-sec", "כל התוכניות"));
    var wait = mk("div", "a13-note", "טוען תוכניות…");
    lib.main.appendChild(wait);
    getSeries().then(function (series) {
      if (lib.view !== "home") return;
      wait.remove();
      addGrid(series.map(seriesCard), 7);
    }).catch(function () {
      wait.textContent = "לא הצלחנו לטעון את התוכניות. אישור לניסיון חוזר.";
      lib.rows.push([{ el: wait, act: function () { showHome(); }, info: function () {} }]);
      focusAt(lib.rows.length - 1, 0);
    });
  }

  // ----- search: an on-screen keyboard and live results
  var KB = {
    he: { cols: 11, keys: "אבגדהוזחטיכלמנסעפצקרשת0123456789", name: "EN" },
    en: { cols: 12, keys: "abcdefghijklmnopqrstuvwxyz0123456789", name: "עב" },
  };
  function norm(t) {
    return (t || "").toLowerCase().replace(/[\u0591-\u05c7]/g, "").replace(/ך/g, "כ").replace(/ם/g, "מ").replace(/ן/g, "נ").replace(/ף/g, "פ").replace(/ץ/g, "צ");
  }
  function searchSeries(list, q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var byName = [], byDesc = [];
    list.forEach(function (sr) {
      var n = norm(sr.name);
      var d = n + " " + norm(sr.desc);
      if (words.every(function (w) { return n.indexOf(w) >= 0; })) byName.push(sr);
      else if (q.trim().length >= 3 && words.every(function (w) { return d.indexOf(w) >= 0; })) byDesc.push(sr);
    });
    return byName.concat(byDesc);
  }

  function showSearch() {
    lib.view = "search";
    lib.render = showSearch;
    clearMain();
    setHead("חיפוש");
    var lang = lib.lang || "he";
    var box = mk("div", "a13-q");
    var kbHost = mk("div");
    var resHost = mk("div");
    lib.main.appendChild(box);
    lib.main.appendChild(kbHost);
    lib.main.appendChild(resHost);
    var all = [];
    var kbRows = [];
    var resRows = [];
    var loaded = false;

    function key(label, fn) {
      return { el: mk("div", "a13-key", label), act: fn, info: function () {} };
    }
    function buildKeys() {
      kbHost.innerHTML = "";
      kbRows = [];
      var def = KB[lang];
      var grid = mk("div", "a13-grid");
      grid.style.gridTemplateColumns = "repeat(" + def.cols + ",1fr)";
      var items = def.keys.split("").map(function (ch) {
        return key(ch, function () { lib.query = (lib.query || "") + ch; update(); });
      });
      items.forEach(function (it) { grid.appendChild(it.el); });
      for (var i = 0; i < items.length; i += def.cols) kbRows.push(items.slice(i, i + def.cols));
      var ctl = [
        key("רווח", function () { lib.query = (lib.query || "") + " "; update(); }),
        key("⌫ מחק", function () { lib.query = (lib.query || "").slice(0, -1); update(); }),
        key("נקה", function () { lib.query = ""; update(); }),
        key(def.name, function () { lang = lang === "he" ? "en" : "he"; lib.lang = lang; var at = lib.c; buildKeys(); lib.rows = kbRows.concat(resRows); lib.focused = false; focusAt(kbRows.length - 1, at); }),
      ];
      var cg = mk("div", "a13-grid");
      cg.style.gridTemplateColumns = "repeat(4,1fr)";
      ctl.forEach(function (it) { cg.appendChild(it.el); });
      kbHost.appendChild(grid);
      kbHost.appendChild(cg);
      kbRows.push(ctl);
    }
    function update() {
      var q = lib.query || "";
      box.textContent = q || "הקלידו שם תוכנית";
      box.className = "a13-q" + (q ? "" : " empty");
      resHost.innerHTML = "";
      resRows = [];
      if (q.trim() && loaded) {
        var found = searchSeries(all, q);
        if (!found.length) resHost.appendChild(mk("div", "a13-note", "לא נמצאו תוכניות"));
        else {
          var items = found.map(seriesCard);
          var grid = mk("div", "a13-grid");
          grid.style.gridTemplateColumns = "repeat(7,1fr)";
          items.forEach(function (it) { grid.appendChild(it.el); });
          resHost.appendChild(grid);
          for (var i = 0; i < items.length; i += 7) resRows.push(items.slice(i, i + 7));
        }
      } else if (!loaded) resHost.appendChild(mk("div", "a13-note", "טוען…"));
      lib.rows = kbRows.concat(resRows);
    }

    buildKeys();
    lib.rows = kbRows;
    update();
    var at = lib.restore;
    lib.restore = null;
    lib.info.innerHTML = "";
    lib.info.appendChild(mk("span", "", "בחרו אותיות עם החצים ו-OK. התוצאות מופיעות למטה."));
    focusAt(at && at.r < lib.rows.length ? at.r : 0, at ? at.c : 0);
    getSeries().then(function (list) {
      all = list;
      loaded = true;
      if (lib.view !== "search") return;
      var r = lib.r, c = lib.c;
      update();
      if (lib.rows.length > r) focusAt(r, c);
      if (at && at.r >= kbRows.length && lib.rows.length > at.r) focusAt(at.r, at.c);
    }).catch(function () {
      resHost.innerHTML = "";
      resHost.appendChild(mk("div", "a13-note", "שגיאה בטעינת התוכניות"));
    });
  }

  function showSeasons(series) {
    lib.view = "seasons";
    lib.render = function () { showSeasons(series); };
    clearMain();
    setHead(series.name);
    note("טוען…");
    getShow(series.id).then(function (prog) {
      if (lib.view !== "seasons") return;
      var seasons = (prog.seasonsList || []).slice().sort(function (a, b) { return a.position - b.position; });
      clearMain();
      lib.info.appendChild(mk("span", "", series.desc));
      var fav = mk("div", "a13-row", isFav(series.id) ? "★  הסר מהמועדפים" : "☆  הוסף למועדפים");
      lib.main.appendChild(fav);
      lib.rows.push([{ el: fav, act: function () {
        fav.textContent = toggleFav(series) ? "★  הסר מהמועדפים" : "☆  הוסף למועדפים";
      }, info: function () {} }]);
      seasons.forEach(function (s) {
        var el = mk("div", "a13-row", s.name);
        lib.main.appendChild(el);
        lib.rows.push([{ el: el, act: function () { go(function () { showEpisodes(series, s); }); }, info: function () {} }]);
      });
      if (!seasons.length) note("אין עונות");
      else focusAt(seasons.length === 1 ? 1 : 0, 0);
    }).catch(function () {
      clearMain();
      note("שגיאה בטעינה. Back לחזרה.");
    });
  }

  function showEpisodes(series, season) {
    lib.view = "episodes";
    lib.render = function () { showEpisodes(series, season); };
    clearMain();
    setHead(series.name + " · " + season.name);
    note("טוען פרקים…");
    getSeason(series, season.position).then(function (list) {
      if (lib.view !== "episodes") return;
      clearMain();
      if (!list.length) { note("אין פרקים מלאים"); return; }
      var store = loadStore();
      var shown = list.slice().reverse(); // newest first, like the site
      addGrid(shown.map(function (e) { return episodeCard(e, store); }), 4);
    }).catch(function () {
      clearMain();
      note("שגיאה בטעינה. Back לחזרה.");
    });
  }

  // ----- player
  function showMsg(text) {
    lib.msg.textContent = text || "";
    lib.msg.style.display = text ? "block" : "none";
  }
  function timeText(s) {
    if (!isFinite(s)) return "0:00";
    s = Math.max(0, Math.floor(s));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
  }
  function plOsd() {
    var v = lib.vid;
    var o = lib.pl.querySelector("#a13-osd2");
    o.querySelector(".ttl").textContent = lib.cur ? lib.cur.seriesName + " · " + lib.cur.name : "";
    o.querySelector(".st").textContent = v.paused ? "❚❚" : "▶";
    o.querySelector(".tm").textContent = timeText(v.currentTime) + " / " + timeText(v.duration);
    o.querySelector(".bar i").style.width = v.duration ? (100 * v.currentTime) / v.duration + "%" : "0";
    o.classList.add("show");
    clearTimeout(lib.plTimer);
    lib.plTimer = setTimeout(function () { if (!lib.vid.paused) o.classList.remove("show"); }, 4000);
  }
  function saveProgress(force) {
    var v = lib.vid, ep = lib.cur;
    if (!ep || !v.duration || !isFinite(v.duration)) return;
    var now = Date.now();
    if (!force && now - lib.lastSave < 5000) return;
    lib.lastSave = now;
    var store = loadStore();
    store[ep.entryId] = { t: Math.floor(v.currentTime), d: Math.floor(v.duration), ts: now, ep: ep };
    // keep the history short
    var keys = Object.keys(store);
    if (keys.length > 60) {
      keys.sort(function (a, b) { return store[a].ts - store[b].ts; });
      for (var i = 0; i < keys.length - 60; i++) delete store[keys[i]];
    }
    saveStore(store);
  }

  function startPlayer(ep) {
    // Remember the screen to return to (not again when moving on to the next episode).
    if (lib.view !== "player") lib.stack.push({ render: lib.render, r: lib.r, c: lib.c });
    lib.view = "player";
    lib.cur = ep;
    lib.root.classList.add("play");
    var rec = loadStore()[ep.entryId];
    lib.resumeAt = rec && rec.t > 30 && rec.d && rec.t / rec.d < 0.95 ? Math.max(0, rec.t - 3) : 0;
    showMsg("טוען…");
    getStream(ep.entryId).then(function (url) {
      if (lib.cur !== ep) return;
      playUrl(url);
    }).catch(function () {
      showMsg("הסרטון לא נטען. Back לחזרה.");
    });
  }
  var HLS_JS = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";
  function loadHls() {
    return new Promise(function (resolve, reject) {
      if (window.Hls) { resolve(window.Hls); return; }
      var sc = document.createElement("script");
      sc.src = HLS_JS;
      sc.onload = function () { window.Hls ? resolve(window.Hls) : reject(new Error("no hls")); };
      sc.onerror = function () { reject(new Error("hls load")); };
      document.head.appendChild(sc);
    });
  }
  function killHls() {
    if (lib.hls) { try { lib.hls.destroy(); } catch (e) { /* ignore */ } lib.hls = null; }
  }
  function playNative(url) {
    killHls();
    lib.native = true;
    lib.vid.src = url;
    var p = lib.vid.play();
    if (p && p.catch) p.catch(function () {});
  }
  // The stream is played through the page's media pipeline (hls.js), which the site itself
  // relies on; the TV's built-in HLS player is the fallback.
  function playUrl(url) {
    var ep = lib.cur;
    killHls();
    lib.native = false;
    loadHls().then(function (Hls) {
      if (lib.cur !== ep) return;
      if (!Hls.isSupported()) throw new Error("no mse");
      var h = new Hls({ abrEwmaDefaultEstimate: 20000000, maxBufferLength: 40 });
      lib.hls = h;
      h.on(Hls.Events.ERROR, function (e, d) {
        if (!d.fatal || lib.hls !== h || lib.cur !== ep) return;
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) { h.recoverMediaError(); return; }
        playNative(url);
      });
      h.on(Hls.Events.MANIFEST_PARSED, function () {
        var p = lib.vid.play();
        if (p && p.catch) p.catch(function () {});
      });
      h.loadSource(url);
      h.attachMedia(lib.vid);
    }).catch(function () {
      if (lib.cur === ep) playNative(url);
    });
  }
  function stopPlayer() {
    saveProgress(true);
    lib.vid.pause();
    killHls();
    lib.vid.removeAttribute("src");
    lib.vid.load();
    lib.cur = null;
    lib.root.classList.remove("play");
    lib.pl.querySelector("#a13-osd2").classList.remove("show");
    showMsg("");
    if (!back()) showHome();
  }
  function playNext() {
    var ep = lib.cur;
    saveProgress(true);
    if (!ep) return;
    getSeason({ id: ep.seriesId, name: ep.seriesName }, ep.season).then(function (list) {
      var i = list.map(function (x) { return x.entryId; }).indexOf(ep.entryId);
      var next = list[i + 1];
      if (lib.view !== "player") return;
      if (next) startPlayer(next);
      else stopPlayer();
    }).catch(function () { stopPlayer(); });
  }

  function playerKey(code) {
    var v = lib.vid;
    var handled = true;
    switch (code) {
      case KEY.ENTER: case KEY.PLAY_PAUSE: case KEY.PLAY: case KEY.PAUSE:
        if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
        setTimeout(plOsd, 50);
        break;
      case KEY.LEFT: v.currentTime = Math.max(0, v.currentTime - 10); plOsd(); break;
      case KEY.RIGHT: v.currentTime = Math.min(v.duration - 1, v.currentTime + 10); plOsd(); break;
      case KEY.REWIND: v.currentTime = Math.max(0, v.currentTime - 30); plOsd(); break;
      case KEY.FAST_FORWARD: v.currentTime = Math.min(v.duration - 1, v.currentTime + 30); plOsd(); break;
      case KEY.UP: case KEY.DOWN: plOsd(); break;
      case KEY.BACK: case KEY.STOP: stopPlayer(); break;
      default: handled = false;
    }
    return handled;
  }

  function libKey(event) {
    var code = event.keyCode;
    var handled = true;
    if (lib.view === "player") {
      handled = playerKey(code);
    } else {
      var rows = lib.rows;
      switch (code) {
        // The screen reads right to left: the first card is on the right.
        case KEY.RIGHT: focusAt(lib.r, lib.c - 1); break;
        case KEY.LEFT: focusAt(lib.r, lib.c + 1); break;
        case KEY.DOWN: if (lib.r + 1 < rows.length) focusAt(lib.r + 1, lib.c); break;
        case KEY.UP: if (lib.r > 0) focusAt(lib.r - 1, lib.c); break;
        case KEY.ENTER: { var it = itemAt(lib.r, lib.c); if (it) it.act(); break; }
        case KEY.BACK: if (!back()) handled = false; break; // from the first screen the TV closes the app
        default: handled = false;
      }
    }
    if (handled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function openLibrary() {
    if (!isTop || lib.root || location.hash === "#classic" || !document.body) return;
    try { lib.build = JSON.parse(document.getElementById("__NEXT_DATA__").textContent).buildId; } catch (e) { lib.build = ""; }
    var st = document.createElement("style");
    st.textContent = LIB_CSS;
    document.head.appendChild(st);
    lib.root = mk("div"); lib.root.id = "a13-app";
    lib.head = mk("div"); lib.head.id = "a13-head";
    lib.main = mk("div"); lib.main.id = "a13-main";
    lib.info = mk("div"); lib.info.id = "a13-info";
    lib.pl = mk("div"); lib.pl.id = "a13-pl";
    lib.vid = mk("video"); lib.vid.id = "a13-vid";
    lib.msg = mk("div"); lib.msg.id = "a13-msg";
    lib.pl.appendChild(lib.vid);
    lib.pl.appendChild(lib.msg);
    var osd2 = mk("div"); osd2.id = "a13-osd2";
    osd2.innerHTML = '<div class="ttl"></div><div class="row"><span class="st"></span><span class="tm"></span></div><div class="bar"><i></i></div>';
    lib.pl.appendChild(osd2);
    [lib.head, lib.main, lib.info, lib.pl].forEach(function (e) { lib.root.appendChild(e); });
    document.body.appendChild(lib.root);
    lib.vid.addEventListener("loadedmetadata", function () {
      if (lib.resumeAt) { lib.vid.currentTime = lib.resumeAt; lib.resumeAt = 0; }
    });
    lib.vid.addEventListener("playing", function () { showMsg(""); plOsd(); });
    lib.vid.addEventListener("waiting", function () { showMsg("טוען…"); });
    lib.vid.addEventListener("timeupdate", function () {
      saveProgress(false);
      if (lib.pl.querySelector("#a13-osd2").classList.contains("show")) plOsd();
    });
    lib.vid.addEventListener("ended", playNext);
    lib.vid.addEventListener("error", function () { if (lib.cur && lib.native) showMsg("שגיאה בניגון (קוד " + (lib.vid.error ? lib.vid.error.code : "?") + "). Back לחזרה."); });
    lib.open = true;
    document.documentElement.classList.add("a13-lib");
    showHome();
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
        if (t && t.tagName === "VIDEO" && t.id !== "a13-vid" && t === mainVideo() && !t.muted && !isFull()) setFull(true);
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
    openLibrary();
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
