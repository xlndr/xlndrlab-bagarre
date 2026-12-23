/* xlndr-kit.js · kit commun xlndr lab (voir kit/LISEZMOI.md)
 *
 * Rôle : appliquer une direction artistique (DA) rangée dans un dossier kit/themes/<id>/,
 * mémoriser le choix sur l'appareil, allumer seul un thème de saison, et proposer
 * un sélecteur de thèmes (offerts, de saison, payants). Aucun réseau hors du site, aucune donnée envoyée.
 *
 * Branchement (dans le <head>, avant les styles de l'app) :
 *   <script src="kit/xlndr-kit.js" data-app="party-quest" data-theme="party-quest"></script>
 * Changer de DA pour toute l'app = changer data-theme. Nouvelle DA = nouveau dossier kit/themes/<id>/.
 *
 * Usage :  XK.ouvrirSelecteur()           // fenêtre « Thèmes »
 *          XK.choisir('pastel')           // thème payant non possédé → évènement « xk-achat »
 *          addEventListener('xk-achat', e => paywall('theme:' + e.detail.id))
 *          XK.debloquer('pastel')         // après un achat réel (bascule SIREN, RevenueCat/Stripe)
 * Navigateur : window.XK ; Node (tests) : require('./www/kit/xlndr-kit.js').
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.XK = factory(root);
})(typeof self !== 'undefined' ? self : this, function (g) {
  'use strict';

  var VERSION = '0.1.0';
  /** Variables qu'un thème doit toutes définir. Une app ne lit que celles-ci. */
  var JETONS = ['--xk-fond', '--xk-fond-2', '--xk-encre', '--xk-texte', '--xk-papier', '--xk-accent',
    '--xk-accent-2', '--xk-accent-3', '--xk-accent-4', '--xk-succes', '--xk-alerte'];
  var ACCES = ['base', 'offert', 'payant'];
  /** Accessoires posés sur les mascottes par un thème (dessins dans modules/saison.js). */
  var ACCESSOIRES = ['bonnet'];

  /* ---------- Logique pure (testée sous Node) ---------- */

  var mj = function (d) { return (d.getMonth() + 1) * 100 + d.getDate(); };

  /** Le thème a-t-il une saison, et est-elle ouverte à cette date ? (bornes incluses, heure locale) */
  function saisonOuverte(theme, date) {
    var s = theme && theme.saison;
    if (!s) return false;
    var v = mj(date || new Date()), du = s.du[0] * 100 + s.du[1], au = s.au[0] * 100 + s.au[1];
    return du <= au ? (v >= du && v <= au) : (v >= du || v <= au); // une saison peut passer le 31/12
  }

  /** La personne peut-elle utiliser ce thème maintenant ? */
  function utilisable(theme, possedes, date) {
    if (!theme) return false;
    if (theme.saison && !saisonOuverte(theme, date)) return false;
    if (theme.acces === 'payant') return (possedes || []).indexOf(theme.id) >= 0;
    return true;
  }

  /** Thème de saison offert ouvert à cette date, ou null. */
  function saisonActive(themes, date) {
    for (var i = 0; i < (themes || []).length; i++)
      if (themes[i].saison && themes[i].acces !== 'payant' && saisonOuverte(themes[i], date)) return themes[i];
    return null;
  }

  /** Clé d'une saison pour une année (« noel-2026 ») : une saison qui passe le 31/12 garde l'année de son début. */
  function cleSaison(theme, date) {
    var d = date || new Date(), an = d.getFullYear();
    if (theme.saison.du[0] > theme.saison.au[0] && d.getMonth() + 1 <= theme.saison.au[0]) an--;
    return theme.id + '-' + an;
  }

  /**
   * Thème à afficher.
   * pref : null (auto : saison si ouverte, sinon thème de l'app), 'base' (toujours le thème de l'app),
   *        ou l'id d'un thème choisi. Un choix qui n'est plus utilisable (saison finie…) retombe en auto.
   * prefCle : saison ouverte quand « base » a été choisi (ex. « noel-2026 ») : ce refus ne vaut que pour
   *           cette saison-là, la saison revient l'année suivante.
   */
  function choisirTheme(o) {
    var themes = o.themes || [], par = {};
    themes.forEach(function (t) { par[t.id] = t; });
    var pref = o.pref || null;
    var saison = saisonActive(themes, o.date);
    if (pref === 'base' && !(o.prefCle && saison && cleSaison(saison, o.date) !== o.prefCle)) return o.defaut;
    if (pref && pref !== 'base' && utilisable(par[pref], o.possedes, o.date)) return pref;
    return saison ? saison.id : o.defaut;
  }

  /** Erreurs d'un theme.json + theme.css (liste vide = valide). Sert aux tests et à l'outil d'index. */
  function verifierTheme(json, css, dossier) {
    var e = [];
    if (!json || typeof json !== 'object') return ['theme.json illisible'];
    if (json.id !== dossier) e.push('id « ' + json.id + ' » différent du dossier « ' + dossier + ' »');
    if (!/^[a-z0-9-]+$/.test(json.id || '')) e.push('id : minuscules, chiffres et tirets seulement');
    if (!json.nom) e.push('nom manquant');
    if (ACCES.indexOf(json.acces) < 0) e.push('acces doit valoir base, offert ou payant');
    if (json.acces === 'payant' && !json.prix) e.push('prix manquant pour un thème payant');
    if (json.saison && !(json.saison.du && json.saison.au)) e.push('saison : du et au [mois, jour] attendus');
    if (json.accessoire && ACCESSOIRES.indexOf(json.accessoire) < 0) e.push('accessoire inconnu : ' + json.accessoire);
    if (!Array.isArray(json.apercu) || json.apercu.length !== 4) e.push('apercu : 4 couleurs attendues');
    if (typeof css !== 'string' || css.indexOf('[data-xk-theme="' + json.id + '"]') < 0)
      e.push('theme.css doit cibler :root[data-xk-theme="' + json.id + '"]');
    else JETONS.forEach(function (j) { if (css.indexOf(j + ':') < 0) e.push('theme.css : ' + j + ' manquant'); });
    return e;
  }

  var API = { VERSION: VERSION, JETONS: JETONS, saisonOuverte: saisonOuverte, utilisable: utilisable,
    choisirTheme: choisirTheme, verifierTheme: verifierTheme, saisonActive: saisonActive, cleSaison: cleSaison };
  if (!g || !g.document) return API;

  /* ---------- Navigateur ---------- */
  var doc = g.document, html = doc.documentElement;
  var script = doc.currentScript;
  var conf = {
    app: (script && script.dataset.app) || 'app',
    defaut: (script && script.dataset.theme) || 'base',
    base: script ? script.src.replace(/xlndr-kit\.js(\?.*)?$/, '') : 'kit/'
  };
  var etat = { themes: [], index: null, id: null, essai: null };
  var cle = function (k) { return 'xk-' + k + '-' + conf.app; };
  var lire = function (k, d) { try { var v = g.localStorage.getItem(cle(k)); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var ecrire = function (k, v) { try { g.localStorage.setItem(cle(k), JSON.stringify(v)); } catch (e) {} };

  function feuille(id) {
    if (doc.getElementById('xk-css-' + id)) return;
    var l = doc.createElement('link');
    l.rel = 'stylesheet'; l.id = 'xk-css-' + id;
    l.href = conf.base + 'themes/' + id + '/theme.css';
    if (doc.readyState === 'loading') l.setAttribute('blocking', 'render'); // évite le flash au démarrage
    (doc.head || html).appendChild(l);
  }

  function appliquer(id) {
    feuille(id);
    html.setAttribute('data-xk-theme', id);
    etat.id = id; if (!etat.essai) ecrire('dernier', id);
    var t = etat.themes.filter(function (x) { return x.id === id; })[0];
    if (g.XS && g.XS.ambiance && doc.body) g.XS.ambiance(t && t.decor ? t.decor : null, { couleurNeige: t && t.neige });
    var meta = doc.querySelector('meta[name=theme-color]'); // après le décor : le kit seul gère la barre
    if (t && t.barre && meta) meta.content = t.barre;
    try { g.dispatchEvent(new CustomEvent('xk-theme', { detail: { id: id, theme: t || null } })); } catch (e) {}
    return id;
  }

  function resoudre() {
    if (etat.essai) return appliquer(etat.essai);
    return appliquer(choisirTheme({ defaut: conf.defaut, pref: lire('pref', null), prefCle: lire('pref-saison', null), themes: etat.themes,
      possedes: lire('possedes', []), date: new Date() }));
  }

  function chargerIndex() {
    if (etat.index) return etat.index;
    etat.index = fetch(conf.base + 'themes/themes.json').then(function (r) { return r.json(); })
      .then(function (j) { etat.themes = j.themes || []; return etat.themes; })
      .catch(function () { etat.index = null; return etat.themes; });
    return etat.index;
  }

  /** Choisir un thème. Payant non possédé : rien ne change, évènement « xk-achat » pour la fenêtre d'achat de l'app. */
  function choisir(id) {
    var t = etat.themes.filter(function (x) { return x.id === id; })[0];
    if (id === 'auto') {
      etat.essai = null; ecrire('pref', null); return resoudre(); }
    if (id === conf.defaut) {
      var s = saisonActive(etat.themes, new Date()); // refuser la saison ne vaut que pour cette année
      etat.essai = null; ecrire('pref', 'base'); ecrire('pref-saison', s ? cleSaison(s, new Date()) : null); return resoudre();
    }
    if (!t) return etat.id;
    if (t.acces === 'payant' && lire('possedes', []).indexOf(id) < 0) {
      var c = lire('clics', {}); c[id] = (c[id] || 0) + 1; ecrire('clics', c); // mesure locale (Porte mystère)
      try { g.dispatchEvent(new CustomEvent('xk-achat', { detail: { id: id, nom: t.nom, prix: t.prix } })); } catch (e) {}
      return etat.id;
    }
    etat.essai = null; ecrire('pref', id); return resoudre();
  }

  /** Essai le temps de la session (achat factice en mode mesure) : rien n'est gardé au prochain lancement. */
  function essayer(id) { etat.essai = id; return appliquer(id); }

  /** Accessoire du thème actif pour les mascottes (ex. « bonnet »), ou null. */
  function accessoire() {
    var t = etat.themes.filter(function (x) { return x.id === etat.id; })[0];
    return (t && t.accessoire) || null;
  }
  /** Dessine l'accessoire du thème actif sur un sprite (canvas 2D). Renvoie true si quelque chose a été dessiné. */
  function dessinerAccessoire(ctx, gauche, haut, contour) {
    var a = accessoire();
    if (a === 'bonnet' && g.XS && g.XS.dessinerBonnet) { g.XS.dessinerBonnet(ctx, gauche, haut, contour); return true; }
    return false;
  }

  function debloquer(id) { var p = lire('possedes', []); if (p.indexOf(id) < 0) { p.push(id); ecrire('possedes', p); } return p; }

  /* ---------- Sélecteur de thèmes (fenêtre simple, styles posés par JS : compatible CSP) ---------- */
  function el(tag, styles, texte) {
    var e = doc.createElement(tag);
    if (styles) Object.assign(e.style, styles);
    if (texte != null) e.textContent = texte;
    return e;
  }
  var fin = function (t) { return String(t.saison.au[1]).padStart(2, '0') + '/' + String(t.saison.au[0]).padStart(2, '0'); };

  function ouvrirSelecteur() {
    return chargerIndex().then(function (themes) {
      fermerSelecteur();
      var fond = el('div', { position: 'fixed', inset: '0', zIndex: '80', background: 'rgba(0,0,0,.55)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: '16px' });
      fond.id = 'xk-selecteur'; fond.setAttribute('role', 'dialog'); fond.setAttribute('aria-label', 'Thèmes');
      fond.onclick = function (e) { if (e.target === fond) fermerSelecteur(); };
      var boite = el('div', { background: 'var(--xk-papier)', color: 'var(--xk-encre)', border: '3px solid var(--xk-encre)',
        boxShadow: '0 5px 0 var(--xk-encre)', width: '100%', maxWidth: '420px', maxHeight: '86vh', overflow: 'auto',
        padding: '14px', fontFamily: 'inherit' });
      boite.appendChild(el('div', { fontWeight: '700', fontSize: '18px', marginBottom: '10px' }, '🎨 Thèmes'));
      var possedes = lire('possedes', []), maintenant = new Date(), pref = lire('pref', null);
      var liste = themes.filter(function (t) { return !t.saison || saisonOuverte(t, maintenant); });
      liste.sort(function (a, b) { return (a.id === conf.defaut ? -1 : 0) - (b.id === conf.defaut ? -1 : 0); });
      liste.forEach(function (t) {
        var actuel = t.id === etat.id, verrou = t.acces === 'payant' && possedes.indexOf(t.id) < 0;
        var b = el('button', { display: 'flex', alignItems: 'center', gap: '10px', width: '100%', margin: '0 0 8px',
          padding: '8px', background: actuel ? 'var(--xk-accent)' : 'transparent', color: 'inherit',
          border: '2px solid var(--xk-encre)', font: 'inherit', textAlign: 'left', cursor: 'pointer' });
        var pastilles = el('span', { display: 'inline-flex', flex: 'none' });
        (t.apercu || []).forEach(function (c) { pastilles.appendChild(el('span', { width: '12px', height: '24px', background: c, display: 'inline-block' })); });
        var txt = el('span', { flex: '1' });
        txt.appendChild(el('b', null, t.nom));
        // offre ouverte en pixous (module xlndr-pixous.js) : le prix affiché est celui en pixous
        var px = verrou && g.XlndrPixous && g.XlndrPixous.offre ? g.XlndrPixous.offre('theme:' + t.id) : null;
        var etiquette = t.id === conf.defaut ? 'Thème de l\'app' : px ? '🔒 ' + px.prix + ' pixous' : verrou ? '🔒 ' + t.prix
          : t.saison ? 'Offert · jusqu\'au ' + fin(t) : t.acces === 'payant' ? 'Débloqué' : 'Offert';
        txt.appendChild(el('small', { display: 'block', opacity: '.8' }, etiquette + (actuel ? ' · actuel' : '')));
        b.append(pastilles, txt);
        b.onclick = function () { fermerSelecteur(); choisir(t.id); };
        boite.appendChild(b);
      });
      var auto = el('button', { width: '100%', padding: '8px', marginTop: '4px', background: pref ? 'transparent' : 'var(--xk-accent-3)',
        color: 'inherit', border: '2px dashed var(--xk-encre)', font: 'inherit', cursor: 'pointer' },
        'Auto : thème de saison quand il y en a un');
      auto.onclick = function () { choisir('auto'); fermerSelecteur(); };
      boite.appendChild(auto);
      boite.appendChild(el('small', { display: 'block', marginTop: '10px', opacity: '.75' }, 'Choix gardé sur ce téléphone. Rien ne quitte l\'appareil.'));
      fond.appendChild(boite); doc.body.appendChild(fond);
      return fond;
    });
  }
  function fermerSelecteur() { var f = doc.getElementById('xk-selecteur'); if (f) f.remove(); }

  // Démarrage : le dernier thème tout de suite (pas de flash), puis l'index pour la saison et les choix.
  appliquer(lire('dernier', null) && lire('pref', null) !== 'base' ? lire('dernier', conf.defaut) : conf.defaut);
  var resoudreSiIndex = function () { if (etat.themes.length) resoudre(); }; // sans index, on garde le dernier thème
  chargerIndex().then(function () {
    if (doc.body) resoudreSiIndex(); else doc.addEventListener('DOMContentLoaded', resoudreSiIndex);
  });
  setInterval(function () { chargerIndex().then(resoudreSiIndex); }, 60000); // fin de saison app ouverte (27/12)

  API.conf = conf; API.choisir = choisir; API.debloquer = debloquer; API.essayer = essayer; API.accessoire = accessoire; API.dessinerAccessoire = dessinerAccessoire; API.ouvrirSelecteur = ouvrirSelecteur;
  API.fermerSelecteur = fermerSelecteur; API.actuel = function () { return etat.id; };
  API.themes = function () { return chargerIndex(); };
  return API;
});
