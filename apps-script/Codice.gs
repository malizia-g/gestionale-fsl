/* Gestionale FSL: collega il sito al Drive FSL e al foglio "Registro FSL".
   Le regole stanno in Logica.gs. Qui ci sono solo accesso, foglio, cartelle ed e-mail. */

// ID della cartella (o del Drive condiviso) in cui lavorare. Vuoto = crea "FSL prova" nel Mio Drive di chi esegue prepara().
var RADICE = '';
var DOMINIO = 'iisgalvanimi.edu.it';
var CARTELLE = ['00 Modulistica', '01 Convenzioni e progetti', '02 Classi', '03 Riservato', '04 Archivio'];
var MODELLI = ['convenzione-ministero', 'convenzione-istituto', 'progetto-classe'];
var GIORNI_ACCESSO = 30;

/* ---------- preparazione: si esegue a mano, una volta. Rieseguirla non cancella nulla. ---------- */
function prepara() {
  var P = PropertiesService.getScriptProperties(), radice;
  if (RADICE) radice = DriveApp.getFolderById(RADICE);
  else {
    var vecchia = P.getProperty('RADICE_ID');
    try { radice = vecchia && DriveApp.getFolderById(vecchia); } catch (e) { radice = null; }
    if (!radice || radice.isTrashed()) radice = DriveApp.createFolder('FSL prova');
  }
  if (P.getProperty('RADICE_ID') !== radice.getId()) { P.setProperty('RADICE_ID', radice.getId()); P.deleteProperty('REGISTRO_ID'); }
  if (!P.getProperty('SEGRETO')) P.setProperty('SEGRETO', Utilities.getUuid() + Utilities.getUuid());
  var prima = radice.getFoldersByName('01 Convenzioni'); if (prima.hasNext()) prima.next().setName(CARTELLE[1]);
  CARTELLE.forEach(function (n) { cartella_(radice, n); });
  ['Modificabili', 'Definitivi'].forEach(function (n) { cartella_(cartella_(radice, CARTELLE[1]), n); });
  cartella_(cartella_(radice, '00 Modulistica'), 'Modelli del sito');

  var ris = cartella_(radice, '03 Riservato'), gia = ris.getFilesByName('Registro FSL'), ss;
  if (gia.hasNext()) ss = SpreadsheetApp.openById(gia.next().getId());
  else { ss = SpreadsheetApp.create('Registro FSL'); DriveApp.getFileById(ss.getId()).moveTo(ris); }
  P.setProperty('REGISTRO_ID', ss.getId());
  Object.keys(FSL.TABELLE).forEach(function (t) {
    var f = ss.getSheetByName(t) || ss.insertSheet(t), attese = FSL.TABELLE[t];
    var testa = f.getLastColumn() ? f.getRange(1, 1, 1, f.getLastColumn()).getDisplayValues()[0] : [];
    var mancano = attese.filter(function (c) { return testa.indexOf(c) < 0; });
    if (f.getMaxColumns() < testa.length + mancano.length) f.insertColumnsAfter(f.getMaxColumns(), testa.length + mancano.length - f.getMaxColumns());
    f.getRange(1, 1, f.getMaxRows(), f.getMaxColumns()).setNumberFormat('@');
    if (mancano.length) f.getRange(1, testa.length + 1, 1, mancano.length).setValues([mancano]);
    f.setFrozenRows(1);
  });
  var primo = ss.getSheets()[0];
  if (!FSL.TABELLE[primo.getName()] && primo.getLastRow() === 0) ss.deleteSheet(primo);
  var io = Session.getEffectiveUser().getEmail().toLowerCase(), u = ss.getSheetByName('utenti');
  if (u.getLastRow() < 2) u.appendRow([io, io.split('@')[0], 'gruppo']);

  // Ogni notte controlla se ci sono quinte da archiviare: così il 31 luglio non dipende da nessuno.
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'archiviaDiNotte'; }))
    ScriptApp.newTrigger('archiviaDiNotte').timeBased().everyDays(1).atHour(3).create();

  // Aprirne uno serve anche a far chiedere ora l'autorizzazione ai documenti.
  MODELLI.forEach(function (m) { var f = modello_(m); if (f) DocumentApp.openById(f.getId()); else console.warn('Manca il documento Google "' + m + '" in 00 Modulistica/Modelli del sito'); });
  console.log('Pronto. Cartella: ' + radice.getUrl() + '\nRegistro: ' + ss.getUrl());
}
function cartella_(dentro, nome) { var f = dentro.getFoldersByName(nome); return f.hasNext() ? f.next() : dentro.createFolder(nome); }
function percorso_(nomi) { return nomi.reduce(cartella_, DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('RADICE_ID'))); }

