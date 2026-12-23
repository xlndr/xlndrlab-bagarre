#!/usr/bin/env node
/* Regénère kit/themes/themes.json à partir des dossiers kit/themes/<id>/ et vérifie chaque thème.
 * Usage : node www/kit/outils/index-themes.js          (écrit l'index)
 *         node www/kit/outils/index-themes.js --verifier (échoue si l'index n'est pas à jour ou si un thème est invalide)
 */
'use strict';
const fs = require('fs'), path = require('path');
const XK = require('../xlndr-kit.js');
const dir = path.join(__dirname, '..', 'themes');

function construire() {
  const erreurs = [], themes = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort()) {
    let json = null, css = '';
    try { json = JSON.parse(fs.readFileSync(path.join(dir, d, 'theme.json'), 'utf8')); } catch (e) {}
    try { css = fs.readFileSync(path.join(dir, d, 'theme.css'), 'utf8'); } catch (e) {}
    const e = XK.verifierTheme(json, css, d);
    if (e.length) erreurs.push(...e.map(m => d + ' : ' + m)); else themes.push(json);
  }
  return { erreurs, texte: JSON.stringify({ kit: XK.VERSION, themes }, null, 2) + '\n' };
}

if (require.main === module) {
  const { erreurs, texte } = construire(), cible = path.join(dir, 'themes.json');
  if (erreurs.length) { console.error(erreurs.join('\n')); process.exit(1); }
  if (process.argv.includes('--verifier')) {
    const actuel = fs.existsSync(cible) ? fs.readFileSync(cible, 'utf8') : '';
    if (actuel !== texte) { console.error('themes.json pas à jour : lancer node www/kit/outils/index-themes.js'); process.exit(1); }
    console.log('Thèmes OK'); 
  } else { fs.writeFileSync(cible, texte); console.log('themes.json écrit (' + JSON.parse(texte).themes.length + ' thèmes)'); }
}
module.exports = { construire };
