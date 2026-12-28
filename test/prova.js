// Prova le regole e lo script con un Google finto: node test/prova.js
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const r = path.join(__dirname, '..'), leggi = f => fs.readFileSync(path.join(r, f), 'utf8');
assert.equal(leggi('docs/logica.js'), leggi('apps-script/Logica.gs'), 'Logica.gs non è aggiornata: node test/copia.js');

// Ogni servizio Google usato dallo script deve avere la sua autorizzazione nel manifest.
const permessi = JSON.parse(leggi('apps-script/appsscript.json')).oauthScopes.map(x => x.split('/auth/')[1]), codice = leggi('apps-script/Codice.gs');
[['DriveApp.', 'drive'], ['SpreadsheetApp.', 'spreadsheets'], ['MailApp.', 'script.send_mail'], ['ScriptApp.', 'script.scriptapp'], ['Session.getEffectiveUser', 'userinfo.email'], ['UrlFetchApp.', 'script.external_request']]
  .forEach(([uso, serve]) => assert(!codice.includes(uso) || permessi.includes(serve), 'manca l’autorizzazione ' + serve));

/* Google finto, quanto basta allo script */
let n = 0, bloccaLink = false; const nodi = {}, posta = [];
const cart = (nome, su) => { const o = { id: 'd' + n++, nome, su, kids: [], getId: () => o.id, getUrl: () => 'u/' + o.id, isTrashed: () => !!o.cestino,
  getFoldersByName: x => iter(o.kids.filter(k => k.kids && k.nome === x)), getFilesByName: x => iter(o.kids.filter(k => !k.kids && k.nome === x)),
  createFolder: x => cart(x, o), createFile: b => file(b.nome, b.byte, o), getFiles: () => iter(o.kids.filter(k => !k.kids)), getFolders: () => iter(o.kids.filter(k => k.kids)), setTrashed: x => { o.cestino = x; }, moveTo: d => { o.su.kids.splice(o.su.kids.indexOf(o), 1); d.kids.push(o); o.su = d; } }; nodi[o.id] = o; su?.kids.push(o); return o; };
const file = (nome, byte, su) => { const o = { id: 'f' + n++, nome, byte, su, acc: 'PRIVATE', getId: () => o.id, isTrashed: () => !!o.cestino, setTrashed: x => { o.cestino = x; }, getBlob: () => ({ getBytes: () => o.byte }),
  setSharing: a => { if (bloccaLink) throw new Error('vietato'); o.acc = a; }, moveTo: d => { o.su.kids.splice(o.su.kids.indexOf(o), 1); d.kids.push(o); o.su = d; } }; nodi[o.id] = o; su.kids.push(o); return o; };
const iter = a => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
const root = cart('Mio Drive'), fogli = {};
const foglio = nome => { let g = [], maxR = 100, maxC = 20; const f = { g: () => g, getName: () => nome, getLastRow: () => g.length, getLastColumn: () => Math.max(0, ...g.map(x => x.length)), getMaxRows: () => maxR, getMaxColumns: () => maxC,
  insertColumnsAfter: (_, k) => { maxC += k; }, insertRowsAfter: (_, k) => { maxR += k; }, setFrozenRows() {}, clear() { g = []; }, deleteRow: k => { g.splice(k - 1, 1); }, appendRow: v => g.push(v.map(String)),
  getDataRange: () => ({ getDisplayValues: () => { const w = f.getLastColumn(); return g.map(x => Array.from({ length: w }, (_, i) => x[i] ?? '')); } }),
  getRange: (a, b, h = 1, w = 1) => { assert(a + h - 1 <= maxR && b + w - 1 <= maxC, 'fuori dal foglio'); const o = { setNumberFormat: () => o, setFontWeight: () => o, setWrap: () => o, setValue: v => o.setValues([[v]]), getDisplayValues: () => f.getDataRange().getDisplayValues().slice(a - 1, a - 1 + h),
    setValues: v => { assert(v.length === h && v.every(x => x.length === w), 'misure sbagliate'); v.forEach((x, i) => { while (g.length < a + i) g.push([]); x.forEach((y, j) => { g[a - 1 + i][b - 1 + j] = String(y); }); }); return o; } }; return o; } }; return f; };