/* ---------- richieste dal sito ---------- */
function doGet() { return ContentService.createTextOutput('Gestionale FSL attivo.'); }
function doPost(e) {
  var r;
  try { r = { ok: true, dati: rispondi_(JSON.parse(e.postData.contents)) }; }
  catch (x) {
    if (!x.perUtente) console.error(x && x.stack || x);
    r = { ok: false, errore: x.perUtente ? x.message : 'Errore del servizio: ricarica la pagina. Se si ripete, avvisa il referente FSL.', esci: !!x.esci };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function no_(msg, esci) { var e = new Error(msg); e.perUtente = true; e.esci = esci; throw e; }

function rispondi_(q) {
  if (q.op === 'codice') return mandaCodice_(String(q.email || '').trim().toLowerCase());
  if (q.op === 'entra') return entra_(String(q.email || '').trim().toLowerCase(), String(q.codice || ''));
  if (q.op === 'passaggioMetti') return passaggioMetti_(q.d || {});
  var email = chiE_(q.gettone);
  if (q.op === 'passaggioApri' || q.op === 'passaggioPrendi') {
    if (utente_(leggi_(['utenti']).db, email).ruolo === 'consulta') no_('Il tuo profilo non permette questa operazione.');
    return q.op === 'passaggioApri' ? passaggioApri_(email) : passaggioPrendi_(email);
  }
  var L = LockService.getScriptLock();
  if (!L.tryLock(25000)) no_('Il servizio è occupato: riprova tra qualche secondo. Nulla è stato modificato.');
  try {
    var stato = leggi_(), u = utente_(stato.db, email), r = FSL.esegui(stato.db, u, q.op, q.d, contesto_());
    if (FSL.SOLA_LETTURA.indexOf(q.op) < 0) {
      scrivi_(stato);
      try { (r.testi || []).forEach(function (x) { sostituisci_(x.id, x.da, x.a); }); }
      catch (x) { console.error(x && x.stack || x); r.avviso = (r.avviso ? r.avviso + ' ' : '') + 'Dati salvati, ma controlla il protocollo della convenzione nei documenti dei progetti: non si è aggiornato da solo.'; }
      (r.cestina || []).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (x) { console.error(x && x.stack || x); } });
      // Il foglio di classe è una copia: se non si aggiorna, i dati nel Registro sono comunque salvi.
      try { (r.fogli || []).forEach(function (k) { foglioClasse_(stato.db, k); }); (r.sposta || []).forEach(function (k) { spostaClasse_(stato.db, k); }); scrivi_(stato); }
      catch (x) { console.error(x && x.stack || x); r.avviso = (r.avviso ? r.avviso + ' ' : '') + 'Dati salvati, ma la cartella della classe nel Drive non si è aggiornata: si riproverà più tardi.'; }
    }
    ['fogli', 'sposta', 'testi', 'cestina'].forEach(function (k) { delete r[k]; });
    return r;
  } finally { L.releaseLock(); }
}
function utente_(db, email) { return cercaUtente_(db, email) || no_('Non sei più tra gli utenti abilitati.', true); }
// Vale prima la scheda "utenti"; chi non c'è, se è nel gruppo mail dei docenti, entra con il ruolo docente.
function cercaUtente_(db, email) {
  return db.utenti.find(function (x) { return x.email.trim().toLowerCase() === email; }) ||
    (nelGruppo_(email) ? { email: email, nome: nomeDa_(email), ruolo: 'docente' } : null);
}

