/*
 * Visitor stats with GoatCounter (free, no cookies, no banner needed).
 *
 * To turn it on:
 *   1. Make a free account at https://www.goatcounter.com/signup
 *   2. Put your code below. Your code is the first part of your dashboard
 *      address: for farhan.goatcounter.com the code is 'farhan'.
 *
 * It only counts visits on the live site (github.io), so opening the site
 * locally with Live Server is not counted. Buttons with a
 * data-goatcounter-click attribute are counted as clicks too.
 */
(function () {
   var GOATCOUNTER_CODE = '';

   if (!GOATCOUNTER_CODE || !/\.github\.io$/.test(location.hostname)) return;

   window.goatcounter = { endpoint: 'https://' + GOATCOUNTER_CODE + '.goatcounter.com/count' };
   var script = document.createElement('script');
   script.async = true;
   script.src = 'https://gc.zgo.at/count.js';
   document.head.appendChild(script);
})();
