/* xlndr lab · module commun « Compte xlndr lab » v0.4.0 (identique dans chaque app).
 * v0.4.0 : une seule connexion pour tout xlndr lab. Un témoin commun à *.xlndrlab.online (cookie xl_etat : « connecté·e ou non »
 *          et date de la dernière déconnexion, jamais le jeton) : une app ouverte se connecte seule par le Passe, ou se déconnecte.
 * v0.3.1 : « Me déconnecter » ferme aussi la session du Passe (sinon « Se connecter » reconnectait sans rien demander),
 *          et un rafraîchissement en cours ne peut plus reconnecter après la déconnexion.
 * v0.3.0 : connexion centralisée. « Se connecter » passe toujours par le Passe (code tapé une fois pour toutes les apps),
 *          et une app ouverte avec ?passe=1 (lien de la page liens) se connecte seule si le Passe l'est déjà.
 * v0.2.0 : « Passe xlndr ». Connexion faite une fois sur compte.xlndrlab.online/passe/, puis un appui par app, sans nouveau code.
 * Compte facultatif : l'app marche sans. Connexion par un code reçu par email, sans mot de passe.
 * Serveur : https://compte.xlndrlab.online (PocketBase, VPS OVH en Europe).
 * Gardé côté serveur : email, pseudo facultatif, premium (+ versions figées, règle I-044), thèmes, médailles.
 * Gardé sur le téléphone : le jeton de connexion et une copie du compte (pour marcher hors ligne).
 *
 * Usage :
 *   <script src="xlndr-compte.js" defer></script>
 *   XlndrCompte.init({ app: 'party-quest', nom: 'Party Quest', onChange: etat => ... });
 *   // isole: true dans init : app à part, hors de la connexion commune (éteint partout aujourd'hui).
 *   XlndrCompte.ouvrir();               // ouvre la fenêtre du compte
 *   XlndrCompte.aAcces('0.1.0');        // premium ET contenu sorti au plus tard dans la version figée de cette app
 *   XlndrCompte.etat();                 // { connecte, email, pseudo, premium, versions, themes, medailles }
 *   XlndrCompte.passe();                // part se connecter avec le Passe xlndr, revient connecté·e
 *   XlndrCompte.appelAuth('GET', '/api/...'); // appel au serveur du compte avec le jeton (rejet si pas connecté·e)
 */
