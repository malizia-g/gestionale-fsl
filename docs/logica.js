/* Regole del gestionale FSL.
   Lo stesso file gira nel sito (dati di prova) e nello script (Logica.gs): si modifica solo docs/logica.js,
   poi "node test/copia.js" lo ricopia in apps-script/Logica.gs. Niente browser e niente Google qui dentro. */
var FSL = (function () {
  var TABELLE = {
    convenzioni: ['id', 'codice', 'ente', 'tipo', 'inizio', 'fine', 'stato', 'prot', 'protData', 'file', 'fileId', 'tutor', 'autore', 'rinnovoDi', 'disattiva',
      'sede', 'cf', 'ateco', 'merc', 'rapp', 'ruolo', 'natoA', 'natoIl', 'cfRapp', 'progetto', 'rev', 'docId'],
    progetti: ['id', 'convId', 'codice', 'titolo', 'modo', 'classi', 'as', 'studId', 'studenti', 'ore', 'inizio', 'fine', 'tutor', 'autore', 'tutorEst', 'mailEst', 'luogo',
      'stato', 'prot', 'protData', 'file', 'fileId', 'link', 'pubId', 'concluso', 'rev', 'docId', 'copiaId'],
    classi: ['id', 'nome', 'as', 'minimo', 'foglioId', 'archiviata', 'ripristinata'],
    studenti: ['id', 'cognome', 'nome', 'orePrec'],
    iscrizioni: ['id', 'studId', 'classeId', 'bocciato'],
    ore: ['id', 'progId', 'studId', 'ore'],
    utenti: ['email', 'nome', 'ruolo'],
    repertorio: ['as', 'ente'],
    storico: ['id', 'data', 'convId', 'chi', 'testo']
  };
  // Per ora solo la procedura di classe. Con false si riaccendono i progetti individuali (vanno aggiunti modello e scelta nel sito).
  var SOLO_CLASSE = true;
  var SOLA_LETTURA = ['stato', 'file', 'doc', 'tabella'];
  var RUOLI = ['docente', 'gruppo', 'segreteria', 'consulta'];
  var DATI_ENTE = ['sede', 'cf', 'ateco', 'merc', 'rapp', 'ruolo', 'natoA', 'natoIl', 'cfRapp', 'progetto'];
  // Nel Drive ogni convenzione ha due cartelle con lo stesso codice: una con i documenti Google, una con i PDF definitivi.
  var MODIFICABILI = ['01 Convenzioni e progetti', 'Modificabili'], DEFINITIVI = ['01 Convenzioni e progetti', 'Definitivi'];
  var DATI_PERSONALI = ['natoA', 'natoIl', 'cfRapp'];

  function no(msg) { var e = new Error(msg); e.perUtente = true; throw e; }
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  // Toglie i caratteri di controllo e quelli che un foglio di calcolo leggerebbe come formula.
  function pulisci(s, max) {
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().replace(/^[=+@'\-\s]+/, '').slice(0, max || 200);
  }
  function eData(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }
  function data(s, nome) { if (!eData(s)) no('Controlla la data: ' + nome + '.'); return s; }
  function it(s) { return s ? s.split('-').reverse().join('/') : ''; }
  function piu(s, giorni) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + giorni); return d.toISOString().slice(0, 10); }
  // Anno scolastico che contiene una data: dal 1 settembre al 31 agosto.
  function annoScolastico(s) { var y = +s.slice(0, 4) - (+s.slice(5, 7) < 9 ? 1 : 0); return y + '/' + (y + 1); }
  function asCartella(as) { return as.slice(0, 4) + '-' + as.slice(7); }
  function perFile(s, max) { return norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, max || 40); }
  function numero(v, min, max, nome) {
    var n = Number(String(v == null ? '' : v).replace(',', '.'));
    if (String(v == null ? '' : v).trim() === '' || !isFinite(n) || n < min || n > max) no(nome + ': serve un numero tra ' + min + ' e ' + max + '.');
    return Math.round(n * 4) / 4;
  }
  function lista(s) { return String(s || '').split(',').filter(Boolean); }

  function attiva(c, oggi) { return !c.disattiva && c.fine >= oggi; }
  function trova(tab, id, cosa) { return tab.find(function (x) { return x.id === id; }) || no(cosa + ' non c’è più: ricarica la pagina.'); }
  function stessaRev(x, d) { if (String(d.rev) !== String(x.rev)) no('Nel frattempo un’altra persona ha modificato questa scheda. Ricarica la pagina e riprova.'); }
  function tocca(x) { x.rev = String((+x.rev || 0) + 1); }

  function mio(x, u) { return x.autore === u.email; }
  function staff(u) { return u.ruolo === 'gruppo' || u.ruolo === 'segreteria'; }
  function puo(x, u) { return u.ruolo === 'gruppo' || (u.ruolo === 'docente' && mio(x, u)); }
  function puoCaricare(x, u) { return staff(u) || (u.ruolo === 'docente' && mio(x, u)); }
  function vedeProgetto(p, u) { return p.modo === 'classe' || u.ruolo !== 'docente' && u.ruolo !== 'consulta' || mio(p, u); }
  function vedeClasse(db, id, u) {
    return staff(u) || u.ruolo === 'docente' && db.progetti.some(function (p) { return mio(p, u) && p.modo === 'classe' && lista(p.classi).indexOf(id) >= 0; });
  }
  function serve(ok, msg) { if (!ok) no(msg || 'Il tuo profilo non permette questa operazione.'); }

  function codiceConv(db, ente, inizio, id) {
    var base = (perFile(ente, 32).toUpperCase() || 'ENTE') + '_' + inizio.slice(0, 4), c = base, i = 2;
    while (db.convenzioni.some(function (x) { return x.id !== id && x.codice === c; })) c = base + '_' + i++;
    return c;
  }
  function codiceProg(db, convId) {
    var max = 0;
    db.progetti.forEach(function (p) { if (p.convId === convId) max = Math.max(max, +p.codice.slice(2) || 0); });
    return 'PF' + String(max + 1).padStart(2, '0');
  }
  function protocollo(db, d, oggi) {
    var m = /^\s*(\d{1,7})(\/[UuEe])?\s*$/.exec(d.prot || '');
    if (!m) no('Il protocollo va scritto così: 0001234/U.');
    data(d.protData, 'data del protocollo');
    if (d.protData > oggi) no('La data del protocollo non può essere futura.');
    var p = m[1].padStart(7, '0') + (m[2] || '').toUpperCase(), n = +m[1], anno = d.protData.slice(0, 4);
    db.convenzioni.concat(db.progetti).forEach(function (x) {
      if (x.prot && parseInt(x.prot, 10) === n && x.protData.slice(0, 4) === anno) no('Il protocollo ' + p + ' è già usato per “' + (x.ente || x.titolo) + '”.');
    });
    return p;
  }
  // Riconosce il tipo dal contenuto, non dal nome del file.
  function controllaPdf(f) {
    if (!f || !f.b64) no('Scegli il file da caricare.');
    if (f.b64.length > 14e6) no('Il file supera i 10 MB: riduci la scansione e riprova.');
    if (f.b64.slice(0, 5) !== 'JVBER') no('Il definitivo deve essere un PDF.' + (/\.p7m$/i.test(f.nome || '') ? ' Per la firma digitale scegli il formato PDF (PAdES) invece di .p7m.' : ''));
  }

  /* I documenti Google nascono dal modello: qui si decide quale e con quali dati. */
  function prot(c) { return 'Prot. ' + (c.prot || '[numero]') + ' del ' + (it(c.protData) || '[data]'); }
  function docConv(c) {
    return { modello: c.tipo === 'ext' ? 'convenzione-ministero' : 'convenzione-istituto', cartelle: MODIFICABILI.concat(c.codice), nome: 'Convenzione_' + c.codice,
      dati: Object.assign({}, c, { natoIl: it(c.natoIl), inizio: it(c.inizio), fine: it(c.fine),
        // “In qualità di” serve solo se firma qualcuno che non è il legale rappresentante.
        qualita: c.ruolo && !/legale rappresentante/i.test(c.ruolo) ? ', in qualità di ' + c.ruolo : '' }) };
  }
  // Righe ancora vuote nel documento da firmare. Luogo, data e firme restano fuori dal conto.
  function daCompletare(tipo, testo) {
    var m = tipo === 'conv' ? /^[\s\S]*?(?=SI CONVIENE QUANTO SEGUE)/.exec(testo) : /DESCRIZIONE DEL PROGETTO[\s\S]*?(?=CLASSI, CALENDARIO)/.exec(testo);
    var n = ((m ? m[0] : '').match(/_{10,}/g) || []).length;
    if (!n) return '';
    return tipo === 'conv' ? 'Nel documento ' + (n === 1 ? 'manca ancora un dato' : 'mancano ancora ' + n + ' dati') + ' dell’ente: completalo prima della firma.'
      : 'Nel documento ci sono ancora righe vuote in descrizione o attività: completalo prima della firma.';
  }
  function docProg(db, c, p) {
    var scuola = c.tipo === 'int', nomi = lista(p.classi).map(function (i) { return trova(db.classi, i, 'La classe').nome; }).join(', ');
    return { modello: 'progetto-classe', cartelle: MODIFICABILI.concat(c.codice), nome: 'Progetto_' + c.codice + '_' + p.codice + '_' + perFile(p.titolo),
      dati: Object.assign({}, c, p, { codice: c.codice, classi: nomi, prot: c.prot || '[numero]', protData: it(c.protData) || '[data]', pInizio: it(p.inizio), pFine: it(p.fine),
        opzA: scuola ? '☐' : '☒', opzB: scuola ? '☒' : '☐', luogoA: scuola ? '' : p.luogo || c.sede, luogoB: scuola ? p.luogo : '' }) };
  }

  /* ---------- elenchi incollati dal registro o letti da un CSV ---------- */
  function siglaClasse(s) {
    // “4E”, “4^E”, “Classe 4 E informatica”. Con lo spazio al massimo tre lettere, per non scambiare “1 Neri” per una classe.
    var m = /^(?:CLASSE\s+)?([1-5])(?:[ª°º^]?([A-Z]{1,4})|[^A-Z0-9]+([A-Z]{1,3}))(?![A-Z0-9])/.exec(String(s || '').toUpperCase().trim());
    return m ? m[1] + (m[2] || m[3]) : '';
  }
  // “ROSSI”, “rossi” e “rossi,” diventano “Rossi”; se maiuscole e minuscole ci sono già, si lasciano.
  function maiuscole(s) {
    s = String(s || '').replace(/[\s,;.]+$/, '');
    if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    return s.toLowerCase().replace(/(^|[\s'’-])(\S)/g, function (_, a, b) { return a + b.toUpperCase(); });
  }
  // Divide "Cognome Nome". Con più di due parole il punto di taglio è un'ipotesi: dubbio = da controllare.
  function dividiNome(s) {
    var p = pulisci(s, 120).split(/\s+/).filter(Boolean), k = 1, dubbio = p.length !== 2;
    function alto(x) { return x.length > 1 && x === x.toUpperCase() && x !== x.toLowerCase(); }
    if (p.length > 2) {
      var m = 0; while (m < p.length && alto(p[m])) m++;
      if (m && m < p.length && !p.slice(m).some(alto)) { k = m; dubbio = false; }
      else {
        while (k < p.length - 1 && /^(d|de|di|del|della|dello|dei|degli|da|dal|dalla|la|lo|le|li|el|al|ben|van|von|san|santa)$/i.test(p[k - 1])) k++;
        dubbio = k === 1 || p.length - k !== 1;
      }
    }
    return { cognome: maiuscole(p.slice(0, k).join(' ')), nome: maiuscole(p.slice(k).join(' ')), dubbio: dubbio };
  }
  // Stessa persona scritta in modo diverso: “Anna Rossi” e “Rossi Anna Maria”. Servono almeno due parole in comune e nessuna in contrasto.
  function simili(a, b) {
    a = norm(a).split(/[^a-z]+/).filter(Boolean); b = norm(b).split(/[^a-z]+/).filter(Boolean);
    var corto = a.length < b.length ? a : b, lungo = corto === a ? b : a;
    return corto.length > 1 && corto.every(function (x) { return lungo.indexOf(x) >= 0; });
  }
  function celle(testo) {
    var sep = testo.indexOf('\t') >= 0 ? '\t' : testo.indexOf(';') >= 0 ? ';' : ',', righe = [], r = [], c = '', dentro = false;
    for (var i = 0; i < testo.length; i++) {
      var x = testo[i];
      if (dentro) { if (x !== '"') c += x; else if (testo[i + 1] === '"') { c += x; i++; } else dentro = false; }
      else if (x === '"' && !c.trim()) { dentro = true; c = ''; }
      else if (x === sep) { r.push(c.trim()); c = ''; }
      else if (x === '\n') { r.push(c.trim()); righe.push(r); r = []; c = ''; }
      else if (x !== '\r') c += x;
    }
    r.push(c.trim()); righe.push(r);
    return righe;
  }
  function colonna(t) {
    var p = norm(t).split(/[^a-z]+/), ha = function (x) { return p.indexOf(x) >= 0; }, alunno = /alunn|student|nominativ|alliev/.test(norm(t));
    if (/genitor|padre|madre|tutor|docent|codice|matricola|data|nascita|mail/.test(norm(t))) return '';
    if (ha('cognome') && ha('nome')) return 'intero';
    if (ha('cognome')) return 'cognome';
    if (ha('nome')) return 'nome';
    return alunno ? 'intero' : ha('classe') ? 'classe' : ha('sezione') || ha('sez') ? 'sezione' : '';
  }
  // Riconosce le colonne dalle intestazioni; senza intestazioni le deduce. Il resto (date, codici fiscali, e-mail) non viene tenuto.
  function leggiElenco(testo, classe) {
    var col = null, corrente = siglaClasse(classe), fuori = [];
    celle(String(testo || '').replace(/^\ufeff/, '')).forEach(function (r) {
      var piene = r.filter(Boolean); if (!piene.length) return;
      var tipi = r.map(colonna), posto = function (t) { return tipi.indexOf(t); };
      if (posto('intero') >= 0 || posto('cognome') >= 0 && posto('nome') >= 0) { col = { intero: posto('intero'), cognome: posto('cognome'), nome: posto('nome'), classe: posto('classe'), sezione: posto('sezione') }; return; }
      if (piene.length === 1 && siglaClasse(piene[0])) { corrente = siglaClasse(piene[0]); return; }
      var cl = '', n;
      if (col) {
        cl = siglaClasse((r[col.classe] || '') + (r[col.sezione] || '')) || siglaClasse(r[col.classe]);
        n = col.cognome >= 0 && col.nome >= 0 ? { cognome: maiuscole(pulisci(r[col.cognome], 60)), nome: maiuscole(pulisci(r[col.nome], 60)), dubbio: false } : dividiNome(r[col.intero]);
      } else {
        var testi = piene.filter(function (x) {
          if (cl || piene.length < 2 || x.length > 11 || !siglaClasse(x)) return true;
          cl = siglaClasse(x); return false;
        }).map(function (x) { return x.replace(/^\d+[.)\s]+/, ''); }).filter(function (x) {
          return !/\d|@/.test(x) && x.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 1;
        });
        if (!testi.length) return;
        n = testi.length > 1 ? { cognome: maiuscole(pulisci(testi[0], 60)), nome: maiuscole(pulisci(testi[1], 60)), dubbio: false } : dividiNome(testi[0]);
      }
      if (!n.cognome && !n.nome) return;
      fuori.push({ classe: cl || corrente, cognome: n.cognome, nome: n.nome, dubbio: n.dubbio || !n.cognome || !n.nome });
    });
    return fuori;
  }

  // Le ore fatte in un anno concluso con la bocciatura restano scritte, ma non entrano nel totale del triennio.
  function conta(db, o) {
    var p = db.progetti.find(function (x) { return x.id === o.progId; }), cl = lista(p && p.classi);
    return !db.iscrizioni.some(function (i) { return i.studId === o.studId && i.bocciato && cl.indexOf(i.classeId) >= 0; });
  }
  function oreStudente(db, studId) {
    var s = db.studenti.find(function (x) { return x.id === studId; });
    return db.ore.reduce(function (t, o) { return o.studId === studId && conta(db, o) ? t + (+o.ore || 0) : t; }, +(s && s.orePrec) || 0);
  }
  function oreEscluse(db, studId) {
    return db.ore.reduce(function (t, o) { return o.studId === studId && !conta(db, o) ? t + (+o.ore || 0) : t; }, 0);
  }
  // Ore fatte con una certa classe, che contino o no: servono a mostrare che cosa cambia segnando un bocciato.
  function oreInClasse(db, studId, classeId) {
    return db.ore.reduce(function (t, o) {
      var p = db.progetti.find(function (x) { return x.id === o.progId; });
      return o.studId === studId && p && lista(p.classi).indexOf(classeId) >= 0 ? t + (+o.ore || 0) : t;
    }, 0);
  }
  function studentiDi(db, classeId) {
    var ids = db.iscrizioni.filter(function (i) { return i.classeId === classeId; }).map(function (i) { return i.studId; });
    return db.studenti.filter(function (s) { return ids.indexOf(s.id) >= 0; })
      .sort(function (a, b) { return (a.cognome + ' ' + a.nome).localeCompare(b.cognome + ' ' + b.nome, 'it'); });
  }

  // Le quinte vanno in archivio il 31 luglio, a esami finiti. Una classe ripristinata a mano resta aperta altri 30 giorni.
  function daArchiviare(k, oggi) {
    return k.nome[0] === '5' && !k.archiviata && oggi >= k.as.slice(5) + '-07-31' && (!k.ripristinata || piu(k.ripristinata, 30) <= oggi);
  }
  function archiviaQuinte(db, oggi) {
    var l = db.classi.filter(function (k) { return daArchiviare(k, oggi); });
    l.forEach(function (k) { k.archiviata = oggi; k.ripristinata = ''; });
    return l.map(function (k) { return k.id; });
  }
  function aperta(k) { if (k.archiviata) no('La ' + k.nome + ' ' + k.as + ' è in archivio: prima va ripristinata dal gruppo FSL.'); return k; }

  // Quello che ciascuno può vedere. Il sito riceve solo questo.
  function vista(db, u, oggi) {
    var progetti = db.progetti.filter(function (p) { return vedeProgetto(p, u); }).map(function (p) {
      var q = Object.assign({}, p, { classi: lista(p.classi), modifica: puo(p, u), carica: puoCaricare(p, u) }), s;
      if (p.modo === 'ind') { s = db.studenti.find(function (x) { return x.id === p.studId; }); q.stud = s ? s.cognome + ' ' + s.nome : ''; }
      q.oreInserite = db.ore.filter(function (o) { return o.progId === p.id; }).length;
      q.haDoc = !!p.docId;
      ['fileId', 'pubId', 'docId', 'copiaId'].forEach(function (k) { delete q[k]; });
      return q;
    });
    return {
      utente: { email: u.email, nome: u.nome, ruolo: u.ruolo }, oggi: oggi, as: annoScolastico(oggi),
      convenzioni: db.convenzioni.map(function (c) {
        var q = Object.assign({}, c, { attiva: attiva(c, oggi), modifica: puo(c, u), carica: puoCaricare(c, u), vedeFile: puoCaricare(c, u) });
        if (!puoCaricare(c, u)) DATI_PERSONALI.forEach(function (k) { delete q[k]; });
        q.haDoc = !!c.docId;
        delete q.fileId; delete q.docId;
        return q;
      }),
      progetti: progetti,
      classi: db.classi.map(function (k) {
        var q = Object.assign({}, k, { quanti: db.iscrizioni.filter(function (i) { return i.classeId === k.id; }).length });
        delete q.foglioId;
        if (vedeClasse(db, k.id, u)) q.studenti = studentiDi(db, k.id).map(function (s) {
          var i = db.iscrizioni.find(function (x) { return x.studId === s.id && x.classeId === k.id; });
          return { id: s.id, cognome: s.cognome, nome: s.nome, orePrec: +s.orePrec || 0, totale: oreStudente(db, s.id), escluse: oreEscluse(db, s.id), oreClasse: oreInClasse(db, s.id, k.id), bocciato: !!i.bocciato };
        });
        return q;
      }),
      ore: db.ore.filter(function (o) { return progetti.some(function (p) { return p.id === o.progId && (staff(u) || p.modifica); }); }),
      repertorio: db.repertorio,
      storico: db.storico
    };
  }

  function esegui(db, u, op, d, ctx) {
    d = d || {};
    var oggi = ctx.oggi, c, p, k, avviso = '', esito = {};
    var FERMO = 'Dati salvati. Il documento nel Drive non cambia da solo: correggilo lì, oppure usa “Ricrea il documento”.';
    // esito.testi ed esito.cestina si applicano ai file del Drive dopo aver salvato il Registro.
    function creaDoc(x, d) { d.email = u.email; if (x.docId) (esito.cestina = esito.cestina || []).push(x.docId); x.docId = ctx.creaDoc(d); }
    function cambiaTesto(da, a) {
      esito.testi = db.progetti.filter(function (x) { return x.convId === c.id && x.stato === 'corso' && x.docId; }).map(function (x) { return { id: x.docId, da: da, a: a }; });
    }
    function log(convId, testo) { db.storico.push({ id: ctx.id(), data: oggi, convId: convId, chi: u.nome, testo: testo }); }
    if (RUOLI.indexOf(u.ruolo) < 0) no('Il tuo profilo non è configurato: chiedi al referente FSL.');
    if (SOLA_LETTURA.indexOf(op) < 0) serve(u.ruolo !== 'consulta');

    var OP = {
      stato: function () {},

      convSalva: function () {
        var nuova = !d.id, da = d.rinnovoDi && trova(db.convenzioni, d.rinnovoDi, 'La convenzione da rinnovare');
        serve(u.ruolo === 'docente' || u.ruolo === 'gruppo');
        if (nuova) c = { id: ctx.id(), stato: 'corso', autore: u.email, rinnovoDi: da ? da.id : '', disattiva: '', prot: '', protData: '', file: '', fileId: '', docId: '', rev: '0' };
        else { c = trova(db.convenzioni, d.id, 'La convenzione'); serve(puo(c, u)); stessaRev(c, d); if (c.stato !== 'corso') no('È già completa: riaprila prima di modificarla.'); }
        var ente = pulisci(d.ente, 90), tutor = pulisci(d.tutor, 80);
        if (!norm(ente)) no('Scrivi il nome dell’ente.');
        if (!tutor) no('Scrivi il tutor di progetto.');
        if (['ext', 'int', 'ente'].indexOf(d.tipo) < 0) no('Scegli il tipo di convenzione.');
        data(d.inizio, 'inizio'); data(d.fine, 'fine');
        if (d.fine <= d.inizio) no('La data di fine deve essere dopo la data di inizio.');
        if (d.fine < oggi) no('Con queste date la convenzione risulta già scaduta.');
        db.convenzioni.forEach(function (x) {
          if (x.id !== c.id && x.id !== c.rinnovoDi && attiva(x, oggi) && x.tipo === d.tipo && norm(x.ente) === norm(ente))
            no('Esiste già ' + x.codice + ', dello stesso tipo: ' + (x.stato === 'completa' ? 'è completa fino al ' + it(x.fine) : 'è in corso e la prepara ' + x.tutor) + '.');
        });
        DATI_ENTE.forEach(function (n) { c[n] = pulisci(d[n]); });
        if (c.natoIl) data(c.natoIl, 'nascita del rappresentante');
        c.ente = ente; c.tutor = tutor; c.tipo = d.tipo; c.inizio = d.inizio; c.fine = d.fine;
        var era = c.codice; c.codice = codiceConv(db, ente, d.inizio, c.id);
        if (era && era !== c.codice) { ctx.rinominaCartella(MODIFICABILI, era, c.codice); cambiaTesto(era, c.codice); }
        tocca(c);
        if (nuova) db.convenzioni.push(c);
        log(c.id, nuova ? (da ? 'Rinnovo di ' + da.codice + ' avviato' : 'Convenzione creata') : 'Dati modificati');
        var as = annoScolastico(oggi), rep = db.repertorio.filter(function (r) { return r.as === as; });
        if (rep.length && !rep.some(function (r) { return norm(r.ente) === norm(ente); })) avviso = ente + ' non è nel repertorio ' + as + ': senti il gruppo FSL prima di procedere.';
        if (c.docId) avviso = FERMO + (avviso ? ' ' + avviso : ''); else if (c.tipo !== 'ente') creaDoc(c, docConv(c));
        esito.id = c.id;
      },
      convElimina: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(puo(c, u)); stessaRev(c, d);
        if (c.stato !== 'corso') no('Una convenzione completa non si elimina: si disattiva.');
        if (db.progetti.some(function (x) { return x.convId === c.id; })) no('Ci sono progetti collegati: elimina prima quelli.');
        db.convenzioni.splice(db.convenzioni.indexOf(c), 1);
        if (c.docId) esito.cestina = [c.docId];
        log(c.id, 'Convenzione ' + c.codice + ' eliminata');
      },
      convCarica: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(puoCaricare(c, u)); stessaRev(c, d);
        if (c.stato !== 'corso') no('La convenzione è già completa.');
        if (!attiva(c, oggi)) no('La convenzione non è attiva.');
        controllaPdf(d.file);
        var pr = protocollo(db, d, oggi), nome = 'Convenzione_' + c.codice + '_prot-' + pr.replace('/', '-') + '.pdf', prima = prot(c);
        var f = ctx.archivia({ cartelle: DEFINITIVI.concat(c.codice), nome: nome, b64: d.file.b64 });
        c.stato = 'completa'; c.prot = pr; c.protData = d.protData; c.file = nome; c.fileId = f.id; tocca(c);
        cambiaTesto(prima, prot(c));
        log(c.id, 'Convenzione definitiva caricata, Prot. ' + pr);
        var v = c.rinnovoDi && db.convenzioni.find(function (x) { return x.id === c.rinnovoDi; });
        if (v && attiva(v, oggi) && c.inizio <= oggi) { v.disattiva = oggi; tocca(v); log(v.id, 'Sostituita da ' + c.codice); }
      },
      convRiapri: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(u.ruolo === 'gruppo'); stessaRev(c, d);
        if (c.stato !== 'completa') no('La convenzione è già in corso.');
        if (db.progetti.some(function (x) { return x.convId === c.id && x.stato === 'completa'; })) no('Ci sono progetti completi che riportano questo protocollo: riapri prima quelli.');
        log(c.id, 'Riaperta per correzione (era Prot. ' + c.prot + ')');
        var prima = prot(c);
        c.stato = 'corso'; c.prot = c.protData = c.file = c.fileId = ''; tocca(c);
        cambiaTesto(prima, prot(c));
      },
      convProroga: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(staff(u)); stessaRev(c, d);
        if (c.stato !== 'completa' || c.disattiva) no('Si proroga solo una convenzione completa e non disattivata.');
        data(d.fine, 'nuova scadenza');
        if (d.fine <= c.fine || d.fine < oggi) no('La nuova scadenza deve essere dopo quella attuale e non già passata.');
        var pr = protocollo(db, d, oggi);
        c.fine = d.fine; tocca(c); log(c.id, 'Prorogata fino al ' + it(d.fine) + ', Prot. ' + pr + ' del ' + it(d.protData));
      },
      convDisattiva: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(staff(u)); stessaRev(c, d);
        c.disattiva = oggi; tocca(c); log(c.id, 'Disattivata');
      },
      convRiattiva: function () {
        c = trova(db.convenzioni, d.id, 'La convenzione'); serve(staff(u)); stessaRev(c, d);
        if (c.fine < oggi) no('È scaduta: serve una proroga o un rinnovo.');
        if (db.convenzioni.some(function (x) { return x.id !== c.id && attiva(x, oggi) && x.tipo === c.tipo && norm(x.ente) === norm(c.ente); })) no('C’è già un’altra convenzione attiva dello stesso tipo con questo ente.');
        c.disattiva = ''; tocca(c); log(c.id, 'Riattivata');
      },

      progSalva: function () {
        var nuovo = !d.id;
        serve(u.ruolo === 'docente' || u.ruolo === 'gruppo');
        if (nuovo) p = { id: ctx.id(), convId: d.convId, stato: 'corso', autore: u.email, prot: '', protData: '', file: '', fileId: '', link: '', pubId: '', concluso: '', docId: '', copiaId: '', rev: '0' };
        else { p = trova(db.progetti, d.id, 'Il progetto'); serve(puo(p, u)); stessaRev(p, d); if (p.stato !== 'corso') no('È già completo: riaprilo prima di modificarlo.'); }
        c = trova(db.convenzioni, p.convId, 'La convenzione');
        if (!attiva(c, oggi)) no('La convenzione non è attiva: serve un rinnovo.');
        var titolo = pulisci(d.titolo, 120), tutor = pulisci(d.tutor, 80), ids = Array.isArray(d.classi) ? d.classi : [];
        if (!titolo) no('Scrivi il titolo.');
        if (!tutor) no('Scrivi il tutor di progetto.');
        if (d.modo !== 'classe' && d.modo !== 'ind') no('Scegli il modello.');
        if (d.modo === 'ind' && SOLO_CLASSE) no('Per ora il gestionale segue solo i progetti di classe.');
        if (!ids.length) no('Scegli almeno una classe.');
        if (d.modo === 'ind' && ids.length > 1) no('Un progetto individuale riguarda una sola classe.');
        var cl = ids.map(function (i) { return aperta(trova(db.classi, i, 'La classe')); });
        if (cl.some(function (x) { return x.as !== cl[0].as; })) no('Le classi devono essere dello stesso anno scolastico.');
        data(d.inizio, 'inizio'); data(d.fine, 'fine');
        if (d.fine < d.inizio) no('La fine è prima dell’inizio.');
        if (d.inizio < c.inizio || d.fine > c.fine) no('Le date devono stare dentro la validità della convenzione (' + it(c.inizio) + ' - ' + it(c.fine) + ').');
        if (annoScolastico(d.inizio) !== cl[0].as) no('Le classi scelte sono del ' + cl[0].as + ', ma il progetto inizia nel ' + annoScolastico(d.inizio) + '.');
        var mail = pulisci(d.mailEst, 120);
        if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) no('Controlla l’e-mail del tutor dell’ente.');
        p.ore = String(numero(d.ore, 1, 400, 'Ore totali'));
        p.studId = '';
        if (d.modo === 'ind') {
          var tr = studentiDi(db, ids[0]).filter(function (s) { return norm(s.cognome + ' ' + s.nome) === norm(d.stud) || norm(s.nome + ' ' + s.cognome) === norm(d.stud); });
          if (tr.length !== 1) no(tr.length ? 'In ' + cl[0].nome + ' ci sono due studenti con questo nome: senti il gruppo FSL.' : 'In ' + cl[0].nome + ' non risulta questo studente: scrivi cognome e nome come sul registro.');
          p.studId = tr[0].id; p.studenti = '1';
        } else p.studenti = String(d.studenti ? Math.round(numero(d.studenti, 1, 400, 'Numero di studenti')) : cl.reduce(function (n, x) { return n + studentiDi(db, x.id).length; }, 0) || '');
        p.titolo = titolo; p.modo = d.modo; p.classi = ids.join(','); p.as = cl[0].as; p.inizio = d.inizio; p.fine = d.fine; p.tutor = tutor;
        p.tutorEst = pulisci(d.tutorEst, 80); p.mailEst = mail; p.luogo = pulisci(d.luogo);
        // Le ore già inserite per chi non è più nel progetto non devono restare nel conto.
        db.ore = db.ore.filter(function (o) { return o.progId !== p.id || iscritti(p).indexOf(o.studId) >= 0 && +o.ore <= +p.ore; });
        tocca(p);
        if (nuovo) { p.codice = codiceProg(db, c.id); db.progetti.push(p); }
        log(c.id, 'Progetto ' + p.codice + (p.modo === 'classe' ? ' “' + p.titolo + '”' : ' individuale') + (nuovo ? ' creato' : ' modificato'));
        if (p.docId) avviso = FERMO; else creaDoc(p, docProg(db, c, p));
        esito.id = p.id;
      },
      progElimina: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puo(p, u)); stessaRev(p, d);
        if (p.stato !== 'corso') no('Un progetto completo non si elimina: si conclude.');
        if (db.ore.some(function (o) { return o.progId === p.id; })) no('Ci sono ore già inserite per questo progetto.');
        db.progetti.splice(db.progetti.indexOf(p), 1);
        if (p.docId) esito.cestina = [p.docId];
        log(p.convId, 'Progetto ' + p.codice + ' eliminato');
      },
      progCarica: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puoCaricare(p, u)); stessaRev(p, d);
        c = trova(db.convenzioni, p.convId, 'La convenzione');
        if (p.stato !== 'corso') no('Il progetto è già completo.');
        if (c.stato !== 'completa' || !attiva(c, oggi)) no('Prima serve la convenzione completa e attiva: il progetto ne riporta il protocollo.');
        controllaPdf(d.file);
        if (!p.docId) no('Manca il documento modificabile: crealo prima di caricare il definitivo.');
        var pr = protocollo(db, d, oggi);
        var nomi = lista(p.classi).map(function (i) { return trova(db.classi, i, 'La classe').nome; }).join('-'), base = 'Progetto_' + c.codice + '_' + p.codice + '_' + asCartella(p.as) + '_' + perFile(nomi).toUpperCase() + '_prot-' + pr.replace('/', '-');
        var dove = p.modo === 'classe' ? DEFINITIVI.concat(c.codice) : ['03 Riservato', 'Progetti individuali', asCartella(p.as), c.codice];
        // La copia senza firme si ricava ora dal documento: così resta uguale a quello firmato anche se il documento poi cambia.
        p.copiaId = ctx.copiaPdf({ docId: p.docId, cartelle: dove, nome: base + '_senza-firme.pdf' });
        p.fileId = ctx.archivia({ cartelle: dove, nome: base + '.pdf', b64: d.file.b64 }).id;
        p.stato = 'completa'; p.prot = pr; p.protData = d.protData; p.file = base + '.pdf'; tocca(p);
        log(c.id, 'Progetto ' + p.codice + ' definitivo caricato, Prot. ' + pr);
      },
      // Alle famiglie va la copia senza firme: la firma digitale contiene il codice fiscale di chi firma.
      progPubblica: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puoCaricare(p, u)); stessaRev(p, d);
        c = trova(db.convenzioni, p.convId, 'La convenzione');
        if (p.modo !== 'classe') no('Un progetto individuale contiene i dati dello studente: non può avere un link pubblico.');
        if (p.stato !== 'completa' || p.concluso) no('Il link si crea quando il progetto è completo di firme e protocollo.');
        if (!p.copiaId) no('Manca la copia senza firme: riapri il progetto e ricarica il definitivo.');
        if (d.controllato !== true) no('Conferma di aver controllato il file: chiunque abbia il link potrà leggerlo.');
        var pub = ctx.pubblica({ nome: 'Progetto_formativo_' + p.codice + '_' + perFile(p.titolo) + '_' + asCartella(p.as) + '.pdf', id: p.copiaId });
        if (!pub) no('Il dominio della scuola non permette link pubblici: allega il PDF alla comunicazione sul registro.');
        if (p.pubId) ctx.ritira(p.pubId);
        p.link = pub.url; p.pubId = pub.id; tocca(p); log(c.id, 'Progetto ' + p.codice + ': creato il link per le famiglie');
      },
      progRitira: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puoCaricare(p, u)); stessaRev(p, d);
        if (!p.pubId) no('Non c’è un link pubblico da ritirare.');
        ctx.ritira(p.pubId); p.link = p.pubId = ''; tocca(p); log(p.convId, 'Progetto ' + p.codice + ': link per le famiglie ritirato');
      },
      progRiapri: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puo(p, u)); stessaRev(p, d);
        if (p.stato !== 'completa' || p.concluso) no('Si riapre solo un progetto completo e non concluso.');
        if (p.pubId) ctx.ritira(p.pubId);
        log(p.convId, 'Progetto ' + p.codice + ' riaperto per correzione (era Prot. ' + p.prot + ')' + (p.pubId ? ', link pubblico ritirato' : ''));
        if (p.copiaId) esito.cestina = [p.copiaId];
        p.stato = 'corso'; p.prot = p.protData = p.file = p.fileId = p.copiaId = p.link = p.pubId = ''; tocca(p);
      },
      progConcludi: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puo(p, u)); stessaRev(p, d);
        if (p.stato !== 'completa' || p.concluso) no('Si conclude solo un progetto completo.');
        if (p.fine > oggi) no('Le attività finiscono il ' + it(p.fine) + ': si conclude dopo quella data.');
        if (!db.ore.some(function (o) { return o.progId === p.id; })) no('Prima inserisci le ore degli studenti.');
        p.concluso = oggi; tocca(p); log(p.convId, 'Progetto ' + p.codice + ' concluso');
      },

      // Crea il documento che manca, oppure lo rifà dal modello con i dati attuali (il vecchio va nel cestino).
      docCrea: function () {
        var eConv = d.tipo === 'conv', x = eConv ? trova(db.convenzioni, d.id, 'La convenzione') : trova(db.progetti, d.id, 'Il progetto');
        serve(puo(x, u)); stessaRev(x, d);
        if (x.stato !== 'corso') no('È già completo: riaprilo prima di rifare il documento.');
        if (eConv && x.tipo === 'ente') no('L’ente usa la propria convenzione: non c’è un modello da compilare.');
        c = eConv ? x : trova(db.convenzioni, x.convId, 'La convenzione');
        creaDoc(x, eConv ? docConv(x) : docProg(db, c, x)); tocca(x);
        log(c.id, (eConv ? 'Convenzione' : 'Progetto ' + x.codice) + ': documento creato dal modello');
      },
      // Dà a chi lo chiede il permesso di modificare il documento, se ne ha diritto, e restituisce l’indirizzo.
      doc: function () {
        var x = d.tipo === 'conv' ? trova(db.convenzioni, d.id, 'La convenzione') : trova(db.progetti, d.id, 'Il progetto');
        serve(puoCaricare(x, u)); if (!x.docId) no('Il documento non c’è ancora.');
        if (x.stato !== 'corso') no('È già completo: vale il PDF definitivo.');
        esito = { url: ctx.condividi(x.docId, u.email) };
      },

      oreSalva: function () {
        p = trova(db.progetti, d.id, 'Il progetto'); serve(puo(p, u)); stessaRev(p, d);
        if (p.stato !== 'completa') no('Le ore si inseriscono quando il progetto è completo di firma e protocollo.');
        if (p.inizio > oggi) no('Il progetto non è ancora iniziato.');
        if (lista(p.classi).every(function (i) { return trova(db.classi, i, 'La classe').archiviata; })) aperta(trova(db.classi, lista(p.classi)[0], 'La classe'));
        var amm = iscritti(p);
        (d.righe || []).forEach(function (r) {
          if (amm.indexOf(r.studId) < 0) no('Uno studente non fa parte di questo progetto: ricarica la pagina.');
          var gia = db.ore.find(function (o) { return o.progId === p.id && o.studId === r.studId; });
          if (String(r.ore).trim() === '') { if (gia) db.ore.splice(db.ore.indexOf(gia), 1); return; }
          var n = String(numero(r.ore, 0, +p.ore, 'Ore per studente'));
          if (gia) gia.ore = n; else db.ore.push({ id: ctx.id(), progId: p.id, studId: r.studId, ore: n });
        });
        tocca(p); log(p.convId, 'Ore del progetto ' + p.codice + ' aggiornate');
        esito.fogli = lista(p.classi);
      },

      classeSalva: function () {
        serve(staff(u));
        var nome = pulisci(d.nome, 12).toUpperCase().replace(/\s+/g, ''), min = Math.round(numero(d.minimo, 0, 400, 'Ore minime'));
        if (!/^[1-5][A-Z0-9]+$/.test(nome)) no('Il nome della classe va scritto così: 4E.');
        if (!/^\d{4}\/\d{4}$/.test(d.as || '') || +d.as.slice(5) !== +d.as.slice(0, 4) + 1) no('L’anno scolastico va scritto così: 2026/2027.');
        if (db.classi.some(function (x) { return x.id !== d.id && x.nome === nome && x.as === d.as; })) no('La ' + nome + ' del ' + d.as + ' c’è già.');
        if (d.id) {
          k = aperta(trova(db.classi, d.id, 'La classe'));
          if (k.as !== d.as && db.progetti.some(function (x) { return lista(x.classi).indexOf(k.id) >= 0; })) no('La classe ha già dei progetti: l’anno scolastico non si cambia.');
        } else { k = { id: ctx.id(), foglioId: '', archiviata: '', ripristinata: '' }; db.classi.push(k); }
        k.nome = nome; k.as = d.as; k.minimo = String(min);
        var ripresi = aggiungi(k, d.nuovi);
        if (ripresi.length) avviso = 'Già presenti nel registro e ripresi con le loro ore: ' + ripresi.join(', ') + '. Se è un caso di omonimia, avvisa il gruppo FSL.';
        esito.id = k.id; esito.fogli = [k.id];
      },
      // Più classi in una volta, dopo l'anteprima nel sito. Chi c'è già non viene duplicato, neppure con nome e cognome scambiati.
      importa: function () {
        var prima = {}, as = d.as || '', righe = d.righe || [], min = String(Math.round(numero(d.minimo, 0, 400, 'Ore minime'))), nuovi = 0, nuove = 0, gia = 0, ripresi = [], altrove = [], toccate = [];
        if (!/^\d{4}\/\d{4}$/.test(as) || +as.slice(5) !== +as.slice(0, 4) + 1) no('L’anno scolastico va scritto così: 2026/2027.');
        if (!righe.length) no('Non c’è nessuno studente da importare.');
        if (righe.length > 2000) no('Sono più di 2000 studenti: importa metà classi per volta.');
        righe.forEach(function (r, i) {
          var nome = siglaClasse(r.classe), cog = pulisci(r.cognome, 60), nom = pulisci(r.nome, 60), dove = 'Riga ' + (i + 1) + (cog || nom ? ' (' + (cog + ' ' + nom).trim() + ')' : '') + ': ';
          if (!nome) no(dove + 'scrivi la classe, per esempio 4E.');
          if (!cog || !nom) no(dove + 'servono cognome e nome.');
          var k = db.classi.find(function (x) { return x.nome === nome && x.as === as; });
          if (!k) { k = { id: ctx.id(), nome: nome, as: as, minimo: min, foglioId: '', archiviata: '', ripristinata: '' }; db.classi.push(k); nuove++; }
          aperta(k);
          prima[k.id] = prima[k.id] || studentiDi(db, k.id);
          var a = norm(cog + '|' + nom), b = norm(nom + '|' + cog), stesso = function (s) { var c = norm(s.cognome + '|' + s.nome); return c === a || c === b; };
          // Con chi era già in classe basta che il nome sia simile: il registro e Classroom spesso lo scrivono in modo diverso.
          if (studentiDi(db, k.id).some(stesso) || prima[k.id].some(function (s) { return simili(s.cognome + ' ' + s.nome, cog + ' ' + nom); })) { gia++; return; }
          var altra = db.iscrizioni.find(function (x) { return db.studenti.some(function (s) { return s.id === x.studId && stesso(s); }) && db.classi.some(function (z) { return z.id === x.classeId && z.as === as; }); });
          if (altra) { altrove.push(cog + ' ' + nom + ' (' + trova(db.classi, altra.classeId, 'La classe').nome + ')'); return; }
          if (iscrivi(k, cog, nom)) ripresi.push(cog + ' ' + nom); else nuovi++;
          if (toccate.indexOf(k) < 0) toccate.push(k);
        });
        // I fogli ore nel Drive richiedono qualche secondo l'uno: qui se ne fanno al massimo tre, gli altri di notte.
        esito.fogli = toccate.sort(function (x, y) { return !!y.foglioId - !!x.foglioId; }).slice(0, 3).map(function (k) { return k.id; });
        var fatti = nuovi + ripresi.length;
        avviso = (fatti === 1 ? 'Importato uno studente' : 'Importati ' + fatti + ' studenti') + (nuove === 1 ? ', creata una classe' : nuove ? ', create ' + nuove + ' classi' : '') + (gia ? ', già presenti: ' + gia : '') + '.' +
          (ripresi.length ? ' Ripresi con le ore già fatte: ' + elenco(ripresi) + '.' : '') +
          (altrove.length ? ' Non importati perché già in un’altra classe del ' + as + ': ' + elenco(altrove) + '. Se è un’omonimia, aggiungili dalla classe.' : '');
        if (toccate.length) { esito.id = toccate[0].id; log('', 'Importati ' + fatti + ' studenti in ' + toccate.map(function (k) { return k.nome; }).join(', ') + ' ' + as); }
      },
      // Solo per le classi inserite per errore: con progetti od ore non si elimina nulla.
      classeElimina: function () {
        serve(staff(u)); k = aperta(trova(db.classi, d.id, 'La classe'));
        if (db.progetti.some(function (x) { return lista(x.classi).indexOf(k.id) >= 0; })) no('La classe ha dei progetti: non si può eliminare.');
        var suoi = studentiDi(db, k.id).map(function (s) { return s.id; });
        db.iscrizioni = db.iscrizioni.filter(function (i) { return i.classeId !== k.id; });
        db.studenti = db.studenti.filter(function (s) { return suoi.indexOf(s.id) < 0 || db.iscrizioni.some(function (i) { return i.studId === s.id; }) || db.ore.some(function (o) { return o.studId === s.id; }); });
        db.classi.splice(db.classi.indexOf(k), 1);
        if (k.foglioId) esito.cestina = [k.foglioId];
      },

      classeTogli: function () {
        serve(staff(u)); k = aperta(trova(db.classi, d.id, 'La classe'));
        var isc = db.iscrizioni.find(function (i) { return i.classeId === k.id && i.studId === d.studId; }) || no('Lo studente non è più in questa classe.');
        if (db.ore.some(function (o) { return o.studId === d.studId && db.progetti.some(function (x) { return x.id === o.progId && lista(x.classi).indexOf(k.id) >= 0; }); })) no('Ha già ore registrate con questa classe: non si può togliere.');
        if (db.progetti.some(function (x) { return x.studId === d.studId && x.classi === k.id; })) no('Ha un progetto individuale con questa classe.');
        db.iscrizioni.splice(db.iscrizioni.indexOf(isc), 1);
        if (!db.iscrizioni.some(function (i) { return i.studId === d.studId; }) && !db.ore.some(function (o) { return o.studId === d.studId; }))
          db.studenti = db.studenti.filter(function (s) { return s.id !== d.studId; });
        esito.fogli = [k.id];
      },
      orePrec: function () {
        serve(staff(u)); k = aperta(trova(db.classi, d.id, 'La classe'));
        (d.righe || []).forEach(function (r) {
          var s = studentiDi(db, k.id).find(function (x) { return x.id === r.studId; }) || no('Uno studente non è più in questa classe.');
          s.orePrec = String(numero(r.ore === '' ? 0 : r.ore, 0, 600, 'Ore precedenti'));
        });
        esito.fogli = [k.id];
      },
      // Segna chi è stato bocciato e, se si sa già, lo iscrive nella classe che ripete.
      bocciatiSalva: function () {
        serve(staff(u)); k = trova(db.classi, d.id, 'La classe');
        var y = +k.as.slice(5), as = y + '/' + (y + 1), fogli = [k.id];
        (d.righe || []).forEach(function (r) {
          var i = db.iscrizioni.find(function (x) { return x.studId === r.studId && x.classeId === k.id; }) || no('Uno studente non è più in questa classe.');
          i.bocciato = r.bocciato ? i.bocciato || oggi : '';
          db.iscrizioni.forEach(function (x) { if (x.studId === r.studId && fogli.indexOf(x.classeId) < 0) fogli.push(x.classeId); });
          var nome = pulisci(r.nuova, 12).toUpperCase().replace(/\s+/g, '');
          if (!r.bocciato || !nome) return;
          if (!/^[1-5][A-Z0-9]+$/.test(nome) || nome[0] !== k.nome[0]) no('Chi ripete resta in ' + k.nome[0] + 'ª: scrivi per esempio ' + k.nome + '.');
          var n = db.classi.find(function (x) { return x.nome === nome && x.as === as; });
          if (!n) { n = { id: ctx.id(), nome: nome, as: as, minimo: k.minimo, foglioId: '', archiviata: '', ripristinata: '' }; db.classi.push(n); }
          var gia = db.iscrizioni.find(function (x) { return x.studId === r.studId && db.classi.some(function (z) { return z.id === x.classeId && z.as === as; }); });
          if (gia && gia.classeId !== n.id) {
            if (oreInClasse(db, r.studId, gia.classeId)) no('Uno studente ha già ore nel ' + as + ' con un’altra classe: correggi prima quelle.');
            gia.classeId = n.id;
          } else if (!gia) db.iscrizioni.push({ id: ctx.id(), studId: r.studId, classeId: n.id, bocciato: '' });
          if (fogli.indexOf(n.id) < 0) fogli.push(n.id);
        });
        esito.fogli = fogli;
      },
      classePassaggio: function () {
        serve(staff(u)); k = trova(db.classi, d.id, 'La classe');
        var anno = +k.nome[0], y = +k.as.slice(5), as = y + '/' + (y + 1), nome = (anno + 1) + k.nome.slice(1);
        if (anno >= 5) no('Le quinte non passano: la classe resta nell’archivio.');
        if (!d.studenti || !d.studenti.length) no('Scegli chi passa nella nuova classe.');
        var n = db.classi.find(function (x) { return x.nome === nome && x.as === as; });
        if (!n) { n = { id: ctx.id(), nome: nome, as: as, minimo: k.minimo, foglioId: '', archiviata: '', ripristinata: '' }; db.classi.push(n); }
        var qui = studentiDi(db, k.id).map(function (s) { return s.id; });
        d.studenti.forEach(function (id) {
          if (qui.indexOf(id) < 0) no('Uno studente non è più in questa classe.');
          if (db.iscrizioni.some(function (i) { return i.studId === id && i.classeId === k.id && i.bocciato; })) no('Uno degli studenti scelti è segnato come bocciato.');
          if (!inAnno(id, as)) db.iscrizioni.push({ id: ctx.id(), studId: id, classeId: n.id, bocciato: '' });
        });
        esito.id = n.id; esito.fogli = [n.id];
      },

      // L'archiviazione è automatica; a mano serve solo per anticiparla.
      classeArchivia: function () {
        serve(staff(u)); k = aperta(trova(db.classi, d.id, 'La classe'));
        if (k.nome[0] !== '5') no('Si archiviano solo le quinte: le altre classi passano all’anno dopo.');
        k.archiviata = oggi; k.ripristinata = ''; esito.id = k.id; esito.sposta = [k.id];
      },
      classeRipristina: function () {
        serve(u.ruolo === 'gruppo'); k = trova(db.classi, d.id, 'La classe');
        if (!k.archiviata) no('La classe non è in archivio.');
        k.archiviata = ''; k.ripristinata = oggi; esito.id = k.id; esito.sposta = [k.id];
      },

      tabella: function () { serve(vedeClasse(db, d.id, u)); esito.righe = tabellaClasse(db, d.id); },
      file: function () {
        var x, ok, id;
        if (d.tipo === 'conv') { x = trova(db.convenzioni, d.id, 'La convenzione'); ok = puoCaricare(x, u); }
        else { x = trova(db.progetti, d.id, 'Il progetto'); ok = vedeProgetto(x, u); }
        if (d.cosa === 'bozza') {
          serve(puoCaricare(x, u)); if (!x.docId) no('Il documento non c’è ancora.');
          c = d.tipo === 'conv' ? x : trova(db.convenzioni, x.convId, 'La convenzione');
          esito = { nome: (d.tipo === 'conv' ? docConv(c) : docProg(db, c, x)).nome + '_da-firmare.pdf', b64: ctx.pdf(x.docId), avviso: daCompletare(d.tipo, ctx.testo(x.docId)) }; return;
        }
        id = d.cosa === 'copia' ? x.copiaId : x.fileId;
        serve(ok); if (!id) no('Non c’è ancora un file caricato.');
        esito = { nome: d.cosa === 'copia' ? 'Copia_senza_firme.pdf' : x.file, b64: ctx.leggi(id) };
      }
    };
    function iscritti(p) {
      if (p.modo === 'ind') return [p.studId];
      return lista(p.classi).reduce(function (t, id) { return t.concat(studentiDi(db, id).map(function (s) { return s.id; })); }, []);
    }
    function inAnno(studId, as) {
      return db.iscrizioni.some(function (i) { return i.studId === studId && db.classi.some(function (x) { return x.id === i.classeId && x.as === as; }); });
    }
    // Elenco incollato: una riga per studente, "Cognome Nome", "Cognome; Nome" oppure colonne copiate da un foglio.
    function aggiungi(k, testo) {
      var ripresi = [];
      String(testo || '').split(/\r?\n/).forEach(function (riga) {
        riga = riga.replace(/^\s*\d+[.)\s]+/, '').trim();
        if (!riga) return;
        var a = riga.split(/\s*[;\t,]\s*/), cog, nom;
        if (a.length < 2) { a = riga.split(/\s+/); if (a.length > 2) no('“' + pulisci(riga, 60) + '”: non capisco dove finisce il cognome. Scrivi “Cognome; Nome”.'); }
        cog = pulisci(a[0], 60); nom = pulisci(a[1], 60);
        if (!cog || !nom) no('“' + pulisci(riga, 60) + '”: servono cognome e nome.');
        var chiave = norm(cog + '|' + nom);
        if (studentiDi(db, k.id).some(function (s) { return norm(s.cognome + '|' + s.nome) === chiave; })) return;
        if (iscrivi(k, cog, nom)) ripresi.push(cog + ' ' + nom);
      });
      return ripresi;
    }
    // Chi c'era negli anni scorsi si riprende con le sue ore (true); gli altri si creano (false).
    function iscrivi(k, cog, nom) {
      var chiave = norm(cog + '|' + nom), gia = db.studenti.find(function (s) { return norm(s.cognome + '|' + s.nome) === chiave && !inAnno(s.id, k.as); }), s = gia;
      if (!s) { s = { id: ctx.id(), cognome: cog, nome: nom, orePrec: '0' }; db.studenti.push(s); }
      db.iscrizioni.push({ id: ctx.id(), studId: s.id, classeId: k.id, bocciato: '' });
      return !!gia;
    }
    function elenco(l) { return l.slice(0, 8).join(', ') + (l.length > 8 ? ' e altri ' + (l.length - 8) : ''); }

    if (!Object.prototype.hasOwnProperty.call(OP, op)) no('Operazione sconosciuta.');
    OP[op]();
    if (op !== 'stato' && SOLA_LETTURA.indexOf(op) >= 0) return esito;
    esito.avviso = avviso;
    esito.vista = vista(db, u, oggi);
    return esito;
  }

  // Tabella delle ore di una classe: la usano il foglio nel Drive e l'esportazione dal sito.
  function tabellaClasse(db, classeId) {
    var k = db.classi.find(function (x) { return x.id === classeId; });
    var st = studentiDi(db, classeId), pr = db.progetti.filter(function (p) { return lista(p.classi).indexOf(classeId) >= 0 && db.ore.some(function (o) { return o.progId === p.id; }); });
    var righe = [['Cognome', 'Nome', 'Ore anni precedenti'].concat(pr.map(function (p) { return p.modo === 'ind' ? 'Progetti individuali ' + p.codice : p.titolo; }), ['Totale triennio', 'Mancano al minimo', 'Note'])];
    st.forEach(function (s) {
      var di = pr.map(function (p) { var o = db.ore.find(function (x) { return x.progId === p.id && x.studId === s.id; }); return o ? +o.ore : ''; });
      var bocc = db.iscrizioni.some(function (i) { return i.studId === s.id && i.classeId === classeId && i.bocciato; });
      var tot = oreStudente(db, s.id), qui = bocc ? 0 : di.reduce(function (t, n) { return t + (+n || 0); }, 0);
      righe.push([s.cognome, s.nome, tot - qui].concat(di, [tot, Math.max(0, (+k.minimo || 0) - tot), bocc ? 'Bocciato: ore dell’anno non conteggiate' : '']));
    });
    return righe;
  }

  return { maiuscole: maiuscole, SOLA_LETTURA: SOLA_LETTURA, leggiElenco: leggiElenco, dividiNome: dividiNome, siglaClasse: siglaClasse, TABELLE: TABELLE, RUOLI: RUOLI, esegui: esegui, archiviaQuinte: archiviaQuinte, tabellaClasse: tabellaClasse, norm: norm, it: it, piu: piu, annoScolastico: annoScolastico, asCartella: asCartella, attiva: attiva, perFile: perFile };
})();
