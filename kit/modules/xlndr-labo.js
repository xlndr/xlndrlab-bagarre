/* xlndr lab · module commun « Labo » v1 (identique dans chaque app) · T-191, règle « 3 niveaux » (I-048).
 * Mesure de niveau 1 : des totaux par semaine, sans identifiant, envoyés une fois par semaine terminée au serveur du compte
 * (compte.xlndrlab.online/api/donnees/envoi), lus par l'admin dans atelier-c7 (page Données > Labo). Aucune IP gardée.
 * Garde-fous : une clé absente de kit/collecte.json (niveau 1) n'est jamais envoyée ; rien ne part si
 * "envoi_auto_n1" n'y vaut pas true ; 1 000 au plus par clé et par semaine ; les semaines de plus de 5 semaines sont jetées.
 * Réglages : l'app lit GET /api/reglages/<app> (choisis par l'admin dans atelier-c7) et garde la dernière valeur reçue (hors ligne).
 *
 * Usage :
 *   <script src="kit/modules/xlndr-labo.js" data-app="party-quest" defer></script>
 *   XlndrLabo.compter('parties.a');                 // +1 pour la semaine en cours
 *   XlndrLabo.reglages().then(r => r.cartes_gratuites); // dernière valeur connue ({} si jamais reçue)
 *   XlndrLabo.effacer();                            // « Tout remettre à zéro » : efface les totaux pas encore envoyés
 */
(function () {
  'use strict';
  var API = window.XLNDR_COMPTE_API || 'https://compte.xlndrlab.online'; // surcharge réservée aux tests
  var MOI = document.currentScript, APP = (MOI && MOI.dataset.app) || '';
  var BASE = MOI && MOI.src ? MOI.src.replace(/modules\/xlndr-labo\.js.*$/, '') : 'kit/';
  var CLE = 'xlndr-labo-' + APP, CLE_R = 'xlndr-reglages-' + APP, MAX = 1000, FENETRE = 5;
  var decl = null, envoiEnCours = false;

  function semaineIso(d) {
    var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    var an = t.getUTCFullYear(), n = Math.ceil(((t - Date.UTC(an, 0, 1)) / 86400000 + 1) / 7);
    return an + '-W' + (n < 10 ? '0' : '') + n;
  }
  function lire(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function ecrire(k, o) { try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} }

  function compter(cle, n) {
    if (!APP || !/^[a-z0-9_.-]{1,80}$/.test(String(cle))) return;
    var o = lire(CLE), s = semaineIso(new Date());
    var w = o[s] || (o[s] = {});
    w[cle] = Math.min(MAX, (w[cle] || 0) + Math.max(1, Math.floor(n || 1)));
    ecrire(CLE, o);
  }

  // Clés de niveau 1 déclarées : « cle » ou « cle.valeur ».
  function permis(d) {
    var t = {};
    (d.donnees || []).forEach(function (x) {
      if (x.niveau !== 1) return;
      if (x.valeurs && x.valeurs.length) x.valeurs.forEach(function (v) { t[x.cle + '.' + v] = 1; });
      else t[x.cle] = 1;
    });
    return t;
  }
  function declaration() {
    if (decl) return Promise.resolve(decl);
    return fetch(BASE + 'collecte.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.app === APP && d.format === 'xlndr-collecte/v1') decl = d; return decl; }, function () { return null; });
  }

  // Envoie les semaines terminées, une par une ; garde ce qui n'est pas parti à cause du réseau.
  function envoyer() {
    if (envoiEnCours || !APP || (navigator.onLine === false)) return Promise.resolve(false);
    envoiEnCours = true;
    return declaration().then(function (d) {
      var o = lire(CLE), courante = semaineIso(new Date()), limite = semaineIso(new Date(Date.now() - FENETRE * 7 * 86400000));
      var semaines = Object.keys(o).filter(function (s) { return s < courante; }).sort();
      semaines.forEach(function (s) { if (s < limite) delete o[s]; });
      ecrire(CLE, o);
      if (!d || d.envoi_auto_n1 !== true) return false;
      var ok = permis(d);
      var suivante = function (i) {
        var s = semaines[i]; if (s === undefined) return true;
        if (s < limite) return suivante(i + 1);
        var c = {}, w = o[s] || {};
        Object.keys(w).forEach(function (k) { if (ok[k] === 1 && w[k] >= 1) c[k] = Math.min(MAX, Math.floor(w[k])); });
        var jeter = function () { var x = lire(CLE); delete x[s]; ecrire(CLE, x); return suivante(i + 1); };
        if (!Object.keys(c).length) return jeter();
        return fetch(API + '/api/donnees/envoi', {
          method: 'POST', credentials: 'omit', keepalive: true, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ format: 'xlndr-mesure/v1', app: APP, semaine: s, compteurs: c })
        }).then(function (r) {
          // 200 : reçu. 400/403/404/422 : refusé pour de bon (rien ne repartira). 429, 5xx : on réessaiera plus tard.
          if (r.ok || [400, 403, 404, 422].indexOf(r.status) >= 0) return jeter();
          return false;
        }, function () { return false; });
      };
      return suivante(0);
    }).then(function (x) { envoiEnCours = false; return x; }, function () { envoiEnCours = false; return false; });
  }

  // Réglages choisis par l'admin : dernière valeur connue tout de suite, mise à jour en arrière-plan.
  var reglagesFrais = null;
  function reglages() {
    if (reglagesFrais) return reglagesFrais;
    var connus = lire(CLE_R);
    if (!APP || navigator.onLine === false) return Promise.resolve(connus);
    var ctrl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 6000);
    reglagesFrais = fetch(API + '/api/reglages/' + APP, { credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        clearTimeout(t);
        if (j && j.reglages && typeof j.reglages === 'object') { ecrire(CLE_R, j.reglages); return j.reglages; }
        return connus;
      }, function () { clearTimeout(t); reglagesFrais = null; return connus; });
    return reglagesFrais;
  }
  function connus() { return lire(CLE_R); }
  function effacer() { try { localStorage.removeItem(CLE); } catch (e) {} }

  window.XlndrLabo = { compter: compter, envoyer: envoyer, reglages: reglages, connus: connus, effacer: effacer, semaineIso: semaineIso };
  // Envoi quelques secondes après l'ouverture (rien à faire la plupart du temps : une fois par semaine terminée).
  setTimeout(envoyer, 5000);
})();