const libro = id => { const s = [foglio('Foglio1')]; return fogli[id] = { getId: () => id, getUrl: () => 'u/' + id, getSheets: () => s, getSheetByName: x => s.find(f => f.getName() === x) || null, insertSheet: x => { const f = foglio(x); s.push(f); return f; }, deleteSheet: f => s.splice(s.indexOf(f), 1) }; };
const attivita = [], quando = f => { const o = { timeBased: () => o, everyDays: () => o, atHour: () => o, create: () => attivita.push({ getHandlerFunction: () => f }) }; return o; };
const props = {}, cache = {}, u8 = b => [...b].map(x => (x << 24) >> 24);
const G = vm.createContext({ console: { log() {}, warn() {}, error: (...a) => console.error('ERRORE SCRIPT', ...a) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ScriptApp: { getProjectTriggers: () => attivita, newTrigger: quando },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) }, Session: { getEffectiveUser: () => ({ getEmail: () => 'capo@iisgalvanimi.edu.it' }) }, MailApp: { sendEmail: m => posta.push(m) },
  DriveApp: { getFolderById: i => nodi[i], getFileById: i => nodi[i], createFolder: x => cart(x, root), getRootFolder: () => root, Access: { ANYONE_WITH_LINK: 'LINK', PRIVATE: 'PRIVATE' }, Permission: {} },
  SpreadsheetApp: { create: x => { const f = file(x, null, root); return libro(f.id); }, openById: i => fogli[i], flush() {} },
  ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: {} },
  Utilities: { DigestAlgorithm: {}, getUuid: () => crypto.randomUUID(), computeDigest: (_, t) => u8(crypto.createHash('sha256').update(t).digest()), computeHmacSha256Signature: (t, k) => u8(crypto.createHmac('sha256', k).update(t).digest()),
    base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: t => u8(Buffer.from(t, 'base64')), base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'), base64DecodeWebSafe: t => u8(Buffer.from(t, 'base64url')),
    newBlob: (b, _, nome) => ({ nome, byte: b, getDataAsString: c => Buffer.from(b).toString(c ? 'latin1' : 'utf8') }), formatDate: (d, _, f) => f === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : 'ora' } });
vm.runInContext(leggi('apps-script/Logica.gs') + leggi('apps-script/Codice.gs'), G);

const manda = q => JSON.parse(G.doPost({ postData: { contents: JSON.stringify(q) } }).t);
const gett = {}, entra = m => { assert(manda({ op: 'codice', email: m }).ok); return gett[m] = manda({ op: 'entra', email: m, codice: posta.pop().subject.slice(-6) }).dati.gettone; };
const si = (m, op, d) => { const x = manda({ op, d, gettone: gett[m] }); assert(x.ok, op + ': ' + x.errore); return x.dati; };
const ko = (m, op, d, re) => { const x = manda({ op, d, gettone: gett[m] }); assert(!x.ok, op + ' doveva essere rifiutato'); assert.match(x.errore, re); };
const pdf = t => ({ nome: 'a.pdf', b64: Buffer.from('%PDF-1.4 ' + (t || '')).toString('base64') });
const capo = 'capo@iisgalvanimi.edu.it', doc = 'doc@iisgalvanimi.edu.it', altro = 'altro@iisgalvanimi.edu.it', con = 'con@iisgalvanimi.edu.it';
const F = G.FSL || vm.runInContext('FSL', G), oggi = new Date().toISOString().slice(0, 10), g = k => F.piu(oggi, k);

G.prepara(); G.prepara();
const reg = fogli[props.REGISTRO_ID], tab = t => reg.getSheetByName(t).g();
assert.equal(root.kids.filter(k => k.nome === 'FSL prova').length, 1); assert.equal(tab('utenti').length, 2, 'prepara() due volte non duplica');
[[doc, 'Prof. Doc', 'docente'], [altro, 'Prof. Altro', 'docente'], [con, 'Consiglio', 'consulta']].forEach(x => reg.getSheetByName('utenti').appendRow(x));

