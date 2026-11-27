/* bytama.my.id — first-party JS (progressive enhancement; every page is complete without it). */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* roving tabindex: arrows move focus; onMove(el) runs after a move (used for "selection follows focus") */
  function rove(items, onMove, horizontalOnly) {
    items.forEach(function (el, i) {
      el.addEventListener('keydown', function (e) {
        var k = e.key, n = items.length, j = -1;
        if (k === 'ArrowRight' || (!horizontalOnly && k === 'ArrowDown')) j = (i + 1) % n;
        else if (k === 'ArrowLeft' || (!horizontalOnly && k === 'ArrowUp')) j = (i - 1 + n) % n;
        else if (k === 'Home') j = 0;
        else if (k === 'End') j = n - 1;
        if (j < 0) return;
        e.preventDefault();
        items.forEach(function (x) { x.tabIndex = -1; });
        items[j].tabIndex = 0;
        items[j].focus();
        if (onMove) onMove(items[j]);
      });
    });
  }

  /* theme: dark/light + <meta name="theme-color"> */
  var tb = $('#theme'), meta = $('meta[name="theme-color"]');
  function setTheme(t, save) {
    root.setAttribute('data-theme', t);
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0B0F14' : '#F5F7FA');
    if (tb) {
      tb.setAttribute('aria-pressed', String(t === 'dark'));
      tb.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      tb.firstChild.textContent = t === 'dark' ? '☀' : '☾';
    }
    if (save) try { localStorage.setItem('theme', t); } catch (e) {}
  }
  if (tb) {
    tb.hidden = false;
    setTheme(root.getAttribute('data-theme') || 'light');
    tb.addEventListener('click', function () { setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', 1); });
  }

  /* project filter: counts from the DOM, selection follows focus */
  var tabs = $$('.ftab'), cards = $$('#plist > li'), empty = $('#pempty'), fstat = $('#pstatus');
  if (tabs.length) {
    $('#pfilter').hidden = false;
    var count = function (c) { return cards.filter(function (x) { return c === 'all' || x.getAttribute('data-cat') === c; }).length; };
    var pick = function (t) {
      var c = t.getAttribute('data-cat'), shown = 0;
      tabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
      cards.forEach(function (x) { var v = c === 'all' || x.getAttribute('data-cat') === c; x.hidden = !v; if (v) shown++; });
      empty.hidden = shown > 0;
      fstat.textContent = 'Showing ' + shown + ' of ' + cards.length + ' projects' + (c === 'all' ? '' : ' · ' + t.getAttribute('data-label'));
    };
    tabs.forEach(function (t) {
      $('.n', t).textContent = count(t.getAttribute('data-cat'));
      t.addEventListener('click', function () { pick(t); });
    });
    rove(tabs, pick, true);
    $('#pall').addEventListener('click', function () { pick(tabs[0]); tabs[0].focus(); });
    pick(tabs[0]);
  }

  /* Interaction 1: API response playground (responses live in <template>, no network) */
  var pg = $('#pg');
  if (pg) {
    var ptabs = $$('.pg-tab', pg), out = $('#pg-out'), cmd = $('#pg-cmd'), run = $('#pg-run'), pst = $('#pg-status'), cur = ptabs[0], timer;
    $('.pg-tabs', pg).hidden = false;
    run.hidden = false;
    var send = function (t) {
      var tpl = d.getElementById(t.getAttribute('data-tpl'));
      cur = t;
      ptabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
      cmd.textContent = tpl.getAttribute('data-cmd');
      out.setAttribute('aria-busy', 'true');
      out.innerHTML = '<span class="pg-wait">… sending request</span>';
      clearTimeout(timer);
      timer = setTimeout(function () {
        out.innerHTML = '';
        out.appendChild(tpl.content.cloneNode(true));
        out.removeAttribute('aria-busy');
        pst.textContent = tpl.getAttribute('data-status');
      }, calm ? 0 : 240);
    };
    ptabs.forEach(function (t) { t.addEventListener('click', function () { send(t); }); });
    rove(ptabs, null, true);
    run.addEventListener('click', function () { send(cur); });
  }

  /* Interaction 2: clickable architecture diagram (details are plain HTML; JS only chooses which one shows) */
  var arch = $('#arch');
  if (arch) {
    var nodes = $$('.node', arch), arts = $$('.nd', arch), edges = $$('.edge', arch);
    var choose = function (n) {
      var id = n.getAttribute('data-node');
      nodes.forEach(function (x) { var on = x === n; x.setAttribute('aria-pressed', String(on)); x.tabIndex = on ? 0 : -1; x.classList.toggle('on', on); });
      arts.forEach(function (a) { a.classList.toggle('on', a.id === 'nd-' + id); });
      edges.forEach(function (e) { e.classList.toggle('hot', (' ' + e.getAttribute('data-link') + ' ').indexOf(' ' + id + ' ') > -1); });
    };
    nodes.forEach(function (n) {
      n.setAttribute('role', 'button');
      n.addEventListener('click', function () { choose(n); });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(n); } });
    });
    rove(nodes, null, false);
    choose($('.node[data-node="' + arch.getAttribute('data-default') + '"]', arch) || nodes[0]);
  }

  /* copy email: Clipboard API, then textarea fallback; result announced politely */
  var cb = $('#copy'), live = $('#copy-live');
  if (cb) {
    cb.hidden = false;
    cb.addEventListener('click', function () {
      var v = cb.getAttribute('data-copy');
      var ok = function () {
        live.textContent = 'Copied ' + v + ' to the clipboard.';
        cb.classList.add('done'); cb.textContent = 'copied';
        setTimeout(function () { cb.classList.remove('done'); cb.textContent = 'copy'; }, 2000);
      };
      var fallback = function () {
        var t = d.createElement('textarea'), done = false;
        t.value = v; t.setAttribute('readonly', ''); t.style.position = 'absolute'; t.style.left = '-9999px';
        d.body.appendChild(t); t.select();
        try { done = d.execCommand('copy'); } catch (e) {}
        t.remove();
        if (done) ok(); else live.textContent = 'Copy failed. Select the address and copy it manually.';
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(ok, fallback); else fallback();
    });
  }

  /* resume: Print / Save PDF (no inline handlers, CSP-safe) */
  $$('[data-print]').forEach(function (b) {
    b.hidden = false;
    b.addEventListener('click', function () { window.print(); });
  });

  /* scroll spy on the endpoint nav (thin band so tall sections do not stall) */
  var links = $$('.ep[href^="#"]');
  if ('IntersectionObserver' in window && links.length) {
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (en) {
        var a = map[en.target.id];
        if (!en.isIntersecting || !a) return;
        links.forEach(function (x) { x.removeAttribute('aria-current'); });
        a.setAttribute('aria-current', 'location');
        var strip = a.closest('.ep-list');
        if (strip && strip.scrollWidth > strip.clientWidth) {
          var x = a.getBoundingClientRect().left - strip.getBoundingClientRect().left;
          if (x < 0 || x + a.offsetWidth > strip.clientWidth) strip.scrollLeft += x - 20;
        }
      });
    }, { rootMargin: '-22% 0px -70% 0px' });
    $$('main section[id]').forEach(function (s) { io.observe(s); });
  }
})();
