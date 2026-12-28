// Ricopia le regole del sito nello script: la fonte è docs/logica.js.
const fs = require('fs'), path = require('path'), r = path.join(__dirname, '..');
fs.copyFileSync(path.join(r, 'docs/logica.js'), path.join(r, 'apps-script/Logica.gs'));