// accesso
assert(!manda({ op: 'codice', email: 'x@gmail.com' }).ok);
assert(manda({ op: 'codice', email: 'ignoto@iisgalvanimi.edu.it' }).ok); assert.equal(posta.length, 0, 'nessuna e-mail a chi non è abilitato');
assert(manda({ op: 'stato', gettone: 'falso.falso' }).esci);
[capo, doc, altro, con].forEach(entra);
assert(manda({ op: 'stato', gettone: gett[doc].slice(0, -2) + 'xx' }).esci, 'firma manomessa');
manda({ op: 'codice', email: con }); posta.pop(); for (let i = 0; i < 5; i++) assert(!manda({ op: 'entra', email: con, codice: '000000x' }).ok);
assert.match(manda({ op: 'entra', email: con, codice: cache['c:' + con] }).errore, /Troppi/);

// classi
const as = F.annoScolastico(oggi), y = +as.slice(0, 4), scorso = (y - 1) + '/' + y;
ko(doc, 'classeSalva', { nome: '4E', as, minimo: 150 }, /profilo/); ko(con, 'convSalva', {}, /profilo/);
const k3 = si(capo, 'classeSalva', { nome: '3e', as: scorso, minimo: 150, nuovi: 'Rossi; Anna\n2) Verdi Luca\n=Bianchi;Ugo\nDe Luca; Marco' }).id;
ko(capo, 'classeSalva', { nome: '3F', as, minimo: 150, nuovi: 'De Luca Marco' }, /cognome/);
assert(!tab('classi').some(x => x.includes('3F')), 'errore a metà: niente è stato scritto');
assert(tab('studenti').some(x => x.includes('Bianchi')), 'niente formule nel foglio');

// convenzione
const cd = { ente: 'Società Àlfa', tipo: 'int', inizio: (y - 1) + '-09-10', fine: g(700), tutor: 'Prof. Doc', natoA: 'Milano', cfRapp: 'XX' };
let c = si(doc, 'convSalva', cd).id;
ko(altro, 'convSalva', { ...cd, ente: 'societa  alfa' }, /Esiste già/); si(altro, 'convSalva', { ...cd, tipo: 'ext' });
const vC = (m, i) => si(m, 'stato').vista.convenzioni.find(x => x.id === i), vP = (m, i) => si(m, 'stato').vista.progetti.find(x => x.id === i);
assert.equal(vC(altro, c).cfRapp, undefined); assert.equal(vC(doc, c).cfRapp, 'XX');
const pd = (cl, extra) => ({ convId: c, modo: 'classe', titolo: 'Orto', tutor: 'Prof. Doc', classi: cl, ore: 30, inizio: y + '-02-01', fine: y + '-03-01', ...extra });
let p = si(doc, 'progSalva', pd([k3])).id;
ko(doc, 'progSalva', pd([k3], { modo: 'ind' }), /solo i progetti di classe/);
ko(doc, 'progSalva', pd([k3], { inizio: oggi, fine: oggi }), /ma il progetto inizia/);
ko(doc, 'progCarica', { id: p, rev: '1', prot: '12', protData: oggi, file: pdf() }, /convenzione completa/);
ko(altro, 'convCarica', { id: c, rev: '1', prot: '12', protData: oggi, file: pdf() }, /profilo/);
ko(doc, 'convCarica', { id: c, rev: '9', prot: '12', protData: oggi, file: pdf() }, /Ricarica/);
ko(doc, 'convCarica', { id: c, rev: '1', prot: '12', protData: oggi, file: { nome: 'a.pdf', b64: 'AAAA' } }, /PDF/);
si(doc, 'convCarica', { id: c, rev: '1', prot: '12/u', protData: oggi, file: pdf() });
ko(altro, 'file', { tipo: 'conv', id: c }, /profilo/); assert(si(doc, 'file', { tipo: 'conv', id: c }).b64);