/* ---------- accesso di tutti i docenti: spento finché qualcuno non esegue apriAiDocenti() ---------- */
var GRUPPO = 'docenti@' + DOMINIO;
function apriAiDocenti() {
  if (!provaGruppo()) throw new Error('Il gruppo non si può leggere: accesso non aperto.');
  PropertiesService.getScriptProperties().setProperty('GRUPPO_DOCENTI', GRUPPO); console.log('Ora possono entrare tutti i membri di ' + GRUPPO + '.');
}
function chiudiAiDocenti() { PropertiesService.getScriptProperties().deleteProperty('GRUPPO_DOCENTI'); console.log('Entra solo chi è nella scheda utenti.'); }
// Controlla soltanto: non cambia chi può entrare.
function provaGruppo() {
  try {
    var g = GroupsApp.getGroupByEmail(GRUPPO), n = g.getUsers().length, sotto = g.getGroups().length;
    console.log('FUNZIONA. Il gruppo ' + GRUPPO + ' si legge: ' + n + ' membri diretti, ' + sotto + ' gruppi al suo interno.');
    return true;
  } catch (x) { console.log('NON FUNZIONA. Questo account non può leggere i membri di ' + GRUPPO + ': ' + x.message); return false; }
}
// L'esito vale sei ore: chi esce dal gruppo perde l'accesso al massimo dopo quel tempo.
function nelGruppo_(email) {
  var ind = PropertiesService.getScriptProperties().getProperty('GRUPPO_DOCENTI'); if (!ind) return false;
  var C = CacheService.getScriptCache(), k = 'g:' + ind + ':' + email, v = C.get(k);
  if (v) return v === 'si';
  try {
    var g = GroupsApp.getGroupByEmail(ind);
    // hasUser guarda solo i membri diretti, quindi si controllano anche i gruppi contenuti nel gruppo.
    var ok = g.hasUser(email) || g.getGroups().some(function (s) { return s.hasUser(email); });
    C.put(k, ok ? 'si' : 'no', ok ? 21600 : 600);
    return ok;
  } catch (x) { console.error('Gruppo docenti non leggibile: ' + x); return false; }
}
// Gli indirizzi della scuola sono cognome.nome, o cognome.nome.secondonome.
function nomeDa_(email) {
  var p = email.split('@')[0].split('.');
  return p.slice(1).concat(p[0]).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join(' ');
}

