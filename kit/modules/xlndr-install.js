/* xlndr lab · invitation « Ajouter à l'écran d'accueil » (iPhone) : après la 2e ouverture, une seule fois par semaine, jamais si déjà installée. */
(function(){'use strict';var A=(document.currentScript&&document.currentScript.dataset.app)||'',K='xlndr-install-'+A;
var inst=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;if(inst){try{window.XlndrLabo&&XlndrLabo.compter('installations')}catch(e){}return}
var o={};try{o=JSON.parse(localStorage.getItem(K))||{}}catch(e){}o.n=(o.n||0)+1;
var ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
if(o.n>=2&&(!o.t||Date.now()-o.t>7*864e5)&&ios){setTimeout(function(){var d=document.createElement('div');d.style.cssText='position:fixed;top:0;left:0;right:0;z-index:9998;background:#fff;color:#222;padding:12px;font:15px/1.4 system-ui;box-shadow:0 2px 8px #0005';
d.innerHTML='<b>Garde tes données au chaud.</b> Touche <b>Partager</b> puis <b>Ajouter à l\'écran d\'accueil</b> : Safari n\'effacera plus tes données.<br><button style="margin-top:8px;padding:8px 14px;font:inherit">OK</button>';
d.querySelector('button').onclick=function(){o.t=Date.now();try{localStorage.setItem(K,JSON.stringify(o))}catch(e){}d.remove()};document.body.appendChild(d)},3000)}
try{localStorage.setItem(K,JSON.stringify(o))}catch(e){}})();