// progetto, link pubblico
ko(doc, 'progCarica', { id: p, rev: '1', prot: '0000012/U', protData: oggi, file: pdf() }, /già usato/);
si(doc, 'progCarica', { id: p, rev: '1', prot: '13', protData: oggi, file: pdf('/ByteRange') });
assert.equal(vP(doc, p).link, '', 'il file firmato non diventa pubblico');
const pub = () => (root.kids.find(k => k.nome === 'FSL prova progetti pubblici')?.kids || []);
ko(doc, 'progPubblica', { id: p, rev: '2', controllato: true, file: pdf('/ByteRange') }, /codice fiscale/);
ko(doc, 'progPubblica', { id: p, rev: '2', file: pdf() }, /Conferma/);
bloccaLink = true; ko(doc, 'progPubblica', { id: p, rev: '2', controllato: true, file: pdf() }, /dominio/); assert(pub().every(f => f.cestino)); bloccaLink = false;
si(doc, 'progPubblica', { id: p, rev: '2', controllato: true, file: pdf() });
assert.match(vP(doc, p).link, /drive\.google/); assert.equal(pub().filter(f => f.acc === 'LINK').length, 1);
si(doc, 'progRitira', { id: p, rev: '3' }); assert(pub().every(f => f.acc === 'PRIVATE' && f.cestino), 'link chiuso');
const riservati = Object.values(nodi).filter(f => f.byte && !pub().includes(f)); assert.equal(riservati.length, 2); assert(riservati.every(f => f.acc === 'PRIVATE'));

// ore
const stu = (m, k) => si(m, 'stato').vista.classi.find(x => x.id === k).studenti;
assert.equal(stu(altro, k3), undefined, 'nomi solo a chi ha un progetto con la classe');
const [bi, de, ro, ve] = stu(doc, k3).map(s => s.id);
ko(doc, 'oreSalva', { id: p, rev: '4', righe: [{ studId: ro, ore: 31 }] }, /tra 0 e 30/);
si(doc, 'oreSalva', { id: p, rev: '4', righe: [{ studId: ro, ore: '30' }, { studId: ve, ore: '20,5' }, { studId: de, ore: 25 }, { studId: bi, ore: '' }] });
si(doc, 'progConcludi', { id: p, rev: '5' });
si(capo, 'orePrec', { id: k3, righe: [{ studId: ve, ore: 10 }] });
assert.equal(stu(doc, k3).find(s => s.id === ve).totale, 30.5);

// passaggio e bocciati
const k4 = si(capo, 'classePassaggio', { id: k3, studenti: [ro, ve, de] }).id;
ko(doc, 'bocciatiSalva', { id: k3, righe: [] }, /profilo/);
ko(capo, 'bocciatiSalva', { id: k3, righe: [{ studId: ve, bocciato: true, nuova: '4F' }] }, /ripete/);
assert.equal(stu(capo, k4).length, 3);
si(capo, 'bocciatiSalva', { id: k3, righe: [{ studId: ve, bocciato: true, nuova: '3F' }] });
let v = stu(capo, k3).find(s => s.id === ve); assert.equal(v.totale, 10, 'restano solo le ore valide'); assert.equal(v.escluse, 20.5); assert.equal(v.oreClasse, 20.5);
assert.equal(stu(capo, k4).length, 2, 'tolto dalla quarta');
const k3f = si(capo, 'stato').vista.classi.find(x => x.nome === '3F' && x.as === as); assert.equal(k3f.studenti[0].totale, 10);
assert.equal(tab('ore').length, 4, 'le ore restano in archivio');
assert.equal(stu(capo, k3).find(s => s.id === ro).totale, 30, 'gli altri non cambiano');
const riga = si(capo, 'tabella', { id: k3 }).righe.find(x => x[0] === 'Verdi'); assert.deepEqual(riga, ['Verdi', 'Luca', 10, 20.5, 10, 140, 'Bocciato: ore dell’anno non conteggiate']);
const foglio3 = Object.values(nodi).find(f => f.nome === 'Ore FSL 3E ' + F.asCartella(scorso)); assert.equal(foglio3.su.nome, '3E'); assert(fogli[foglio3.id].getSheets()[0].g().some(x => x[0] === 'Verdi' && x[4] === '10'));
ko(capo, 'classePassaggio', { id: k3, studenti: [ve] }, /bocciato/);
si(capo, 'bocciatiSalva', { id: k3, righe: [{ studId: ve, bocciato: false }] }); assert.equal(stu(capo, k3).find(s => s.id === ve).totale, 30.5, 'si può annullare');