/* ---------- accesso: codice via e-mail, poi un gettone firmato ---------- */
function mandaCodice_(email) {
  if (email.slice(email.indexOf('@') + 1) !== DOMINIO) no_('Usa la tua e-mail @' + DOMINIO + '.');
  var C = CacheService.getScriptCache(), n = +(C.get('n:' + email) || 0);
  if (n >= 3) no_('Hai già chiesto tre codici: aspetta dieci minuti.');
  C.put('n:' + email, String(n + 1), 600);
  // La risposta è la stessa anche per chi non è abilitato: il sito non rivela l'elenco degli utenti.
  if (cercaUtente_(leggi_(['utenti']).db, email)) {
    var h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + segreto_()), v = 0;
    for (var i = 0; i < 6; i++) v = (v * 256 + (h[i] & 255)) % 1000000;
    var cod = ('000000' + v).slice(-6);
    C.put('c:' + email, cod, 600); C.remove('t:' + email);
    MailApp.sendEmail({ to: email, name: 'Gestionale FSL', subject: 'Codice di accesso FSL: ' + cod, body: 'Il tuo codice per entrare nel gestionale FSL è ' + cod + '.\nVale dieci minuti. Se non l’hai chiesto tu, ignora questa e-mail.' });
  }
  return {};
}
function entra_(email, codice) {
  var L = LockService.getScriptLock(); if (!L.tryLock(20000)) no_('Il servizio è occupato: riprova.');
  try {
    var C = CacheService.getScriptCache(), t = +(C.get('t:' + email) || 0), vero = C.get('c:' + email);
    if (t >= 5) no_('Troppi tentativi: chiedi un nuovo codice.');
    if (!vero || vero !== codice) { C.put('t:' + email, String(t + 1), 600); no_('Codice sbagliato o scaduto.'); }
    C.remove('c:' + email);
  } finally { L.releaseLock(); }
  var corpo = Utilities.base64EncodeWebSafe(JSON.stringify({ e: email, s: Date.now() + GIORNI_ACCESSO * 864e5 }));
  return { gettone: corpo + '.' + firma_(corpo) };
}
function chiE_(g) {
  var p = String(g || '').split('.');
  if (p.length !== 2 || firma_(p[0]) !== p[1]) no_('Accesso scaduto: entra di nuovo.', true);
  var d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString());
  if (d.s < Date.now()) no_('Accesso scaduto: entra di nuovo.', true);
  return d.e;
}
function segreto_() { return PropertiesService.getScriptProperties().getProperty('SEGRETO') || no_('Il servizio non è ancora configurato.'); }
function firma_(t) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(t, segreto_())); }

/* ---------- Registro FSL: una scheda per tabella, tutto come testo ---------- */
function leggi_(solo) {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('REGISTRO_ID')), s = { ss: ss, db: {}, testa: {}, righe: {}, prima: {} };
  (solo || Object.keys(FSL.TABELLE)).forEach(function (t) {
    var v = ss.getSheetByName(t).getDataRange().getDisplayValues(), testa = v[0];
    FSL.TABELLE[t].forEach(function (c) { if (testa.indexOf(c) < 0) throw new Error('Nel Registro manca la colonna ' + c + ' in ' + t + ': eseguire prepara()'); });
    s.testa[t] = testa; s.db[t] = []; s.righe[t] = []; s.prima[t] = [];
    v.slice(1).forEach(function (r, i) {
      if (r.join('') === '') return;
      var o = {};
      testa.forEach(function (c, j) { if (c) o[c] = data_(r[j]); });
      s.db[t].push(o); s.righe[t].push(i + 2); s.prima[t].push({ o: o, testo: JSON.stringify(riga_(testa, o)) });
    });
  });
  return s;
}
// Una data riscritta a mano nel foglio come 28/12/2026 torna nel formato usato dal gestionale.
function data_(x) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(x); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : x; }
function riga_(testa, o) { return testa.map(function (c) { return o[c] == null ? '' : String(o[c]); }); }
// Scrive solo le righe cambiate, aggiunge le nuove e toglie quelle eliminate.
function scrivi_(s) {
  Object.keys(FSL.TABELLE).forEach(function (t) {
    var f = s.ss.getSheetByName(t), testa = s.testa[t], via = [], nuove = [], restano = [], righe = [];
    s.prima[t].forEach(function (p, i) {
      if (s.db[t].indexOf(p.o) < 0) { via.push(s.righe[t][i]); return; }
      var r = riga_(testa, p.o), testo = JSON.stringify(r);
      if (testo !== p.testo) { testo_(f.getRange(s.righe[t][i], 1, 1, testa.length), [r]); p.testo = testo; }
      restano.push(p); righe.push(s.righe[t][i]);
    });
    s.db[t].forEach(function (o) { if (!restano.some(function (p) { return p.o === o; })) nuove.push(o); });
    if (nuove.length) {
      var da = f.getLastRow() + 1, val = nuove.map(function (o) { return riga_(testa, o); });
      if (f.getMaxRows() < da + val.length) f.insertRowsAfter(f.getMaxRows(), val.length + 50);
      testo_(f.getRange(da, 1, val.length, testa.length), val);
      nuove.forEach(function (o, i) { restano.push({ o: o, testo: JSON.stringify(val[i]) }); righe.push(da + i); });
    }
    via.sort(function (a, b) { return b - a; }).forEach(function (n) { f.deleteRow(n); righe = righe.map(function (x) { return x > n ? x - 1 : x; }); });
    s.prima[t] = restano; s.righe[t] = righe;
  });
  SpreadsheetApp.flush();
}
function testo_(r, v) { r.setNumberFormat('@').setValues(v); }