(function () {
  'use strict';
  var API = window.XLNDR_COMPTE_API || 'https://compte.xlndrlab.online'; // surcharge réservée aux tests
  var CLE = 'xlndr_compte_v1';
  var PASSE = API + '/passe/';
  var SORTIE = 'xlndr_compte_sortie'; // déconnexion demandée ici, pas encore confirmée par le Passe
  // Retour du Passe : l'adresse finit par #xc=<jeton>. On l'enlève tout de suite de l'adresse et de l'historique.
  var jetonPasse = null;
  try {
    if (location.hash === '#xc=sorti') localStorage.removeItem(SORTIE); // le Passe confirme qu'il est déconnecté
    var mh = /^#xc=([A-Za-z0-9._-]{20,2000})&s=([A-Za-z0-9]{16,64})$/.exec(location.hash || '');
    if (/^#xc=/.test(location.hash || '')) history.replaceState(history.state, '', location.pathname + location.search);
    // Le jeton n'est gardé que s'il répond à une demande partie d'ici (anti « connexion forcée » au compte d'un autre).
    var attendu = sessionStorage.getItem('xc_passe'); sessionStorage.removeItem('xc_passe');
    if (mh && attendu && mh[2] === attendu) jetonPasse = mh[1];
  } catch (e) {}
  // Arrivée depuis la page liens (?passe=1) : on retire le paramètre de l'adresse et on se connectera seul au démarrage.
  var autoPasse = false;
  try {
    var qs = new URLSearchParams(location.search);
    if (qs.get('passe') === '1') {
      autoPasse = true; qs.delete('passe');
      var reste = qs.toString();
      history.replaceState(history.state, '', location.pathname + (reste ? '?' + reste : '') + location.hash);
    }
  } catch (e) {}
  // Dans une app des stores (Capacitor), on ne quitte pas l'app : connexion par code seulement.
  // iPhone, app ajoutée à l'écran d'accueil : le Passe s'ouvrirait dans une vue Safari à part, sans retour possible. Code seulement.
  function horsScopeIOS() { return window.navigator && window.navigator.standalone === true; }
  function natif() { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function surPasse() { try { return location.origin === API; } catch (e) { return false; } }
  function passePossible() { return !natif() && !surPasse() && !horsScopeIOS(); }
  function passe(auto) {
    var a = new Uint8Array(16), s = ''; crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    try { sessionStorage.setItem('xc_passe', s); if (sessionStorage.getItem('xc_passe') !== s) return false; } catch (e) { return false; }
    location.href = PASSE + '?retour=' + ici() + '&s=' + s + (sortieEnAttente() ? '&sortir=1' : '') + (auto === true ? '&auto=1' : '');
  }
  function ici() { return encodeURIComponent(location.origin + location.pathname + location.search); }
  function sortieEnAttente() {
    try {
      var t = lireTemoin();
      if (t && t.connecte) localStorage.removeItem(SORTIE); // reconnexion faite depuis, ailleurs : ne pas la défaire
      return localStorage.getItem(SORTIE) === '1';
    } catch (e) { return false; }
  }
  // Déconnexion : le jeton de l'app, puis la session du Passe (autre adresse : seul le Passe peut l'effacer).
  // Hors ligne, la demande est gardée et part avec la prochaine connexion (&sortir=1).
  function deconnecter() {
    ecrire(null); poserTemoin(false, Date.now());
    if (!passePossible()) { vueEmail(); return; }
    try { localStorage.setItem(SORTIE, '1'); } catch (e) {}
    if (navigator.onLine === false) { vueEmail('Pas de réseau : le Passe sera déconnecté à ta prochaine connexion.'); return; }
    vider('Déconnexion…');
    location.href = PASSE + '?sortir=1&retour=' + ici();
  }
  // Vrai si le jeton utilisé pour une requête n'est plus celui gardé (déconnexion pendant l'attente, ici ou dans un autre onglet).
  function perime(j) { return !donnees || donnees.token !== j || !lire(); }
  /* ---------- Témoin commun aux adresses *.xlndrlab.online ---------- */
  // Une app à isoler du reste du lab (init({ isole: true })) ignore le témoin : connexion à part, comme avant.
  function lireTemoin() {
    if (cfg.isole) return null;
    try { var m = /(?:^|; )xl_etat=([01])\.(\d{1,15})/.exec(document.cookie || ''); return m ? { connecte: m[1] === '1', sortie: Number(m[2]) } : null; } catch (e) { return null; }
  }
  function poserTemoin(connecte, sortie) {
    if (cfg.isole) return;
    try {
      if (!/(^|\.)xlndrlab\.online$/.test(location.hostname)) return;
      var t = lireTemoin();
      if (sortie === undefined) sortie = t ? t.sortie : 0;
      document.cookie = 'xl_etat=' + (connecte ? '1' : '0') + '.' + sortie + '; Domain=xlndrlab.online; Path=/; Max-Age=34560000; Secure; SameSite=Lax';
    } catch (e) {}
  }
  // Déconnexion faite ailleurs après la connexion d'ici : on oublie le jeton.
  function suivreSortie() {
    var t = lireTemoin();
    if (t) poserTemoin(t.connecte, t.sortie);
    if (donnees && t && t.sortie > (donnees.depuis || 0)) ecrire(null);
  }
  var cfg = { app: '', nom: 'cette app', onChange: null, legal: 'legal.html#compte' };
  var donnees = lire();
  var ecouteurs = [];

  function lire() { try { return JSON.parse(localStorage.getItem(CLE)) || null; } catch (e) { return null; } }
  function ecrire(d) { if (d && !d.depuis) d.depuis = (donnees && donnees.depuis) || Date.now(); donnees = d; try { if (d) { localStorage.setItem(CLE, JSON.stringify(d)); localStorage.removeItem(SORTIE); } else localStorage.removeItem(CLE); } catch (e) {} prevenir(); }
  function prevenir() { var e = etat(); if (cfg.onChange) try { cfg.onChange(e); } catch (x) {} ecouteurs.forEach(function (f) { try { f(e); } catch (x) {} }); }

  function cmp(a, b) {
    var x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number);
    for (var i = 0; i < 3; i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; }
    return 0;
  }
  // « Rendre mon premium » : choix gardé sur cet appareil. Le droit reste sur le compte, on le reprend gratuitement.
  function cleRendu() { return 'xlndr_premium_rendu'; }
  function estRendu(id) { try { return localStorage.getItem(cleRendu()) === id; } catch (e) { return false; } }
  function rendrePremium(oui) {
    var r = donnees && donnees.record;
    if (!r || !r.premium) return false;
    try { if (oui) localStorage.setItem(cleRendu(), r.id); else localStorage.removeItem(cleRendu()); } catch (e) { return false; }
    prevenir();
    return true;
  }
  function etat() {
    var r = donnees && donnees.record;
    if (!r) return { connecte: false, premium: false, versions: {}, themes: [], medailles: [] };
    return {
      connecte: true, email: r.email, pseudo: r.pseudo || '',
      premium: !!r.premium && !estRendu(r.id), rendu: !!r.premium && estRendu(r.id), depuis: r.premium_depuis || '',
      versions: (r.premium_versions && typeof r.premium_versions === 'object') ? r.premium_versions : {},
      themes: Array.isArray(r.themes) ? r.themes : [], medailles: Array.isArray(r.medailles) ? r.medailles : []
    };
  }
  // Règle I-044 : un premium pris en vN garde à vie tout ce qui existait en vN dans cette app.
  function aAcces(depuis) {
    var e = etat();
    if (!e.premium) return false;
    var v = e.versions[cfg.app];
    return !!v && cmp(depuis || '0.0.0', v) <= 0;
  }

  function appel(methode, chemin, corps, jeton) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
    var h = { 'content-type': 'application/json' }; if (jeton) h.authorization = jeton;
    return fetch(API + chemin, { method: methode, headers: h, body: corps ? JSON.stringify(corps) : undefined, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        clearTimeout(t);
        if (r.status === 204) return { status: 204, json: null };
        return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, json: j }; });
      }, function (e) { clearTimeout(t); throw e; });
  }
  function messageErreur(r) {
    if (!r) return 'Pas de réseau. Réessaie quand tu as du réseau.';
    if (r.status === 429) return 'Trop d’essais. Attends 5 minutes et réessaie.';
    if (r.status === 400) return (r.json && r.json.data && r.json.data.password) ? 'Code faux ou expiré. Vérifie-le ou demande un nouveau code.' : ((r.json && r.json.message) || 'Vérifie ce que tu as tapé.');
    return 'Le compte ne répond pas pour l’instant. Réessaie plus tard.';
  }

  // Au démarrage : on rafraîchit le compte (premium donné entre-temps…). Hors ligne : on garde la copie.
  function rafraichir() {
    suivreSortie();
    if (!donnees || !donnees.token) return Promise.resolve(etat());
    var jeton = donnees.token;
    return appel('POST', '/api/collections/users/auth-refresh', null, jeton).then(function (r) {
      if (perime(jeton)) return etat();
      suivreSortie();
      if (perime(jeton)) return etat();
      if (r.status === 200 && r.json) { ecrire({ token: r.json.token, record: r.json.record }); poserTemoin(true); }
      else if (r.status === 401 || r.status === 404) ecrire(null); // compte supprimé ou session expirée
      return etat();
    }, function () { return etat(); });
  }

  /* ---------- Fenêtre ---------- */
  var css = '.xc-fond{position:fixed;inset:0;z-index:9999;background:rgba(10,8,24,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;-webkit-overflow-scrolling:touch;padding:max(16px,env(safe-area-inset-top)) 12px 24px}' +
    '.xc-boite{background:#fffaf0;color:#1b1630;border:3px solid #1b1630;border-radius:12px;box-shadow:0 6px 0 #1b1630;max-width:420px;width:100%;padding:16px;font:16px/1.45 system-ui,-apple-system,sans-serif;margin:auto 0}' +
    '.xc-boite h2{font:800 19px/1.3 system-ui,-apple-system,sans-serif;color:#1b1630;text-shadow:none;letter-spacing:normal;text-transform:none;margin:0 0 8px}.xc-boite label,.xc-boite summary{font:inherit;color:#1b1630}.xc-boite p{margin:8px 0}.xc-petit{font-size:13px;color:#4a4566}' +
    '.xc-boite input{width:100%;box-sizing:border-box;font:inherit;font-size:18px;padding:10px;border:2px solid #1b1630;border-radius:8px;background:#fff;color:#1b1630;margin:6px 0}' +
    '.xc-code{letter-spacing:8px;text-align:center;font-size:24px!important}' +
    '.xc-b{display:block;width:100%;min-height:46px;font:inherit;font-weight:700;border:2px solid #1b1630;border-radius:8px;background:var(--xc-accent,#ffd166);color:#1b1630;margin:8px 0 0;cursor:pointer}' +
    '.xc-b.xc-sec{background:#fff}.xc-b.xc-rouge{background:#ff8fa3}.xc-b[disabled]{opacity:.55}' +
    '.xc-err{color:#b0003a;font-weight:600;min-height:1.2em}.xc-ok{background:#d9f7e6;border:2px solid #1b8a50;border-radius:8px;padding:8px 10px}' +
    '.xc-boite details{margin-top:10px}.xc-boite pre{white-space:pre-wrap;word-break:break-all;font-size:12px;background:#f1ecdf;padding:8px;border-radius:6px;max-height:180px;overflow:auto}' +
    '.xc-boite a{color:#3d2bb3}';
  var fond = null, boite = null, emailEnCours = '', otpId = '', ouvreur = null;

  function el(tag, attrs, enfants) {
    var n = document.createElement(tag);
    for (var k in (attrs || {})) { if (k === 'texte') n.textContent = attrs[k]; else if (k === 'classe') n.className = attrs[k]; else n.setAttribute(k, attrs[k]); }
    (enfants || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function bouton(texte, classe, action) { var b = el('button', { type: 'button', classe: 'xc-b ' + (classe || ''), texte: texte }); b.onclick = action; return b; }

  function ouvrir() {
    if (!document.getElementById('xc-style')) { var s = el('style', { id: 'xc-style' }); s.textContent = css; document.head.appendChild(s); }
    ouvreur = document.activeElement;
    if (!fond) {
      fond = el('div', { classe: 'xc-fond' });
      boite = el('div', { classe: 'xc-boite', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'xc-titre' });
      fond.appendChild(boite);
      fond.addEventListener('click', function (e) { if (e.target === fond) fermer(); });
      document.addEventListener('keydown', function (e) { if (fond && fond.parentNode && e.key === 'Escape') fermer(); });
    }
    document.body.appendChild(fond);
    if (etat().connecte) { vueCompte(); rafraichir().then(function () { if (fond && fond.parentNode && etat().connecte) vueCompte(); }); }
    else if (passePossible() && navigator.onLine !== false && passe() !== false) { vider('Connexion…'); boite.appendChild(el('p', { texte: 'On passe par le Passe xlndr : une seule connexion pour toutes les apps xlndr lab.' })); }
    else vueEmail(navigator.onLine === false ? 'Pas de réseau. Réessaie quand tu as du réseau.' : '', navigator.onLine !== false);
  }
  function fermer() { if (fond && fond.parentNode) fond.parentNode.removeChild(fond); if (ouvreur && ouvreur.focus) try { ouvreur.focus(); } catch (e) {} }
  function vider(titre) {
    boite.textContent = '';
    var h = el('h2', { id: 'xc-titre', tabindex: '-1', texte: titre });
    boite.appendChild(h); setTimeout(function () { try { h.focus(); } catch (e) {} }, 30);
  }

  function vueEmail(erreur, sansPasse) {
    vider('Ton compte xlndr lab');
    boite.appendChild(el('p', { texte: 'Facultatif : ' + cfg.nom + ' marche très bien sans. Le compte garde ton premium, tes thèmes et tes médailles dans toutes les apps xlndr lab, sur tous tes appareils.' }));
    boite.appendChild(el('p', { classe: 'xc-petit' }, [
      'On garde seulement ton email, un pseudo si tu en choisis un, ton premium, tes thèmes et tes médailles, sur notre serveur en Europe (OVH). Tes parties restent sur ton téléphone. Le code part par Brevo, notre service d’envoi d’emails. Pas de pub, rien n’est revendu. Tu peux tout effacer quand tu veux. ',
      el('a', { href: cfg.legal, target: '_blank', rel: 'noopener', texte: 'Détails' })
    ]));
    if (passePossible()) {
      if (!cfg.isole && !sansPasse) {
        boite.appendChild(el('p', { classe: 'xc-err', role: 'alert', texte: erreur || '' }));
        boite.appendChild(bouton('Se connecter avec le Passe xlndr', '', function () {
          if (navigator.onLine === false) vueEmail('Pas de réseau. Réessaie quand tu as du réseau.');
          else if (passe() === false) vueEmail('', true); // Passe impossible dans ce navigateur : code ici
        }));
        boite.appendChild(el('p', { classe: 'xc-petit', texte: 'Un seul code pour toutes les apps xlndr lab.' }));
        boite.appendChild(bouton('Plus tard', 'xc-sec', fermer));
        return;
      }
      boite.appendChild(bouton('Se connecter avec le Passe xlndr', '', function () { passe(); }));
      boite.appendChild(el('p', { classe: 'xc-petit', texte: 'Déjà connecté·e à xlndr lab (page liens, autre app) ? Un appui suffit, sans nouveau code. Sinon, ou avec un code ici :' }));
    }
    var f = el('form');
    var lab = el('label', { for: 'xc-email', texte: 'Ton email' });
    var i = el('input', { id: 'xc-email', type: 'email', autocomplete: 'email', inputmode: 'email', required: '', maxlength: '254', placeholder: 'toi@exemple.fr' });
    i.value = emailEnCours;
    var err = el('p', { classe: 'xc-err', role: 'alert', texte: erreur || '' });
    var go = el('button', { type: 'submit', classe: 'xc-b', texte: 'Recevoir mon code' });
    f.append(lab, i, err, go);
    f.onsubmit = function (e) {
      e.preventDefault();
      var m = i.value.trim().toLowerCase();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(m)) { err.textContent = 'Cette adresse ne semble pas valide.'; return; }
      go.disabled = true; go.textContent = 'Envoi…'; err.textContent = '';
      appel('POST', '/api/collections/users/request-otp', { email: m }).then(function (r) {
        if (r.status === 200 && r.json && r.json.otpId) { emailEnCours = m; otpId = r.json.otpId; vueCode(); }
        else { go.disabled = false; go.textContent = 'Recevoir mon code'; err.textContent = messageErreur(r); }
      }, function () { go.disabled = false; go.textContent = 'Recevoir mon code'; err.textContent = messageErreur(null); });
    };
    boite.appendChild(f);
    boite.appendChild(bouton('Plus tard', 'xc-sec', fermer));
  }

  function vueCode() {
    vider('Ton code');
    boite.appendChild(el('p', {}, ['On vient d’envoyer un code à 6 chiffres à ', el('b', { texte: emailEnCours }), '. Regarde aussi dans les indésirables. Il marche 10 minutes.']));
    var f = el('form');
    var i = el('input', { id: 'xc-code', classe: 'xc-code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: '6', 'aria-label': 'Code à 6 chiffres', required: '' });
    var err = el('p', { classe: 'xc-err', role: 'alert' });
    var go = el('button', { type: 'submit', classe: 'xc-b', texte: 'Me connecter' });
    f.append(i, err, go);
    f.onsubmit = function (e) {
      e.preventDefault();
      var c = i.value.replace(/\D/g, '');
      if (c.length !== 6) { err.textContent = 'Le code a 6 chiffres.'; return; }
      go.disabled = true; go.textContent = 'Connexion…'; err.textContent = '';
      appel('POST', '/api/collections/users/auth-with-otp', { otpId: otpId, password: c }).then(function (r) {
        if (r.status === 200 && r.json && r.json.token) { ecrire({ token: r.json.token, record: r.json.record, depuis: Date.now() }); poserTemoin(true); vueCompte('Bienvenue ! Tu es connecté·e.'); }
        else { go.disabled = false; go.textContent = 'Me connecter'; err.textContent = messageErreur(r); }
      }, function () { go.disabled = false; go.textContent = 'Me connecter'; err.textContent = messageErreur(null); });
    };
    boite.appendChild(f);
    boite.appendChild(bouton('Changer d’email ou renvoyer un code', 'xc-sec', function () { vueEmail(); }));
  }

  function vueCompte(bravo) {
    var e = etat();
    vider('Ton compte xlndr lab');
    if (bravo) boite.appendChild(el('p', { classe: 'xc-ok', texte: bravo }));
    boite.appendChild(el('p', {}, ['Connecté·e : ', el('b', { texte: e.email })]));
    if (e.premium) {
      var v = e.versions[cfg.app];
      boite.appendChild(el('p', { classe: 'xc-ok', texte: v
        ? '★ Premium xlndr lab. Tout ce qui existait dans ' + cfg.nom + ' en version ' + v + ' est à toi, à vie.'
        : '★ Premium xlndr lab. ' + cfg.nom + ' est sortie après ton premium : son contenu premium passera par la boutique.' }));
    } else if (e.rendu) {
      boite.appendChild(el('p', { classe: 'xc-ok', texte: 'Tu as rendu ton premium : tu vois ' + cfg.nom + ' sans. Le reprendre est gratuit.' }));
    } else {
      boite.appendChild(el('p', { classe: 'xc-petit', texte: 'Pas de premium pour l’instant. Rien n’est en vente : le premium est offert à la main pendant le test.' }));
    }
    if (e.premium || e.rendu) boite.appendChild(bouton(e.rendu ? 'Reprendre mon premium' : 'Rendre mon premium', 'xc-sec', function () {
      if (rendrePremium(!e.rendu)) vueCompte(e.rendu ? '✨ Premium retrouvé, gratuitement.' : '🎁 Premium rendu. Quelle élégance.');
    }));
    // Pseudo
    var f = el('form');
    var i = el('input', { id: 'xc-pseudo', type: 'text', maxlength: '24', autocomplete: 'nickname', placeholder: 'Pseudo (facultatif)', 'aria-label': 'Pseudo, facultatif' });
    i.value = e.pseudo;
    var msg = el('p', { classe: 'xc-err', role: 'status' });
    f.append(i, el('button', { type: 'submit', classe: 'xc-b xc-sec', texte: 'Enregistrer le pseudo' }), msg);
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var p = i.value.replace(/[<>]/g, '').trim().slice(0, 24);
      var jeton = donnees.token;
      appel('PATCH', '/api/collections/users/records/' + donnees.record.id, { pseudo: p }, jeton).then(function (r) {
        if (perime(jeton)) return;
        if (r.status === 200) { ecrire({ token: jeton, record: r.json }); msg.textContent = 'Pseudo enregistré.'; }
        else msg.textContent = messageErreur(r);
      }, function () { msg.textContent = messageErreur(null); });
    };
    boite.appendChild(f);
    // Mes données (droit d'accès)
    var d = el('details', {}, [el('summary', { texte: 'Voir mes données' })]);
    var r = donnees.record, vue = { email: r.email, pseudo: r.pseudo, premium: r.premium, premium_depuis: r.premium_depuis, premium_versions: r.premium_versions, themes: r.themes, medailles: r.medailles, derniere_visite: r.vu_le, cree_le: r.created };
    d.appendChild(el('pre', { texte: JSON.stringify(vue, null, 2) }));
    boite.appendChild(d);
    boite.appendChild(bouton('Fermer', '', fermer));
    boite.appendChild(bouton('Me déconnecter de cet appareil', 'xc-sec', deconnecter));
    boite.appendChild(el('p', { classe: 'xc-petit', texte: natif() || horsScopeIOS()
      ? 'Déconnecte cette application seulement.'
      : 'Te déconnecte de tout xlndr lab dans ce navigateur.' }));
    var sup = bouton('Supprimer mon compte', 'xc-rouge', function () { vueSuppression(); });
    boite.appendChild(sup);
  }

  function vueSuppression() {
    vider('Supprimer ton compte ?');
    boite.appendChild(el('p', { texte: 'On efface tout de suite, sur notre serveur, ton email, ton pseudo, ton premium, tes thèmes et tes médailles. Ce n’est pas réversible. Tes parties sur ce téléphone restent.' }));
    var err = el('p', { classe: 'xc-err', role: 'alert' });
    boite.appendChild(err);
    boite.appendChild(bouton('Oui, tout effacer', 'xc-rouge', function () {
      this.disabled = true;
      appel('DELETE', '/api/collections/users/records/' + donnees.record.id, null, donnees.token).then(function (r) {
        if (r.status === 204 || r.status === 404) { ecrire(null); try { localStorage.removeItem(cleRendu()); } catch (e) {} poserTemoin(false, Date.now()); vider('Compte supprimé'); boite.appendChild(el('p', { texte: 'C’est fait : toutes tes données de compte sont effacées.' })); boite.appendChild(bouton('Fermer', '', fermer)); }
        else err.textContent = messageErreur(r);
      }, function () { err.textContent = messageErreur(null); });
    }));
    boite.appendChild(bouton('Non, garder mon compte', 'xc-sec', function () { vueCompte(); }));
  }

  // Au retour sur un onglet resté ouvert : une déconnexion faite ailleurs s'applique.
  try { document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') suivreSortie(); }); } catch (e) {}

  window.XlndrCompte = {
    init: function (o) {
      cfg.app = o.app; cfg.nom = o.nom || o.app; cfg.onChange = o.onChange || null; cfg.isole = o.isole === true; if (o.legal) cfg.legal = o.legal;
      if (o.accent) document.documentElement.style.setProperty('--xc-accent', o.accent);
      suivreSortie();
      prevenir();
      var temoin = lireTemoin(), dejaTente = true;
      try { dejaTente = !!temoin && sessionStorage.getItem('xc_auto') === String(temoin.sortie); } catch (e) {}
      if (jetonPasse) { // jeton apporté par le Passe : on le vérifie auprès du serveur avant de le garder
        var j = jetonPasse; jetonPasse = null;
        appel('POST', '/api/collections/users/auth-refresh', null, j).then(function (r) {
          if (r.status === 200 && r.json && r.json.token) { ecrire({ token: r.json.token, record: r.json.record, depuis: Date.now() }); poserTemoin(true); }
        }, function () {});
      } else if (autoPasse && !etat().connecte && passePossible() && navigator.onLine !== false) { autoPasse = false; passe(); }
      // Connecté·e ailleurs sur xlndr lab : on passe par le Passe sans rien demander (une fois par onglet entre deux déconnexions, jamais en boucle).
      else if (!etat().connecte && temoin && temoin.connecte && !dejaTente && passePossible() && navigator.onLine !== false) {
        // Seulement si le serveur répond : sinon l'app resterait bloquée sur une page d'erreur au lieu de s'ouvrir.
        appel('GET', '/sante').then(function (r) {
          if (r.status !== 200 || etat().connecte) return;
          try { sessionStorage.setItem('xc_auto', String(temoin.sortie)); passe(true); } catch (e) {}
        }, function () {});
      }
      else if (navigator.onLine !== false) rafraichir();
      return etat();
    },
    passe: passe,
    appelAuth: function (methode, chemin, corps) {
      if (!donnees || !donnees.token) return Promise.reject(new Error('pas connecté·e'));
      return appel(methode, chemin, corps, donnees.token);
    },
    // Réservé à la page du Passe (même adresse que le serveur du compte) : jeton à remettre à une app de la liste blanche.
    // Le jeton n'est remis qu'après un rafraîchissement réussi (200) : jamais un jeton expiré ou non vérifié.
    jetonPourPasse: function () {
      if (!surPasse() || !donnees || !donnees.token) return Promise.resolve(null);
      var jeton = donnees.token;
      return appel('POST', '/api/collections/users/auth-refresh', null, jeton).then(function (r) {
        if (perime(jeton)) return null;
        suivreSortie();
        if (perime(jeton)) return null;
        if (r.status === 200 && r.json && r.json.token) { ecrire({ token: r.json.token, record: r.json.record }); poserTemoin(true); return r.json.token; }
        if (r.status === 401 || r.status === 404) ecrire(null);
        return null;
      }, function () { return null; });
    },
    // Réservé à la page du Passe : une app demande la déconnexion.
    oublier: function () { if (surPasse()) { ecrire(null); poserTemoin(false, Date.now()); } },
    // Réservé à la page du Passe : personne n'y est connecté, les apps n'ont plus à y passer seules.
    pasConnecte: function () { if (surPasse()) poserTemoin(false); },
    ouvrir: ouvrir, fermer: fermer, etat: etat, aAcces: aAcces, rendrePremium: rendrePremium, rafraichir: rafraichir,
    surChangement: function (f) { ecouteurs.push(f); },
    _cmp: cmp
  };
})();