// convenzione: riapertura, rinnovo, eliminazione
ko(capo, 'convRiapri', { id: c, rev: vC(capo, c).rev }, /progetti completi/);
si(capo, 'convProroga', { id: c, rev: vC(capo, c).rev, fine: g(800), prot: '77', protData: oggi });
const c2 = si(doc, 'convSalva', { ...cd, inizio: oggi, rinnovoDi: c }).id;
si(doc, 'convCarica', { id: c2, rev: '1', prot: '99', protData: oggi, file: pdf() }); assert.equal(vC(doc, c).attiva, false); assert.equal(vC(doc, c2).attiva, true);
const ext = si(altro, 'stato').vista.convenzioni.find(x => x.tipo === 'ext'); si(altro, 'convElimina', { id: ext.id, rev: ext.rev }); assert.equal(tab('convenzioni').length, 3);
ko(capo, 'constructor', {}, /sconosciuta/); ko(capo, 'hasOwnProperty', {}, /sconosciuta/);
si(con, 'stato'); assert.equal(si(con, 'stato').vista.ore.length, 0);

// archivio delle quinte
assert.equal(attivita.length, 1, 'una sola attività notturna');
const k5 = si(capo, 'classeSalva', { nome: '5E', as: scorso, minimo: 150, nuovi: 'Neri; Ugo' }).id, k5n = si(capo, 'classeSalva', { nome: '5E', as, minimo: 150, nuovi: 'Blu; Eva' }).id;
const vK = i => si(capo, 'stato').vista.classi.find(x => x.id === i), dove = nome => { const o = Object.values(nodi).find(f => f.nome === nome); return [o.su.su.su.nome, o.su.su.nome, o.su.nome].join('/'); };
const f5 = 'Ore FSL 5E ' + F.asCartella(scorso);
const prova = (a, g) => F.archiviaQuinte({ classi: [{ id: 'x', nome: '5E', as: '2026/2027', archiviata: '', ripristinata: '', ...a }] }, g).length;
assert.equal(prova({}, '2027-07-30'), 0); assert.equal(prova({}, '2027-07-31'), 1); assert.equal(prova({ nome: '4E' }, '2027-08-01'), 0);
assert.equal(prova({ ripristinata: '2027-09-01' }, '2027-09-30'), 0); assert.equal(prova({ ripristinata: '2027-09-01' }, '2027-10-01'), 1);
assert.equal(dove(f5), '02 Classi/' + F.asCartella(scorso) + '/5E');
G.archiviaDiNotte();
if (oggi >= y + '-07-31') {
  assert.equal(vK(k5).archiviata, oggi); assert.equal(vK(k5n).archiviata, ''); assert.equal(vK(k4).archiviata, '');
  assert.equal(dove(f5), '04 Archivio/' + F.asCartella(scorso) + '/5E'); G.archiviaDiNotte();
  assert.equal(vK(k5).studenti.length, 1, 'i nomi restano consultabili');
  ko(capo, 'classeSalva', { id: k5, nome: '5E', as: scorso, minimo: 150 }, /archivio/); ko(capo, 'orePrec', { id: k5, righe: [] }, /archivio/);
  ko(doc, 'classeRipristina', { id: k5 }, /profilo/); si(capo, 'classeRipristina', { id: k5 }); assert.equal(dove(f5).slice(0, 9), '02 Classi');
  G.archiviaDiNotte(); assert.equal(vK(k5).archiviata, '', 'ripristinata: resta aperta 30 giorni');
}
ko(capo, 'classeArchivia', { id: k4 }, /solo le quinte/); si(capo, 'classeArchivia', { id: k5n }); assert(vK(k5n).archiviata);
console.log('Tutte le prove sono riuscite.');
