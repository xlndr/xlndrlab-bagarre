/* xlndr lab · module « Consentement » v0 (PROJET, non déployé). Identique dans chaque app.
 * Choix gardé dans localStorage (xlndr-consent-<app>) : { v, niveau3, compte, date }. Redemandé après 6 mois ou si v change.
 * Refuser = même taille, même couleur qu'Accepter. Niveau 1 (totaux anonymes) ne dépend pas de la popup.
 * Usage : <script src="kit/modules/xlndr-consent.js" data-app="echeancier" data-v="1" defer></script>
 *   XlndrConsent.ok('niveau3') -> true/false ; XlndrConsent.ouvrir() -> bouton « Mes choix » */
(function () {
  'use strict';
  var S = document.currentScript, APP = (S && S.dataset.app) || '', V = Number((S && S.dataset.v) || 1);
  var K = 'xlndr-consent-' + APP, SIX_MOIS = 182 * 864e5;
  function lire() { try { return JSON.parse(localStorage.getItem(K)); } catch (e) { return null; } }
  function ecrire(o) { o.v = V; o.date = Date.now(); try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) {}
    try { navigator.storage && navigator.storage.persist && o.niveau3 && navigator.storage.persist(); } catch (e) {} fermer(); document.dispatchEvent(new CustomEvent('xlndr-consent', { detail: o })); }
  function valide(c) { return c && c.v === V && Date.now() - c.date < SIX_MOIS; }
  function fermer() { var d = document.getElementById('xc-dlg'); if (d) d.remove(); }
  function ok(f) { var c = lire(); return !!(valide(c) && c[f]); }
  function ouvrir() {
    fermer();
    var d = document.createElement('div'); d.id = 'xc-dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:99999;background:#fff;color:#222;padding:16px;font:16px/1.4 system-ui;box-shadow:0 -4px 16px #0005';
    var b = 'flex:1;padding:12px;font:inherit;border:2px solid #222;background:#eee;color:#222;border-radius:6px';
    d.innerHTML = '<p><b>Tes données, ton choix.</b> On mesure des totaux anonymes (sans pop-up). Avec ton accord, on garde aussi ton usage détaillé (appareil, écrans vus, durée) pour améliorer l\'app. Tu peux changer d\'avis dans « Mes choix ».</p>' +
      '<label><input type="checkbox" id="xc-c"> Relier à mon compte xlndr lab si je suis connecté·e</label>' +
      '<div style="display:flex;gap:8px;margin-top:12px"><button id="xc-r" style="' + b + '">Refuser</button><button id="xc-a" style="' + b + '">Accepter</button></div>';
    document.body.appendChild(d);
    d.querySelector('#xc-r').onclick = function () { ecrire({ niveau3: false, compte: false }); };
    d.querySelector('#xc-a').onclick = function () { ecrire({ niveau3: true, compte: d.querySelector('#xc-c').checked }); };
  }
  window.XlndrConsent = { ok: ok, ouvrir: ouvrir, effacer: function () { try { localStorage.removeItem(K); } catch (e) {} } };
  function init() { if (!valide(lire())) ouvrir(); }
  if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
})();
