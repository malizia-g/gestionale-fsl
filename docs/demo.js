/* Dati di prova: usa le stesse regole dello script, ma tutto resta in questo browser.
   Enti, docenti, studenti e protocolli sono inventati. I file caricati restano solo finché la pagina è aperta. */
window.FSLDemo = (function () {
  const CHIAVE = 'fsl-prova-3', file = {};
  const UTENTI = [
    { email: 'rovati@prova.it', nome: 'Prof.ssa Elena Rovati', ruolo: 'docente' },
    { email: 'salvini@prova.it', nome: 'Prof. Marco Salvini', ruolo: 'gruppo' },
    { email: 'segreteria@prova.it', nome: 'Segreteria', ruolo: 'segreteria' }
  ];
  const oggi = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const id = () => Math.random().toString(36).slice(2, 10);
  const no = t => { const e = new Error(t); e.perUtente = true; throw e; };
  let db;

  function seme() {
    const t = oggi(), g = n => FSL.piu(t, n), as = FSL.annoScolastico(t), y = +as.slice(0, 4), scorso = (y - 1) + '/' + y;
    const b = {}; Object.keys(FSL.TABELLE).forEach(k => b[k] = []);
    b.utenti = UTENTI.map(u => ({ ...u }));
    const conv = o => { const c = { id: id(), stato: 'completa', rinnovoDi: '', disattiva: '', prot: '', protData: '', file: '', fileId: '', rev: '1' }; FSL.TABELLE.convenzioni.forEach(k => c[k] ??= ''); Object.assign(c, o); c.codice = FSL.perFile(c.ente, 32).toUpperCase() + '_' + c.inizio.slice(0, 4); if (c.stato === 'completa') { c.file = 'Convenzione_' + c.codice + '.pdf'; c.fileId = 'esempio'; } if (c.tipo !== 'ente') c.docId = 'esempio'; b.convenzioni.push(c); return c; };
    const [R, S] = UTENTI;
    const ponte = conv({ ente: 'Fondazione Ponte Verde', tipo: 'int', inizio: (y - 1) + '-10-01', fine: (y + 2) + '-09-30', tutor: R.nome, autore: R.email, prot: '0004127/U', protData: (y - 1) + '-10-03', sede: 'Corso Aspromonte 8, Milano', rapp: 'Paolo Gatti', ruolo: 'Presidente' });
    conv({ ente: 'Ateneo Ambrosiano', tipo: 'ente', inizio: g(-340), fine: g(25), tutor: S.nome, autore: S.email, prot: '0000418/E', protData: g(-338) });
    conv({ ente: 'Officine Lambro', tipo: 'ext', stato: 'corso', inizio: g(-6), fine: g(1088), tutor: S.nome, autore: S.email, sede: 'Via dei Torni 12, Milano', rapp: 'Giulia Monti', ruolo: 'Legale rappresentante' });
    const classe = (nome, a, nomi) => {
      const k = { id: id(), nome, as: a, minimo: '150', foglioId: '', archiviata: '', ripristinata: '' }; b.classi.push(k);
      nomi.forEach(n => {
        const [cognome, nome2, prec] = n.split(';'); let s = b.studenti.find(x => x.cognome === cognome && x.nome === nome2);
        if (!s) b.studenti.push(s = { id: id(), cognome, nome: nome2, orePrec: prec || '0' });
        b.iscrizioni.push({ id: id(), studId: s.id, classeId: k.id, bocciato: '' });
      });
      return k;
    };
    const terza = ['Arconi;Lia', 'Bellati;Omar', 'Carpi;Nadia', 'Dossena;Ivan', 'Ferri;Teo'];
    const k3 = classe('3E', scorso, terza), k4 = classe('4E', as, ['Arconi;Lia', 'Bellati;Omar', 'Carpi;Nadia', 'Dossena;Ivan', 'Sala;Mina;40']);
    classe('4F', as, ['Greco;Zoe;52', 'Longhi;Ada;48', 'Riva;Pietro;60']);
    classe('3E', as, ['Ferri;Teo', 'Neri;Sofia', 'Villa;Luca']);
    classe('5E', scorso, ['Moretti;Gaia;162', 'Pace;Dario;155']); classe('5E', as, ['Fontana;Rita;118', 'Serra;Elio;131']);
    const prog = o => { const p = { id: id(), modo: 'classe', stato: 'completa', studId: '', concluso: '', link: '', pubId: '', rev: '1', fileId: 'esempio', docId: 'esempio', copiaId: 'esempio' }; FSL.TABELLE.progetti.forEach(k => p[k] ??= ''); Object.assign(p, o); b.progetti.push(p); return p; };
    const orti = prog({ convId: ponte.id, codice: 'PF01', titolo: 'Orto urbano e sensori', classi: k3.id, as: scorso, studenti: '5', ore: '30', inizio: y + '-02-10', fine: y + '-04-20', tutor: R.nome, autore: R.email, prot: '0000912/U', protData: y + '-02-02', file: 'Progetto_orto_urbano.pdf', concluso: y + '-05-05' });
    b.studenti.filter(s => terza.some(n => n.startsWith(s.cognome + ';'))).forEach((s, i) => b.ore.push({ id: id(), progId: orti.id, studId: s.id, ore: String(30 - i * 2) }));
    prog({ convId: ponte.id, codice: 'PF02', titolo: 'Piante e suoli in città', classi: k4.id, as, studenti: '5', ore: '15', inizio: g(-40) < y + '-09-01' ? y + '-09-01' : g(-40), fine: g(-5), tutor: R.nome, autore: R.email, prot: '0004302/U', protData: g(-45), file: 'Progetto_piante_e_suoli.pdf' });
    b.repertorio = ['Fondazione Ponte Verde', 'Ateneo Ambrosiano', 'Officine Lambro'].map(ente => ({ as, ente }));
    b.convenzioni.forEach(c => b.storico.push({ id: id(), data: c.inizio, convId: c.id, chi: c.tutor, testo: 'Convenzione creata' }));
    return b;
  }
  const salva = () => { try { localStorage.setItem(CHIAVE, JSON.stringify(db)); } catch { /* il browser non salva: i dati restano fino alla chiusura */ } };
  try { db = JSON.parse(localStorage.getItem(CHIAVE)); } catch { /* si riparte dal seme */ }
  if (!db?.convenzioni) db = seme();

  const ctx = () => ({
    oggi: oggi(), id, classroom: true,
    corsi: () => [{ id: 'c1', nome: 'TPSIT 4G', sezione: '' }, { id: 'c2', nome: 'Informatica', sezione: '3G' }, { id: 'c3', nome: 'Dipartimento', sezione: '' }],
    corsoStudenti: i => ({ c1: [['Abate', 'Nora'], ['Costa', 'Dino']], c2: [['Leoni', 'Eva'], ['Zani', 'Ugo']] }[i] || []).map(([cognome, nome]) => ({ cognome, nome })),
    archivia: f => { const i = id(); file[i] = f.b64; return { id: i }; },
    pubblica: () => { const i = id(); return { id: i, url: 'https://drive.google.com/file/d/ESEMPIO_' + i + '/view' }; },
    ritira() {}, rinominaCartella() {},
    creaDoc: id, copiaPdf: id,
    pdf: () => no('Nei dati di prova non c’è un documento vero. Nel gestionale qui si scarica il PDF da far firmare.'),
    condividi: () => no('Nei dati di prova non c’è un Drive. Nel gestionale qui si apre il documento Google già compilato.'),
    leggi: i => { if (!file[i]) no('Nei dati di prova questo file è solo un esempio e non si apre.'); return file[i]; }
  });
  return {
    UTENTI,
    ricomincia() { db = seme(); salva(); },
    async chiama(op, d, email) {
      const copia = structuredClone(db);
      FSL.archiviaQuinte(copia, oggi()); // nello script lo fa ogni notte un'attività programmata
      const r = FSL.esegui(copia, UTENTI.find(u => u.email === email) || UTENTI[0], op, structuredClone(d || {}), ctx());
      db = copia; salva(); return r;
    }
  };
})();