/* ---------- file ---------- */
function contesto_() {
  return {
    oggi: Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd'),
    id: function () { return Utilities.getUuid().slice(0, 13); },
    archivia: function (f) { return { id: percorso_(f.cartelle).createFile(blob_(f)).getId() }; },
    leggi: function (id) { return Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()); },
    creaDoc: creaDoc_,
    testo: function (id) { return DocumentApp.openById(id).getBody().getText(); },
    pdf: function (id) { return Utilities.base64Encode(DriveApp.getFileById(id).getAs('application/pdf').getBytes()); },
    copiaPdf: function (f) { return percorso_(f.cartelle).createFile(DriveApp.getFileById(f.docId).getAs('application/pdf').setName(f.nome)).getId(); },
    condividi: function (id, email) { condividi_(DriveApp.getFileById(id), email); return 'https://docs.google.com/document/d/' + id + '/edit?authuser=' + encodeURIComponent(email); },
    rinominaCartella: function (dentro, da, a) { var f = cerca_(dentro.concat(da)); if (f) f.setName(a); },
    // Il Drive FSL è chiuso all'esterno: la copia pubblica sta in una cartella del Mio Drive di chi ha pubblicato lo script.
    pubblica: function (f) {
      var file = cartella_(DriveApp.getRootFolder(), RADICE ? 'FSL progetti formativi pubblici' : 'FSL prova progetti pubblici').createFile(DriveApp.getFileById(f.id).getBlob().setName(f.nome));
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
      catch (x) { console.warn('Link pubblico rifiutato: ' + x); file.setTrashed(true); return null; }
      return { id: file.getId(), url: 'https://drive.google.com/file/d/' + file.getId() + '/view' };
    },
    // Prima si chiude la condivisione: un file solo cestinato resterebbe leggibile a chi ha il link.
    ritira: function (id) { var f = DriveApp.getFileById(id); f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW); f.setTrashed(true); }
  };
}
function blob_(f) { return Utilities.newBlob(Utilities.base64Decode(f.b64), 'application/pdf', f.nome); }

