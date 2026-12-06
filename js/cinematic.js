/*
 * Cinematic layer for the portfolio.
 *
 * - A background "film" drawn on canvas that moves forward when you scroll
 *   down and backward when you scroll up. Each section marked with
 *   data-cine-scene="warm | cool | violet" gets its own colours.
 * - Soft focus reveals for elements inside [data-cine-reveal].
 * - Hero exit: [data-cine-hero] darkens and its [data-cine-hero-layer]
 *   children drift away as it scrolls out.
 * - Letterbox opening: <div class="cine-bar top|bottom"> right after <body>.
 *
 * Phones get a lighter version; "reduce motion" keeps only the colour changes.
 */
(function () {
   'use strict';

   var body = document.body;
   var scenes = Array.prototype.slice.call(document.querySelectorAll('[data-cine-scene]'));
   if (!scenes.length || !window.requestAnimationFrame) return;

   var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   var lightMode = window.matchMedia('(max-width: 768px), (pointer: coarse)').matches;

   // Colours per scene: base wash, five light blobs and two ribbon colours
   var PALETTES = {
      warm:   { base: '#fff6fa', blobs: ['#ff8a65', '#ff5c93', '#b58cff', '#ffc38a', '#ff9fcb'], ribbons: ['#e0569b', '#ff7a45'] },
      cool:   { base: '#f2f5ff', blobs: ['#7d9dff', '#b38af0', '#ffb08a', '#78d4c6', '#9cb6ff'], ribbons: ['#5b74d6', '#a05bd6'] },
      violet: { base: '#f7f5ff', blobs: ['#9888ff', '#ff7aae', '#66d0c0', '#ffbf6b', '#c6a6ff'], ribbons: ['#7064dc', '#22a69a'] }
   };

   function hexToRgb(hex) {
      return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
   }
   Object.keys(PALETTES).forEach(function (name) {
      var p = PALETTES[name];
      p.base = hexToRgb(p.base);
      p.blobs = p.blobs.map(hexToRgb);
      p.ribbons = p.ribbons.map(hexToRgb);
   });

   function mix(a, b, t) {
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
   }
   function rgba(c, alpha) {
      return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + alpha + ')';
   }
   function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
   function smooth(t) { return t * t * (3 - 2 * t); }

   // Blob paths, in screen fractions. Movement comes from the scroll position.
   var BLOBS = [
      { x: .16, y: .24, ax: .13, ay: .18, sx: 1.1, sy: .8,  p: 0,   q: 1,   r: .44, a: .55 },
      { x: .84, y: .2,  ax: .11, ay: .16, sx: .7,  sy: 1.2, p: 2,   q: .5,  r: .4,  a: .46 },
      { x: .72, y: .8,  ax: .16, ay: .11, sx: .9,  sy: .6,  p: 4,   q: 2.5, r: .48, a: .42 },
      { x: .24, y: .84, ax: .13, ay: .12, sx: 1.3, sy: 1,   p: 1.5, q: 3,   r: .36, a: .4 },
      { x: .5,  y: .5,  ax: .26, ay: .2,  sx: .5,  sy: .7,  p: 3,   q: 4,   r: .3,  a: .3 }
   ];
   var RIBBONS = lightMode
      ? [{ y: .34, amp: .1, freq: 1.1, speed: 1, spread: 5, lines: 9, alpha: .26, color: 0 }]
      : [
         { y: .3,  amp: .12, freq: 1.2, speed: 1,   spread: 5, lines: 16, alpha: .3, color: 0 },
         { y: .72, amp: .09, freq: .9,  speed: -.8, spread: 4, lines: 12, alpha: .22, color: 1 }
      ];

   // Bokeh: soft out-of-focus lights at different depths, so they slide at different speeds
   var BOKEH = [];
   (function () {
      var seed = 7;
      function rand() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
      for (var i = 0, n = lightMode ? 8 : 18; i < n; i++) {
         BOKEH.push({ x: rand(), y: rand(), r: .006 + rand() * .016, depth: .12 + rand() * .7, a: .16 + rand() * .3, c: i % 5, sway: rand() * 6 });
      }
   })();

   // Canvas layers
   var layer = document.createElement('div');
   layer.className = 'cine-bg';
   layer.setAttribute('aria-hidden', 'true');
   var blobCanvas = document.createElement('canvas');
   var lineCanvas = document.createElement('canvas');
   layer.appendChild(blobCanvas);
   layer.appendChild(lineCanvas);
   body.insertBefore(layer, body.firstChild);
   var blobCtx = blobCanvas.getContext('2d');
   var lineCtx = lineCanvas.getContext('2d');
   if (!blobCtx || !lineCtx) return;
   body.classList.add('cine-on');

   var width = 0, height = 0, dpr = 1;
   var chapters = [];
   var filmTop = 0, filmBottom = 0;

   function measure() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = lightMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      // Blobs are soft, so a small canvas scaled up by the browser is enough
      var shrink = lightMode ? 10 : 8;
      blobCanvas.width = Math.ceil(width / shrink);
      // Cap the size: very tall windows (full-page screenshots) just stretch the picture
      var drawHeight = Math.min(height, 1600);
      blobCanvas.height = Math.ceil(drawHeight / shrink);
      lineCanvas.width = Math.round(Math.min(width, 2560) * dpr);
      lineCanvas.height = Math.round(drawHeight * dpr);

      var y = window.scrollY;
      chapters = scenes.map(function (el) {
         var box = el.getBoundingClientRect();
         return {
            top: box.top + y,
            bottom: box.bottom + y,
            mid: box.top + y + box.height / 2,
            palette: PALETTES[el.getAttribute('data-cine-scene')] || PALETTES.warm
         };
      });
      filmTop = Math.min.apply(null, chapters.map(function (c) { return c.top; }));
      filmBottom = Math.max.apply(null, chapters.map(function (c) { return c.bottom; }));
   }

   // Colours for the current scroll position: hold inside a section, blend near the edges
   function paletteAt(scroll) {
      var m = scroll + height / 2;
      if (m <= chapters[0].mid) return chapters[0].palette;
      for (var i = 0; i < chapters.length - 1; i++) {
         var a = chapters[i], b = chapters[i + 1];
         if (m < b.mid) {
            var t = smooth(clamp(((m - a.mid) / (b.mid - a.mid) - .25) / .5, 0, 1));
            return {
               base: mix(a.palette.base, b.palette.base, t),
               blobs: a.palette.blobs.map(function (c, k) { return mix(c, b.palette.blobs[k], t); }),
               ribbons: a.palette.ribbons.map(function (c, k) { return mix(c, b.palette.ribbons[k], t); })
            };
         }
      }
      return chapters[chapters.length - 1].palette;
   }

   function drawFilm(scroll) {
      var palette = paletteAt(scroll);
      var t = reduceMotion ? 0 : scroll / height * .9;   // film time: about one beat per screen
      var w = blobCanvas.width, h = blobCanvas.height, size = Math.max(w, h);

      blobCtx.fillStyle = rgba(palette.base, 1);
      blobCtx.fillRect(0, 0, w, h);
      BLOBS.forEach(function (b, i) {
         var x = (b.x + Math.sin(t * b.sx + b.p) * b.ax) * w;
         var y = (b.y + Math.cos(t * b.sy + b.q) * b.ay) * h;
         var r = b.r * size * (1 + .16 * Math.sin(t * .7 + b.p));
         var g = blobCtx.createRadialGradient(x, y, 0, x, y, r);
         g.addColorStop(0, rgba(palette.blobs[i], b.a));
         g.addColorStop(1, rgba(palette.blobs[i], 0));
         blobCtx.fillStyle = g;
         blobCtx.fillRect(0, 0, w, h);
      });

      // Silk ribbons: bundles of thin waves that flow with the scroll
      var W = lineCanvas.width, H = lineCanvas.height;
      lineCtx.clearRect(0, 0, W, H);
      lineCtx.lineWidth = dpr;
      var step = Math.max(14, W / 70);
      RIBBONS.forEach(function (rb) {
         var color = palette.ribbons[rb.color];
         var middle = (rb.lines - 1) / 2;
         for (var j = 0; j < rb.lines; j++) {
            var fade = 1 - Math.abs(j - middle) / (middle + 1);
            lineCtx.strokeStyle = rgba(color, (rb.alpha * fade).toFixed(3));
            lineCtx.beginPath();
            for (var x = -step; x <= W + step; x += step) {
               var u = x / W;
               var wave = Math.sin(u * rb.freq * Math.PI * 2 + t * rb.speed + j * .07)
                  * (.65 + .35 * Math.sin(t * .5 + j * .12 + u * 2));
               var yy = H * (rb.y + .05 * Math.sin(t * .4 + rb.freq)) + wave * H * rb.amp + (j - middle) * rb.spread * dpr;
               if (x === -step) lineCtx.moveTo(x, yy); else lineCtx.lineTo(x, yy);
            }
            lineCtx.stroke();
         }
      });

      var travel = reduceMotion ? 0 : scroll * dpr;
      var span = H * 1.3;
      BOKEH.forEach(function (bk) {
         var r = bk.r * Math.max(W, H);
         var y = ((bk.y * span - travel * bk.depth) % span + span) % span - (span - H) / 2;
         var x = (bk.x + Math.sin(t * .6 + bk.sway) * .02) * W;
         var color = palette.blobs[bk.c];
         var g = lineCtx.createRadialGradient(x, y, 0, x, y, r);
         g.addColorStop(0, rgba(color, bk.a));
         g.addColorStop(.55, rgba(color, (bk.a * .45).toFixed(3)));
         g.addColorStop(1, rgba(color, 0));
         lineCtx.fillStyle = g;
         lineCtx.beginPath();
         lineCtx.arc(x, y, r, 0, Math.PI * 2);
         lineCtx.fill();
      });
   }

   // Hero exit
   var hero = document.querySelector('[data-cine-hero]');
   var heroLayers = hero ? Array.prototype.slice.call(hero.querySelectorAll('[data-cine-hero-layer]')) : [];
   var shade = null;
   if (hero && !reduceMotion) {
      shade = document.createElement('div');
      shade.className = 'cine-hero-shade';
      var heroCanvas = hero.querySelector('canvas');
      if (heroCanvas && heroCanvas.nextSibling) hero.insertBefore(shade, heroCanvas.nextSibling);
      else hero.appendChild(shade);
      heroLayers.forEach(function (el) { el.style.willChange = 'translate, scale, opacity'; });
   }
   var lastHeroProgress = -1;

   function drawHero(scroll) {
      if (!shade) return;
      var p = clamp(scroll / Math.max(hero.offsetHeight, 1), 0, 1);
      if (Math.abs(p - lastHeroProgress) < .001) return;
      lastHeroProgress = p;
      shade.style.opacity = (p * .9).toFixed(3);
      heroLayers.forEach(function (el, i) {
         el.style.translate = '0 ' + (p * (120 + i * 60)).toFixed(1) + 'px';
         el.style.scale = (1 - p * .06).toFixed(4);
         el.style.opacity = clamp(1 - p * 1.15, 0, 1).toFixed(3);
      });
   }

   // Smooth, gliding wheel scroll on computers. Phones keep their own native scrolling.
   var lenis = null;
   if (!reduceMotion && !lightMode && typeof window.Lenis === 'function') {
      lenis = new window.Lenis({ lerp: .085, wheelMultiplier: .95, smoothWheel: true, allowNestedScroll: true, autoRaf: true });
   }

   var target = window.scrollY, current = target, frame = 0, drawnOnce = false;

   function paint(scroll) {
      var filmVisible = scroll + height > filmTop && scroll < filmBottom;
      if (filmVisible || !drawnOnce) { drawFilm(scroll); drawnOnce = true; }
      drawHero(scroll);
   }
   // Lenis already eases the scroll, so draw in the same frame. Without it, ease a little here.
   function render() {
      frame = 0;
      current = lenis ? target : current + (target - current) * (reduceMotion ? 1 : .14);
      if (Math.abs(target - current) < .4) current = target;
      paint(current);
      if (current !== target) frame = requestAnimationFrame(render);
   }
   function kick() {
      target = window.scrollY;
      if (!frame) frame = requestAnimationFrame(render);
   }

   measure();
   render();
   if (lenis) {
      lenis.on('scroll', function () { target = current = lenis.scroll; paint(current); });
   } else {
      window.addEventListener('scroll', kick, { passive: true });
   }
   window.addEventListener('resize', function () { measure(); drawnOnce = false; lastHeroProgress = -1; kick(); });
   window.addEventListener('load', function () { measure(); drawnOnce = false; kick(); });
   if ('ResizeObserver' in window) {
      var lastHeight = 0;
      new ResizeObserver(function () {
         var h = document.documentElement.scrollHeight;
         if (Math.abs(h - lastHeight) > 40) { lastHeight = h; measure(); drawnOnce = false; kick(); }
      }).observe(body);
   }

   if (lenis) {
      // Pause smooth scrolling while the menu or the video popup locks the page
      var syncLock = function () {
         var locked = document.documentElement.style.overflow === 'hidden' || body.style.overflow === 'hidden';
         if (locked) lenis.stop(); else lenis.start();
      };
      new MutationObserver(syncLock).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      new MutationObserver(syncLock).observe(body, { attributes: true, attributeFilter: ['style'] });

      // In-page links glide to their section
      document.addEventListener('click', function (event) {
         if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
         var link = event.target.closest && event.target.closest('a[href^="#"]');
         if (!link) return;
         var hash = link.getAttribute('href');
         if (hash.length < 2) return;
         var section = document.getElementById(decodeURIComponent(hash.slice(1)));
         if (!section) return;
         event.preventDefault();
         // main.js would scroll .smoothscroll links on its own
         if (link.classList.contains('smoothscroll')) event.stopImmediatePropagation();
         // Let the menu close (and unlock the page) before gliding
         setTimeout(function () {
            lenis.scrollTo(section, {
               duration: 1.4,
               easing: function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
               onComplete: function () { history.replaceState(null, '', hash); }
            });
         }, 0);
      }, true);
   }

   // Titles: words rise one after another out of a mask
   function splitWords(el) {
      if (!el || el.getAttribute('data-cine-split')) return;
      el.setAttribute('data-cine-split', '1');
      var index = 0;
      Array.prototype.slice.call(el.childNodes).forEach(function (node) {
         if (node.nodeType === 3) {
            var frag = document.createDocumentFragment();
            node.textContent.split(/(\s+)/).forEach(function (part) {
               if (!part) return;
               if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
               var outer = document.createElement('span');
               var inner = document.createElement('span');
               outer.className = 'cine-w';
               inner.className = 'cine-wi';
               inner.textContent = part;
               inner.style.setProperty('--w', index++);
               outer.appendChild(inner);
               frag.appendChild(outer);
            });
            el.replaceChild(frag, node);
         } else if (node.nodeType === 1 && node.tagName !== 'BR' && getComputedStyle(node).display.indexOf('inline') === 0) {
            var wrap = document.createElement('span');
            wrap.className = 'cine-w';
            el.replaceChild(wrap, node);
            wrap.appendChild(node);
            node.classList.add('cine-wi');
            node.style.setProperty('--w', index++);
         }
      });
   }
   if (!reduceMotion) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-cine-words], .section-intro h1, .hero-title-v8'), splitWords);
   }

   // Soft focus reveals for pages that mark their own blocks
   var groups = document.querySelectorAll('[data-cine-reveal]');
   if (groups.length && !reduceMotion && 'IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
         entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
         });
      }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
      Array.prototype.forEach.call(groups, function (group) {
         Array.prototype.forEach.call(group.children, function (child, i) {
            child.classList.add('cine-reveal');
            child.style.setProperty('--cine-delay', Math.min(i, 5) * 110 + 'ms');
            observer.observe(child);
         });
      });
   }

   // Letterbox opening: the bars are in the HTML so they are there from the first paint
   Array.prototype.forEach.call(document.querySelectorAll('.cine-bar'), function (bar) {
      bar.addEventListener('animationend', function () { bar.remove(); });
   });
})();
