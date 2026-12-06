/*
 * Small helpers for the portfolio page. Replaces the template's jQuery,
 * plugins.js and main.js; most of that code was for sections this page
 * doesn't have.
 */
(function () {
   'use strict';

   var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

   // Hero name: scale with its column, from 42px to 84px (what FitText did)
   var name = document.querySelector('#intro h1');
   function fitName() {
      if (!name) return;
      var style = getComputedStyle(name);
      var width = name.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      name.style.fontSize = Math.max(Math.min(width / 10, 84), 42) + 'px';
   }
   fitName();
   window.addEventListener('resize', fitName);
   window.addEventListener('orientationchange', fitName);

   // "View My Projects" and "Back to Top" scroll smoothly to their target.
   // On computers cinematic.js handles these links with its own glide.
   Array.prototype.forEach.call(document.querySelectorAll('a.smoothscroll[href^="#"]'), function (link) {
      link.addEventListener('click', function (event) {
         var target = document.getElementById(link.hash.slice(1));
         if (!target) return;
         event.preventDefault();
         target.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
         history.pushState(null, '', link.hash);
      });
   });
})();