/* ---------- documenti Google: copia del modello con i segnaposto riempiti ---------- */
function modello_(nome) {
  var f = percorso_(['00 Modulistica', 'Modelli del sito']).getFilesByName(nome);
  while (f.hasNext()) { var x = f.next(); if (x.getMimeType() === 'application/vnd.google-apps.document') return x; }
  return null;
}
function creaDoc_(d) {
  var m = modello_(d.modello) || no_('Manca il modello “' + d.modello + '” nella cartella 00 Modulistica / Modelli del sito: avvisa il gruppo FSL.');
  var f = m.makeCopy(d.nome, percorso_(d.cartelle));
  try {
    var doc = DocumentApp.openById(f.getId()), corpo = doc.getBody(), fatti = {};
    // {{nome}} vuoto diventa una riga da compilare; {{-nome}} vuoto resta vuoto.
    (corpo.getText().match(/\{\{-?\w+\}\}/g) || []).forEach(function (s) {
      if (fatti[s]) return; fatti[s] = true;
      var v = d.dati[s.replace(/[{}-]/g, '')], vuoto = s[2] === '-' ? '' : '____________________';
      corpo.replaceText(perRicerca_(s), pulito_(v) || vuoto);
    });
    doc.saveAndClose();
    condividi_(f, d.email);
  } catch (x) { f.setTrashed(true); throw x; }
  return f.getId();
}
function sostituisci_(id, da, a) { var doc = DocumentApp.openById(id); doc.getBody().replaceText(perRicerca_(da), pulito_(a)); doc.saveAndClose(); }
function perRicerca_(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// Nel testo nuovo $ e \ avrebbero un significato speciale, e le graffe sembrerebbero un segnaposto.
function pulito_(v) { return String(v == null ? '' : v).replace(/[$\\{}]/g, '').trim(); }
// Google avvisa per e-mail chi riceve l'accesso: succede una sola volta per documento.
function condividi_(f, email) {
  email = email.trim().toLowerCase();
  if (email === Session.getEffectiveUser().getEmail().toLowerCase()) return;
  if (!f.getEditors().some(function (x) { return x.getEmail().toLowerCase() === email; })) f.addEditor(email);
}

/* ---------- foglio ore di classe in "02 Classi": copia di sola lettura del Registro ---------- */
function foglioClasse_(db, classeId) {
  var k = db.classi.find(function (x) { return x.id === classeId; }); if (!k) return;
  var nome = 'Ore FSL ' + k.nome + ' ' + FSL.asCartella(k.as), ss = null;
  if (k.foglioId) try { if (!DriveApp.getFileById(k.foglioId).isTrashed()) ss = SpreadsheetApp.openById(k.foglioId); } catch (x) { /* eliminato: si ricrea */ }
  if (!ss) {
    ss = SpreadsheetApp.create(nome); k.foglioId = ss.getId();
    DriveApp.getFileById(k.foglioId).moveTo(percorso_([k.archiviata ? '04 Archivio' : '02 Classi', FSL.asCartella(k.as), k.nome]));
  }
  var f = ss.getSheets()[0], t = FSL.tabellaClasse(db, classeId), nota = [['Aggiornato dal gestionale FSL il ' + Utilities.formatDate(new Date(), 'Europe/Rome', 'dd/MM/yyyy HH:mm') + '. Le modifiche fatte qui si perdono: correggi dal sito.']];
  f.clear();
  f.getRange(1, 1).setValue(nota[0][0]);
  f.getRange(2, 1, t.length, 2).setNumberFormat('@');
  f.getRange(2, 1, t.length, t[0].length).setValues(t);
  f.getRange(2, 1, 1, t[0].length).setFontWeight('bold').setWrap(true);
  f.setFrozenRows(2);
}

/* ---------- archivio delle quinte ---------- */
function archiviaDiNotte() {
  var L = LockService.getScriptLock(); L.waitLock(120000);
  try {
    var s = leggi_(); FSL.archiviaQuinte(s.db, contesto_().oggi); scrivi_(s);
    // Riguarda tutte le archiviate: recupera anche gli spostamenti non riusciti.
    s.db.classi.forEach(function (k) { if (k.archiviata) spostaClasse_(s.db, k.id); });
    // Fogli ore ancora da creare dopo un'importazione: quelli che non entrano in quattro minuti si fanno la notte dopo.
    var fine = Date.now() + 240000;
    s.db.classi.forEach(function (k) { if (!k.archiviata && !k.foglioId && Date.now() < fine) foglioClasse_(s.db, k.id); });
    scrivi_(s);
  } finally { L.releaseLock(); }
}
// Sposta la cartella della classe tra "02 Classi" e "04 Archivio", secondo lo stato nel Registro.
function spostaClasse_(db, classeId) {
  var k = db.classi.find(function (x) { return x.id === classeId; }), as = FSL.asCartella(k.as);
  var da = cerca_([k.archiviata ? '02 Classi' : '04 Archivio', as, k.nome]); if (!da) return;
  var a = percorso_([k.archiviata ? '04 Archivio' : '02 Classi', as]), gia = a.getFoldersByName(k.nome);
  if (!gia.hasNext()) { da.moveTo(a); return; }
  var dest = gia.next(), f = da.getFiles();
  while (f.hasNext()) f.next().moveTo(dest);
  if (!da.getFiles().hasNext() && !da.getFolders().hasNext()) da.setTrashed(true);
}
function cerca_(nomi) {
  return nomi.reduce(function (d, n) { var f = d && d.getFoldersByName(n); return f && f.hasNext() ? f.next() : null; }, percorso_([]));
}

/* ---------- elenchi da Classroom ----------
   Li legge una seconda applicazione (cartella apps-script-classroom) con l'account del docente che la apre. Qui arrivano
   con un codice usa e getta, restano dieci minuti nella memoria temporanea e li può ritirare solo chi ha chiesto il codice. */
function passaggioApri_(email) {
  var p = Utilities.getUuid(); CacheService.getScriptCache().put('p:' + p, email, 1800);
  return { passaggio: p };
}
function passaggioMetti_(d) {
  var C = CacheService.getScriptCache(), p = String(d.passaggio || ''), email = /^[\w-]{36}$/.test(p) && C.get('p:' + p);
  if (!email) no_('Il collegamento è scaduto: torna al gestionale e premi di nuovo “Prendi da Classroom”.');
  var corsi = (Array.isArray(d.corsi) ? d.corsi : []).slice(0, 40).map(function (c) {
    return { nome: String(c.nome || '').slice(0, 120), sezione: String(c.sezione || '').slice(0, 60), studenti: (c.studenti || []).slice(0, 400).map(function (s) { return { cognome: String(s.cognome || '').slice(0, 60), nome: String(s.nome || '').slice(0, 60) }; }) };
  });
  var t = Utilities.base64Encode(Utilities.newBlob(JSON.stringify(corsi)).getBytes());
  if (!corsi.length) no_('Scegli almeno un corso.');
  if (t.length > 95000) no_('Troppi studenti in una volta: scegli meno corsi.');
  C.put('d:' + email, t, 600); C.remove('p:' + p);
  return {};
}
function passaggioPrendi_(email) {
  var C = CacheService.getScriptCache(), t = C.get('d:' + email);
  if (!t) no_('Non è arrivato nessun elenco da Classroom, oppure è scaduto: ripeti l’operazione.');
  C.remove('d:' + email);
  return { corsi: JSON.parse(Utilities.newBlob(Utilities.base64Decode(t)).getDataAsString('UTF-8')) };
}

/* ---------- promemoria scadenze: spento finché qualcuno non esegue attivaAvvisi() ---------- */
function attivaAvvisi() { fermaAvvisi(); ScriptApp.newTrigger('avvisaScadenze').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create(); }
function fermaAvvisi() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'avvisaScadenze') ScriptApp.deleteTrigger(t); }); }
function avvisaScadenze() {
  var db = leggi_().db, oggi = contesto_().oggi, limite = FSL.piu(oggi, 60);
  var l = db.convenzioni.filter(function (c) { return c.stato === 'completa' && FSL.attiva(c, oggi) && c.fine <= limite && !db.convenzioni.some(function (x) { return x.rinnovoDi === c.id && FSL.attiva(x, oggi); }); });
  var a = db.utenti.filter(function (u) { return u.ruolo === 'gruppo'; }).map(function (u) { return u.email; });
  if (l.length && a.length) MailApp.sendEmail({ to: a.join(','), name: 'Gestionale FSL', subject: 'FSL: ' + l.length + ' convenzioni in scadenza', body: l.map(function (c) { return c.ente + ': scade il ' + FSL.it(c.fine) + ' (' + c.codice + ')'; }).join('\n') + '\n\nServe una proroga o un rinnovo.' });
}
