(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
  const { it, piu, norm, annoScolastico, asCartella } = FSL;
  const URL_API = window.FSL_CONFIG?.API_URL || '', CLASSROOM = window.FSL_CONFIG?.CLASSROOM_URL || '', PROVA = !URL_API, GETTONE = 'fsl-accesso';
  const TIPI = {
    ext: ['Esterna', 'Gli studenti vanno presso l’ente. Modello ministeriale.'],
    int: ['A scuola', 'L’ente viene al Galvani. Modello d’istituto.'],
    ente: ['Modello dell’ente', 'L’ente vuole la sua convenzione, ad esempio un’università. Qui si carica quella firmata.']
  };
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* senza memoria si rientra ogni volta */ } } };
  let V = null, sez = 'conv', sel = null, aperto = false, cerca = '', spente = false, finiti = false, classe = null, classeB = null, archivio = false;
  let io = PROVA ? FSLDemo.UTENTI[0].email : '';

  /* ---------- collegamento ---------- */
  class Avviso extends Error {}
  async function invia(corpo) {
    let r;
    // text/plain evita la richiesta preliminare che Apps Script non gestisce.
    try { r = await (await fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) })).json(); }
    catch { throw new Avviso('Il servizio non risponde. Controlla la rete e ricarica la pagina prima di riprovare: l’operazione potrebbe essere già stata registrata.'); }
    if (r.esci) { ls.set(GETTONE, null); V = null; ingresso(); }
    if (!r.ok) throw new Avviso(r.errore || 'Qualcosa non ha funzionato: ricarica la pagina.');
    return r.dati;
  }
  async function api(op, d) {
    document.body.classList.add('lavora');
    try {
      const r = PROVA ? await FSLDemo.chiama(op, d, io) : await invia({ op, d, gettone: ls.get(GETTONE) });
      if (r.vista) V = r.vista;
      return r;
    } catch (e) { if (e.perUtente || e instanceof Avviso) throw new Avviso(e.message); throw e; }
    finally { document.body.classList.remove('lavora'); }
  }
  async function fai(op, d, fatto) {
    try { const r = await api(op, d); disegna(); toast(r.avviso || fatto); return r; }
    catch (e) { toast(messaggio(e)); }
  }
  const messaggio = e => { if (e instanceof Avviso) return e.message; console.error(e); return 'Qualcosa non ha funzionato: ricarica la pagina e riprova.'; };
  let tt; function toast(m) { if (!m) return; const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 4000 + m.length * 50); }

  const b64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = ko; r.readAsDataURL(f); });
  const byte = s => Uint8Array.from(atob(s), c => c.charCodeAt());
  async function scarica(blob, nome) {
    // Dentro Claude (anteprima di prova) i download passano da qui; sul sito vero window.claude non esiste.
    if (window.claude?.use) {
      const d = await window.claude.use('downloads');
      if (!d) throw new Avviso('In questa anteprima il download non è disponibile.');
      try { return await d.save({ filename: nome, data: blob }); } catch { throw new Avviso('Il file non è stato salvato: puoi riprovare.'); }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  }

  /* ---------- documenti Google ---------- */
  const nomi = p => p.classi.map(i => V.classi.find(k => k.id === i)?.nome || '?').join(', ');
  async function apriDoc(tipo, id) {
    // La scheda si apre subito, al clic: aprirla dopo la risposta farebbe scattare il blocco dei popup.
    const w = PROVA ? null : window.open('', '_blank');
    if (w) { w.opener = null; w.document.body.textContent = 'Apro il documento…'; }
    try {
      const { url } = await api('doc', { tipo, id });
      if (w) w.location.replace(url);
      else finestra(`<h2>Il documento è pronto</h2><p><a href="${esc(url)}" target="_blank" rel="noopener">Apri il documento nel Drive</a></p><div class="row"><button type="button" data-x>Chiudi</button></div>`);
    } catch (e) { w?.close(); toast(messaggio(e)); }
  }
  const ricrea = (tipo, x, nome) => x.haDoc
    ? chiedi('Ricrea il documento', `Il documento di <b>${esc(nome)}</b> viene rifatto dal modello con i dati attuali. Le modifiche scritte a mano si perdono: il vecchio finisce nel cestino del Drive.`, 'Ricrea', 'docCrea', { tipo, id: x.id, rev: x.rev }, 'Documento ricreato')
    : fai('docCrea', { tipo, id: x.id, rev: x.rev }, 'Documento creato');

  /* ---------- ingresso ---------- */
  function ingresso(email) {
    $('#nav').hidden = true; $('#chi').innerHTML = '';
    $('#app').innerHTML = `<form class="entra" novalidate><h2>${email ? 'Scrivi il codice' : 'Entra'}</h2>
      <p>${email ? `Se <b>${esc(email)}</b> è abilitato, entro un minuto arriva una e-mail con un codice di 6 cifre.` : 'Usa la tua e-mail della scuola: ti mandiamo un codice per entrare.'}</p>
      ${email ? '<label class="l">Codice<input name="codice" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>' : '<label class="l">E-mail della scuola<input name="email" type="email" autocomplete="email" required></label>'}
      <p class="err" role="alert"></p><div class="row"><button class="main">${email ? 'Entra' : 'Mandami il codice'}</button>${email ? '<button type="button" class="txt" id="altra">Cambia e-mail</button>' : ''}</div></form>`;
    const f = $('.entra'); f.elements[0].focus(); $('#altra')?.addEventListener('click', () => ingresso());
    f.onsubmit = async e => {
      e.preventDefault(); const b = $('.main', f); b.disabled = true;
      try {
        if (!email) { const m = f.elements.email.value.trim().toLowerCase(); await invia({ op: 'codice', email: m }); ingresso(m); }
        else { const r = await invia({ op: 'entra', email, codice: f.elements.codice.value.trim() }); ls.set(GETTONE, r.gettone); await avvia(); }
      } catch (x) { if (f.isConnected) { $('.err', f).textContent = messaggio(x); b.disabled = false; } }
    };
  }
  async function avvia() {
    if (!PROVA && !ls.get(GETTONE)) return ingresso();
    $('#app').innerHTML = '<p class="uno">Carico i dati…</p>';
    try { await api('stato'); if (location.hash === '#classroom' && V.utente.ruolo !== 'consulta') await daClassroom(); else disegna(); } catch (e) { if (!$('.entra')) $('#app').innerHTML = `<p class="uno err">${esc(messaggio(e))}</p>`; }
  }

  /* ---------- pagine ---------- */
  const staff = () => ['gruppo', 'segreteria'].includes(V.utente.ruolo), scrive = () => ['gruppo', 'docente'].includes(V.utente.ruolo);
  const giorni = s => Math.round((new Date(s) - new Date(V.oggi)) / 864e5);
  const conv = () => V.convenzioni.find(c => c.id === sel), rinnovo = c => V.convenzioni.find(x => x.rinnovoDi === c.id && x.attiva);
  const viva = c => { for (let i = 0; c && i < 20; i++) { if (c.attiva) return c; c = V.convenzioni.find(x => x.rinnovoDi === c.id); } };

  function disegna() {
    if (!V) return;
    $('#prova').hidden = !PROVA; $('#nav').hidden = false; $('#nav-bocciati').hidden = !staff();
    if (sez === 'bocciati' && !staff()) sez = 'conv';
    $$('#nav button').forEach(b => b.dataset.vai === sez ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    $('#chi').innerHTML = PROVA ? `<label for="who">Prova come</label><select id="who">${FSLDemo.UTENTI.map(u => `<option value="${u.email}"${u.email === io ? ' selected' : ''}>${esc(u.nome)} (${u.ruolo === 'gruppo' ? 'gruppo FSL' : u.ruolo})</option>`).join('')}</select>` : `${esc(V.utente.nome)} <button class="txt" id="esci">Esci</button>`;
    ({ conv: pagConv, classi: pagClassi, bocciati: pagBocciati })[sez]();
  }

  function daFare() {
    const f = [], el = (c, t) => f.push(`<li><button data-conv="${c.id}"><span class="dot"></span><b>${esc(c.ente)}</b><span class="dim">${t}</span></button></li>`);
    V.convenzioni.filter(c => c.attiva).forEach(c => {
      const g = giorni(c.fine);
      if (c.stato === 'completa' && g <= 60 && !rinnovo(c)) el(c, g ? `Convenzione in scadenza tra ${g} giorni` : 'Convenzione in scadenza oggi');
      if (c.stato === 'corso' && c.carica) el(c, 'Convenzione da firmare e caricare');
    });
    V.progetti.filter(p => p.carica && !p.concluso).forEach(p => {
      const c = V.convenzioni.find(x => x.id === p.convId); if (!c) return;
      if (p.stato === 'corso') el(c, `${esc(p.titolo)}: da firmare e caricare`);
      else if (p.fine <= V.oggi) el(c, `${esc(p.titolo)}: finito, ${p.oreInserite ? 'da concludere' : 'mancano le ore'}`);
    });
    return f.length ? `<h2>Da fare</h2><ul class="elenco">${f.join('')}</ul>` : '<h2>Cerca l’ente con cui vuoi lavorare</h2><p style="margin-top:14px;max-width:56ch">Se la convenzione c’è già, la apri e aggiungi il progetto formativo. Se non c’è, la crei qui: il documento già compilato nasce nel Drive e lo completi lì.</p>';
  }
  function pagConv() {
    const c = conv();
    $('#app').innerHTML = `<div class="due${c && aperto ? ' det' : ''}"><section class="sx" aria-label="Convenzioni"><label for="q"><b>Cerca una convenzione</b></label><input id="q" type="search" placeholder="Ente, codice o tutor" autocomplete="off" value="${esc(cerca)}">
      ${scrive() ? '<button class="main" data-a="nuova">Nuova convenzione</button>' : ''}<div id="lista"></div>${PROVA ? '<p class="dim">Enti, docenti, studenti e protocolli sono inventati. Quello che inserisci resta solo in questo browser.</p><button class="txt" data-a="ricomincia">Ricomincia con i dati di prova</button>' : ''}</section><section class="dx">${c ? scheda(c) : daFare()}</section></div>`;
    lista();
  }
  function lista() {
    const q = norm(cerca), att = V.convenzioni.filter(c => c.attiva), spe = V.convenzioni.length - att.length;
    const l = (spente ? V.convenzioni : att).filter(c => norm([c.ente, c.codice, c.codice.replace(/_/g, ' '), c.tutor].join(' ')).includes(q)).sort((a, b) => a.ente.localeCompare(b.ente, 'it'));
    $('#lista').innerHTML = `<ul class="elenco">${l.map(c => `<li><button data-conv="${c.id}" aria-current="${c.id === sel}"><span class="dot ${c.attiva ? c.stato : 'off'}"></span><b>${esc(c.ente)}</b><span class="dim">${!c.attiva ? 'Non attiva' : c.stato === 'completa' ? 'Completa fino al ' + it(c.fine) : 'In corso, la prepara ' + esc(c.tutor)}</span><span class="dim">${esc(c.codice)}, ${TIPI[c.tipo][0].toLowerCase()}</span></button></li>`).join('')}</ul>${l.length ? '' : `<p class="nota">Nessuna convenzione attiva${q ? ' per “' + esc(cerca.trim()) + '”' : ''}.</p>`}${spe ? `<button class="txt" data-a="spente">${spente ? 'Nascondi' : 'Mostra'} non attive (${spe})</button>` : ''}`;
  }
  function scheda(c) {
    const ok = c.stato === 'completa', g = giorni(c.fine), avv = ok && c.attiva && g <= 60, rn = rinnovo(c), old = V.convenzioni.find(x => x.id === c.rinnovoDi), S = staff(), prop = c.tipo === 'ente';
    const pr = V.progetti.filter(p => p.convId === c.id), fin = pr.filter(p => p.concluso), vis = pr.filter(p => !p.concluso || finiti).sort((a, b) => !!a.concluso - !!b.concluso);
    const b = (a, t, k = '') => `<button class="${k}" data-a="${a}">${t}</button>`;
    return `<button class="txt" id="indietro" data-a="indietro">Torna all’elenco</button><h2>${esc(c.ente)}</h2><p class="stato"><span class="dot ${c.attiva ? c.stato : 'off'}"></span>${!c.attiva ? 'Non attiva' : ok ? 'Completa' : 'In corso'}</p>
      <dl class="dati">${[['Codice', c.codice], ['Tipo', TIPI[c.tipo][0]], ['Validità', it(c.inizio) + ' – ' + it(c.fine)], ['Tutor di progetto', c.tutor], ...(old ? [['Rinnovo di', old.codice]] : []), ...(ok ? [['Protocollo', c.prot + ' del ' + it(c.protData)]] : [])].map(x => `<div><dt>${x[0]}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl>
      ${!ok && c.attiva ? `<div class="ora"><p><b>${prop ? 'Manca la convenzione firmata dell’ente.' : 'Completa il documento, fallo firmare e carica il definitivo.'}</b><br>${prop ? 'Quando è firmata e protocollata, carica qui il PDF.' : 'Il documento è nel Drive e si modifica lì. Quando è pronto, scarica il PDF da firmare. Dopo firme e protocollo, carica qui il PDF definitivo.'}</p><div class="row">${prop || !c.carica ? '' : c.haDoc ? b('cDoc', 'Apri il documento') + b('cPdf', 'Scarica il PDF da firmare') : c.modifica ? b('cRicrea', 'Crea il documento') : ''}${c.carica ? b('cCarica', 'Carica il definitivo', 'main') : ''}</div></div>` : ''}
      ${avv ? `<div class="ora"><p><b>${g ? `Scade tra ${g} ${g === 1 ? 'giorno' : 'giorni'}.` : 'Scade oggi.'}</b><br>${rn ? 'Il rinnovo è già avviato: ' + esc(rn.codice) + '.' : 'Serve una proroga oppure una nuova convenzione, altrimenti esce dall’elenco.'}</p><div class="row">${S ? b('cProroga', 'Registra proroga') : ''}${rn ? b('cVai', 'Vai al rinnovo', 'main') : scrive() ? b('cRinnova', 'Rinnova convenzione', 'main') : ''}</div></div>` : ''}
      <div class="row">${ok && c.vedeFile ? b('cFile', 'Scarica il definitivo') : ''}${!ok && c.modifica ? b('cModifica', 'Modifica dati', 'txt') + (!prop && c.haDoc ? b('cRicrea', 'Ricrea il documento', 'txt') : '') + b('cElimina', 'Elimina', 'txt') : ''}${ok && !avv && !rn && scrive() ? b('cRinnova', 'Rinnova', 'txt') : ''}${ok && !avv && S && !c.disattiva ? b('cProroga', 'Registra proroga', 'txt') : ''}${ok && V.utente.ruolo === 'gruppo' ? b('cRiapri', 'Riapri per correggere', 'txt') : ''}${S && ok ? (c.disattiva ? b('cRiattiva', 'Riattiva', 'txt') : c.attiva ? b('cDisattiva', 'Disattiva', 'txt') : '') : ''}</div>
      <div class="capo"><h2>Progetti formativi</h2>${c.attiva && scrive() ? b('pNuovo', 'Nuovo progetto') : ''}</div>${vis.map(p => progetto(c, p, ok)).join('') || '<p class="dim">Nessun progetto aperto per questa convenzione.</p>'}
      ${fin.length ? b('finiti', `${finiti ? 'Nascondi' : 'Mostra'} progetti conclusi (${fin.length})`, 'txt') : ''}
      <details><summary>Storico</summary><ul>${V.storico.filter(s => s.convId === c.id).map(s => `<li>${it(s.data)}, ${esc(s.chi)}: ${esc(s.testo)}</li>`).join('')}</ul></details>`;
  }
  function progetto(c, p, convOk) {
    const k = p.stato === 'completa', z = p.concluso, m = p.modifica, b = (a, t, x = '', y = '') => `<button class="${x}" data-a="${a}" ${y}>${t}</button>`;
    return `<article class="prog" data-p="${p.id}"><h3><span class="dot ${z ? 'off' : p.stato}"></span>${esc(p.titolo)}</h3><p>${p.classi.length > 1 ? 'Classi' : 'Classe'} ${esc(nomi(p))} (${p.as}), ${esc(p.ore)} ore, dal ${it(p.inizio)} al ${it(p.fine)}<br><span class="dim">${esc(p.codice)}, ${k ? (z ? 'concluso il ' + it(z) : 'completo') + ', Prot. ' + esc(p.prot) + ' del ' + it(p.protData) : 'in corso, lo prepara ' + esc(p.tutor)}${p.oreInserite ? `, ore inserite per ${p.oreInserite} studenti` : ''}</span></p>
      ${p.link ? `<p>Link per le famiglie: <a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.link)}</a></p>` : ''}
      <div class="row">${k ? '' : (!p.carica ? '' : (p.haDoc ? b('pDoc', 'Apri il documento') + b('pPdf', 'Scarica il PDF da firmare', '', convOk ? '' : 'disabled') : m ? b('pRicrea', 'Crea il documento') : '') + b('pCarica', 'Carica il definitivo', 'main', convOk && p.haDoc ? '' : 'disabled'))}
      ${k && !z && p.carica ? (p.link ? '' : b('pLink', 'Crea il link per le famiglie', 'main')) : ''}${!z && m ? b('pReg', 'Comunicazione registro') : ''}${k && m && !z && p.inizio <= V.oggi ? b('pOre', 'Inserisci le ore') : ''}${k && m && !z && p.fine <= V.oggi ? b('pConcludi', 'Concludi', '', p.oreInserite ? '' : 'disabled') : ''}${z && m ? b('pOre', 'Correggi le ore', 'txt') : ''}${z && scrive() && viva(c) ? b('pRipeti', 'Riattiva per nuova classe') : ''}
      ${k ? b('pFile', 'Scarica il definitivo', 'txt') : ''}${p.link && p.carica ? b('pRitira', 'Ritira il link', 'txt') : ''}${k && !z && m ? b('pRiapri', 'Riapri per correggere', 'txt') : ''}${!k && m ? b('pModifica', 'Modifica dati', 'txt') + (p.haDoc ? b('pRicrea', 'Ricrea il documento', 'txt') : '') + b('pElimina', 'Elimina', 'txt') : ''}</div>
      ${!k && !convOk ? '<small>Il documento si può già completare. Si firma e si carica quando la convenzione è completa: il protocollo della convenzione viene inserito da solo.</small>' : ''}${k && !z && m && p.fine <= V.oggi && !p.oreInserite ? '<small>Le attività sono finite: inserisci le ore, poi puoi concluderlo.</small>' : ''}</article>`;
  }

  const ordina = l => [...l].sort((a, b) => b.as.localeCompare(a.as) || a.nome.localeCompare(b.nome));
  const bottoni = (l, s, a) => `<div class="scelte" style="margin:14px 0">${l.map(k => `<button data-${a}="${k.id}" class="${k.id === s ? 'main' : ''}" aria-pressed="${k.id === s}">${esc(k.nome)} <small style="color:inherit">${k.as}</small></button>`).join('')}</div>`;
  function pagClassi() {
    const chiuse = V.classi.filter(x => x.archiviata).length;
    if (V.classi.find(x => x.id === classe)?.archiviata) archivio = true;
    const l = ordina(V.classi).filter(x => archivio || !x.archiviata), k = l.find(x => x.id === classe) || l.find(x => x.studenti) || l[0]; classe = k?.id;
    let t = '';
    if (k?.studenti) {
      const s = k.studenti;
      t = `${k.archiviata ? `<p class="nota"><b>In archivio dal ${it(k.archiviata)}.</b> Nomi e ore si consultano, ma non si modificano.</p>` : ''}<div class="row">${k.archiviata ? (V.utente.ruolo === 'gruppo' ? '<button data-a="kRipristina">Ripristina per correggere</button>' : '') : staff() ? '<button data-a="kModifica">Aggiungi studenti o modifica</button><button data-a="kPrec">Ore anni precedenti</button>' + (+k.nome[0] < 5 ? '<button data-a="kPassa">Passa all’anno dopo</button>' : '<button data-a="kArchivia">Archivia ora</button>') + (V.progetti.some(p => p.classi.includes(k.id)) ? '' : '<button class="txt" data-a="kElimina">Elimina classe</button>') : ''}${s.length ? '<button data-a="kCsv">Scarica per Excel</button>' : ''}</div>
      ${s.length ? `<div class="tab"><table><thead><tr><th>Studente</th><th class="n">Anni precedenti</th><th class="n">Totale triennio</th><th class="n">Mancano a ${esc(k.minimo)}</th><th></th></tr></thead><tbody>${s.map(x => `<tr><td>${esc(x.cognome)} ${esc(x.nome)}</td><td class="n">${n(x.orePrec)}</td><td class="n">${n(x.totale)}</td><td class="n">${n(Math.max(0, k.minimo - x.totale))}</td><td class="dim">${x.bocciato ? 'Bocciato' : x.escluse ? n(x.escluse) + ' ore non conteggiate' : ''}${staff() && !k.archiviata && !x.oreClasse ? ` <button class="txt" data-togli="${x.id}" aria-label="Togli ${esc(x.cognome)} ${esc(x.nome)}">Togli</button>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="dim">“Anni precedenti” sono le ore fatte prima del gestionale.</p>` : '<p class="nota">Non ci sono ancora studenti.</p>'}`;
    } else if (k) t = `<p class="nota">${k.quanti} studenti. Vedi nomi e ore delle classi in cui hai un progetto.</p>`;
    $('#app').innerHTML = `<section class="uno"><div class="capo" style="margin-top:0"><h2>Classi e ore</h2>${staff() || scrive() ? `<div class="row"><button class="main" data-a="kImporta">Importa classi</button>${staff() ? '<button data-a="kNuova">Nuova classe</button>' : ''}</div>` : ''}</div>${l.length ? bottoni(l, classe, 'k') : '<p class="nota">Non ci sono ancora classi: importale da Classroom o dal registro.</p>'}${chiuse ? `<button class="txt" data-a="archivio">${archivio ? 'Nascondi' : 'Mostra'} archivio (${chiuse})</button>` : ''}${t}</section>`;
  }
  const n = x => String(x).replace('.', ',');

  function pagBocciati() {
    const l = ordina(V.classi).filter(k => k.studenti?.length), k = l.find(x => x.id === classeB) || l.find(x => x.as < V.as) || l[0]; classeB = k?.id;
    const y = k && +k.as.slice(5), dopo = k && y + '/' + (y + 1), dove = s => V.classi.find(x => x.as === dopo && x.studenti?.some(z => z.id === s.id))?.nome || '';
    $('#app').innerHTML = `<section class="uno"><h2>Correggi bocciati</h2><p style="margin-top:10px;max-width:70ch">Scegli la classe in cui lo studente è stato bocciato e metti la spunta. Le ore di quell’anno restano nell’archivio ma non entrano più nel totale del triennio.</p>
      ${k ? `${bottoni(l, classeB, 'kb')}<form id="bocciati"><div class="tab"><table><thead><tr><th>Bocciato</th><th>Studente</th><th class="n">Ore in ${esc(k.nome)}</th><th class="n">Totale valido</th><th>Classe nel ${dopo}</th></tr></thead><tbody>${k.studenti.map(s => `<tr data-s="${s.id}"><td><input type="checkbox" id="b-${s.id}" ${s.bocciato ? 'checked' : ''}></td><td><label for="b-${s.id}">${esc(s.cognome)} ${esc(s.nome)}</label></td><td class="n">${n(s.oreClasse)}</td><td class="n" data-tot="${s.totale}" data-qui="${s.oreClasse}" data-era="${s.bocciato ? 1 : ''}">${n(s.totale)}</td><td><input data-nuova value="${esc(dove(s))}" placeholder="${esc(k.nome)}" maxlength="4" aria-label="Classe di ${esc(s.cognome)} nel ${dopo}" ${s.bocciato ? '' : 'disabled'}></td></tr>`).join('')}</tbody></table></div>
      <p class="dim">La classe nuova è facoltativa: se la scrivi, lo studente viene iscritto lì. Se era già passato all’anno successivo, viene spostato.</p><div><button class="main">Salva correzioni</button></div></form>` : '<p class="nota">Non ci sono ancora classi con studenti.</p>'}</section>`;
    const f = $('#bocciati'); if (!f) return;
    f.onchange = e => {
      const r = e.target.closest('tr'), s = $('[type=checkbox]', r).checked, t = $('[data-tot]', r), i = $('[data-nuova]', r);
      if (e.target.type !== 'checkbox') return;
      i.disabled = !s;
      // Chi era già stato fatto passare torna, come proposta, nella stessa sezione che ripete.
      i.value = s && i.defaultValue && i.defaultValue[0] !== k.nome[0] ? k.nome : i.defaultValue;
      t.textContent = n(+t.dataset.tot + (t.dataset.era ? (s ? 0 : +t.dataset.qui) : (s ? -t.dataset.qui : 0)));
    };
    f.onsubmit = e => {
      e.preventDefault();
      const righe = $$('tbody tr', f).map(r => ({ studId: r.dataset.s, bocciato: $('[type=checkbox]', r).checked, nuova: $('[data-nuova]', r).disabled ? '' : $('[data-nuova]', r).value, era: !!$('[data-era]', r).dataset.era })).filter(r => r.bocciato || r.era);
      if (righe.length) fai('bocciatiSalva', { id: k.id, righe }, 'Correzioni salvate'); else toast('Non hai segnato nessuno.');
    };
  }

  /* ---------- finestre ---------- */
  const D = $('#dlg');
  const F = (l, nome, v, x = '', w = '') => `<label class="${w}">${l}<input name="${nome}" value="${esc(v)}" ${x}></label>`;
  const piede = t => `<div class="row"><button class="main">${t}</button><button type="button" data-x>Chiudi</button></div>`;
  function finestra(html, salva) {
    $('#toast').hidden = true; D.onchange = null;
    D.innerHTML = `<form novalidate>${html}<p class="err" id="err" role="alert"></p></form>`; const f = D.firstChild;
    $$('[data-x]', D).forEach(b => b.onclick = () => D.close());
    f.onsubmit = async e => {
      e.preventDefault(); const er = $('#err'), bad = [...f.elements].find(x => x.willValidate && !x.checkValidity());
      if (bad) { er.textContent = `Controlla “${(bad.closest('label')?.firstChild.textContent || 'questo campo').replace(' *', '').trim()}”: ${bad.validity.valueMissing ? 'manca il valore.' : bad.title || 'il valore non è valido.'}`; bad.focus(); return; }
      const b = $('.main', f); b.disabled = true; er.textContent = '';
      try { await salva?.(Object.fromEntries(new FormData(f)), f); if (f.isConnected) D.close(); disegna(); }
      catch (x) { if (f.isConnected) er.textContent = messaggio(x); else toast(messaggio(x)); }
      finally { b.disabled = false; }
    };
    if (!D.open) D.showModal(); D.scrollTop = 0; return f;
  }
  const chiedi = (tit, txt, bott, op, d, fatto) => finestra(`<h2>${tit}</h2><p>${txt}</p>${piede(bott)}`, async () => { const r = await api(op, d); toast(r.avviso || fatto); });

  const anni = (s, k) => piu((+s.slice(0, 4) + k) + s.slice(4).replace('-02-29', '-03-01'), -1);
  function convForm(c, nome = '', da) {
    const nuova = !c, oggi = V.oggi;
    if (da) { const i = da.fine >= oggi ? piu(da.fine, 1) : oggi; c = { ...da, id: '', rinnovoDi: da.id, inizio: i, fine: anni(i, 3), tutor: V.utente.nome }; }
    c ??= { ente: nome, tipo: 'ext', inizio: oggi, fine: anni(oggi, 3), tutor: V.utente.nome };
    const dur = [1, 2, 3].find(y => anni(c.inizio, y) === c.fine) || 'x';
    finestra(`<h2>${da ? 'Rinnova convenzione' : nuova ? 'Nuova convenzione' : 'Modifica dati'}</h2>${da ? `<p>Prende il posto di <b>${esc(da.codice)}</b>, valida fino al ${it(da.fine)}. I dati sono già riportati: controllali.</p>` : ''}
      <fieldset><legend>Tipo di convenzione</legend>${Object.entries(TIPI).map(([k, v]) => `<label class="opt"><input type="radio" name="tipo" value="${k}"${c.tipo === k ? ' checked' : ''}><span>${v[0]}<small>${v[1]}</small></span></label>`).join('')}</fieldset>
      <div class="f">${F('Nome dell’ente *', 'ente', c.ente, 'required maxlength="90"', 'wide')}${F('Data inizio *', 'inizio', c.inizio, 'type="date" required')}<label>Durata<select name="dur">${['Annuale', 'Biennale', 'Triennale'].map((t, i) => `<option value="${i + 1}"${dur === i + 1 ? ' selected' : ''}>${t}`).join('')}<option value="x"${dur === 'x' ? ' selected' : ''}>Altra data di fine</select></label><span id="fx">${F('Data fine', 'fine', c.fine, 'type="date"')}</span>${F('Tutor di progetto *', 'tutor', c.tutor, 'required')}</div>
      <fieldset id="dati"><legend>Dati dell’ente per il modello</legend><small>Se qualcosa manca puoi creare lo stesso la convenzione. Lo aggiungi dopo nel documento online, prima della firma.</small><div class="f">${F('Sede legale', 'sede', c.sede, '', 'wide')}${F('Codice fiscale o partita IVA', 'cf', c.cf)}${F('Codice ATECO', 'ateco', c.ateco)}${F('Categoria merceologica', 'merc', c.merc)}${F('Rappresentante che firma', 'rapp', c.rapp)}${F('Ruolo, solo se non è il legale rappresentante', 'ruolo', c.ruolo)}${F('Nato/a a', 'natoA', c.natoA)}${F('Nato/a il', 'natoIl', c.natoIl, 'type="date"')}${F('Codice fiscale del rappresentante', 'cfRapp', c.cfRapp)}<span id="pj">${F('Progetto previsto a scuola', 'progetto', c.progetto)}</span></div></fieldset>${piede(da ? 'Avvia rinnovo' : nuova ? 'Crea convenzione' : 'Salva')}`,
      async v => {
        const r = await api('convSalva', { ...v, fine: v.dur === 'x' ? v.fine : anni(v.inizio, +v.dur), id: c.id || '', rev: c.rev, rinnovoDi: da?.id || '' });
        sel = r.id; aperto = true; cerca = ''; toast(r.avviso || (nuova ? 'Convenzione in corso: il documento è pronto nel Drive.' : 'Dati salvati'));
      });
    const s = () => { const t = $('[name=tipo]:checked', D).value; $('#fx').hidden = $('[name=dur]', D).value !== 'x'; $('#dati').hidden = t === 'ente'; $('#pj').hidden = t !== 'int'; };
    D.onchange = s; s();
  }
  const PROT = () => `<div class="f">${F('Numero di protocollo *', 'prot', '', 'required pattern="\\s*\\d{1,7}(\\/[UuEe])?\\s*" placeholder="0001234/U" title="scrivi solo il numero, ad esempio 0001234/U."')}${F('Data del protocollo *', 'protData', V.oggi, `type="date" required max="${V.oggi}" title="non può essere futura."`)}</div>`;
  async function leggiFile(f) {
    const x = f.elements.file.files[0];
    if (!x) throw new Avviso('Scegli il file da caricare.');
    if (x.size > 10e6) throw new Avviso('Il file supera i 10 MB: riduci la scansione e riprova.');
    return { nome: x.name, b64: await b64(x) };
  }
  const carica = (tit, txt, op, x, fatto) => finestra(`<h2>${tit}</h2><p>${txt}</p><label class="l">PDF firmato<input name="file" type="file" accept=".pdf"></label>${PROT()}${piede('Carica')}`, async (v, f) => { const r = await api(op, { id: x.id, rev: x.rev, prot: v.prot, protData: v.protData, file: await leggiFile(f) }); toast(r.avviso || fatto); });
  function linkForm(p) {
    finestra(`<h2>Link per le famiglie</h2><p>Il link apre la copia di <b>${esc(p.titolo)}</b> senza firme. Chiunque abbia il link potrà leggerla. Il PDF firmato resta nel Drive riservato.</p><div><button type="button" id="copiaPdf">Scarica la copia e controllala</button></div><label class="opt"><input type="checkbox" name="ok"><span>Ho controllato la copia<small>Non contiene l’elenco degli studenti, codici fiscali di persone o dati di nascita.</small></span></label>${piede('Crea il link')}`,
      async v => { if (!v.ok) throw new Avviso('Controlla la copia e metti la spunta.'); await api('progPubblica', { id: p.id, rev: p.rev, controllato: true }); toast('Link creato: ora puoi preparare la comunicazione per il registro.'); });
    $('#copiaPdf').onclick = () => apriFile('prog', p.id, 'copia');
  }

  function progForm(c, p, da) {
    const nuovo = !p, i = c.inizio > V.oggi ? c.inizio : V.oggi, e = piu(i, 30);
    const base = { modo: 'classe', tutor: V.utente.nome, inizio: i, fine: e < c.fine ? e : c.fine, classi: [] };
    p ??= da ? { ...da, ...base, id: '', rev: '', studenti: '' } : { ...base, titolo: c.progetto };
    finestra(`<h2>${da ? 'Riattiva per una nuova classe' : nuovo ? 'Nuovo progetto formativo' : 'Modifica progetto'}</h2><p>${da ? `Riparti da <b>${esc(da.titolo)}</b>, che resta tra i conclusi. ` : ''}Convenzione <b>${esc(c.codice)}</b>, valida dal ${it(c.inizio)} al ${it(c.fine)}.</p>
      <div class="f">${F('Titolo *', 'titolo', p.titolo, 'required maxlength="120"', 'wide')}${F('Dal *', 'inizio', p.inizio, 'type="date" required')}${F('Al *', 'fine', p.fine, 'type="date" required')}${F('Ore totali per studente *', 'ore', p.ore, 'type="number" min="1" max="400" step="0.25" required title="inserisci un numero tra 1 e 400."')}</div>
      <fieldset><legend>Classi *</legend><div class="scelte" id="cl"></div></fieldset>
      <div class="f">${F('Tutor di progetto *', 'tutor', p.tutor, 'required')}${F('Numero di studenti', 'studenti', p.studenti, 'type="number" min="1" max="400" placeholder="Tutta la classe"')}${F('Tutor dell’ente', 'tutorEst', p.tutorEst)}${F('E-mail del tutor dell’ente', 'mailEst', p.mailEst, 'type="email" title="controlla l’indirizzo."')}${F(c.tipo === 'int' ? 'Aula o laboratorio' : 'Sede di svolgimento', 'luogo', p.luogo, '', 'wide')}</div>${piede(nuovo ? 'Crea progetto' : 'Salva')}`,
      async (v, f) => { const r = await api('progSalva', { ...v, modo: 'classe', classi: new FormData(f).getAll('classi'), id: p.id || '', rev: p.rev, convId: c.id }); sel = c.id; toast(r.avviso || (nuovo ? 'Progetto creato: il documento è pronto nel Drive.' : 'Progetto salvato')); });
    let scelte = new Set(p.classi), as;
    const s = () => { const d = $('[name=inizio]', D).value, a = d ? annoScolastico(d) : V.as; if (a === as) return; as = a; const l = ordina(V.classi).filter(k => k.as === a && !k.archiviata); $('#cl').innerHTML = l.map(k => `<label class="opt"><input type="checkbox" name="classi" value="${k.id}"${scelte.has(k.id) ? ' checked' : ''}><span>${esc(k.nome)}</span></label>`).join('') || `<p class="nota">Nel ${a} non ci sono ancora classi: importale da “Classi e ore”.</p>`; };
    D.onchange = s; s();
  }
  function comunicazione(c, p) {
    const L = [`Gentili famiglie, nell’ambito della Formazione Scuola-Lavoro gli studenti parteciperanno al progetto “${p.titolo}”, realizzato con ${c.ente}.`,
      `Le attività si svolgono ${c.tipo === 'int' ? 'a scuola' : 'presso ' + c.ente}${p.luogo ? ' (' + p.luogo + ')' : ''} dal ${it(p.inizio)} al ${it(p.fine)}, per un totale di ${n(p.ore)} ore. Il progetto formativo${p.prot ? ' (Prot. ' + p.prot + ' del ' + it(p.protData) + ')' : ''} si può leggere qui: ${p.link || '[link da creare]'}`,
      'Con la spunta a questa comunicazione il genitore, o chi ne fa le veci, dichiara: “Ho letto il progetto formativo e autorizzo mio/a figlio/a a partecipare alle attività previste”.',
      'La spunta è necessaria prima dell’inizio delle attività. Gli studenti maggiorenni confermano la propria adesione.'];
    const t = `Oggetto: autorizzazione alla Formazione Scuola-Lavoro, “${p.titolo}”\n\n${L.join('\n\n')}\n\nIl tutor di progetto\n${p.tutor}`;
    finestra(`<h2>Comunicazione per il registro</h2>${p.link ? '' : '<p class="nota"><b>Manca il link per le famiglie.</b> Crealo dopo aver caricato il progetto con il protocollo, poi pubblica la comunicazione.</p>'}<div class="msg">${esc(t)}</div><div class="row"><button type="button" class="main" id="copia">Copia testo</button><button type="button" data-x>Chiudi</button></div><h3>Come pubblicarla</h3><ol><li>Apri il registro Axios e crea una comunicazione per: ${esc(nomi(p))}.</li><li>Incolla il testo.</li><li>Chiedi la spunta dei genitori, e degli studenti se maggiorenni.</li><li>Prima dell’inizio (${it(p.inizio)}) controlla che ci siano tutte le spunte.</li></ol>`);
    $('#copia').onclick = async () => { try { await navigator.clipboard.writeText(t); $('#copia').textContent = 'Testo copiato'; } catch { $('#err').textContent = 'Copia non riuscita: seleziona il testo e copialo a mano.'; } };
  }
  function oreForm(p) {
    const st = p.classi.flatMap(i => { const k = V.classi.find(x => x.id === i); return (k.studenti || []).map(s => ({ ...s, k: k.nome })); }), gia = s => V.ore.find(o => o.progId === p.id && o.studId === s.id)?.ore ?? '';
    finestra(`<h2>Ore di ${esc(p.titolo)}</h2><p>Scrivi le ore svolte da ciascuno, al massimo ${n(p.ore)}. Lascia vuoto chi non ha partecipato.</p><div><button type="button" id="tutti">Metti ${n(p.ore)} ore a chi è vuoto</button></div><div class="tab"><table><thead><tr><th>Studente</th><th>Classe</th><th>Ore</th></tr></thead><tbody>${st.map(s => `<tr><td><label for="o-${s.id}">${esc(s.cognome)} ${esc(s.nome)}</label></td><td>${esc(s.k)}</td><td><input id="o-${s.id}" data-o="${s.id}" type="number" min="0" max="${esc(p.ore)}" step="0.25" value="${esc(gia(s))}"></td></tr>`).join('')}</tbody></table></div>${st.length ? piede('Salva le ore') : '<p class="nota">La classe non ha ancora studenti.</p>' + '<div><button type="button" data-x>Chiudi</button></div>'}`,
      async () => { await api('oreSalva', { id: p.id, rev: p.rev, righe: $$('[data-o]', D).map(i => ({ studId: i.dataset.o, ore: i.value })) }); toast('Ore salvate'); });
    $('#tutti').onclick = () => $$('[data-o]', D).forEach(i => { if (i.value === '') i.value = p.ore; });
  }
  function classeForm(k) {
    finestra(`<h2>${k ? 'Classe ' + esc(k.nome) : 'Nuova classe'}</h2><div class="f">${F('Classe *', 'nome', k?.nome, 'required placeholder="4E" maxlength="5"')}${F('Anno scolastico *', 'as', k?.as || V.as, 'required pattern="\\d{4}/\\d{4}" title="scrivilo così: 2026/2027."')}${F('Ore minime nel triennio *', 'minimo', k?.minimo || 150, 'type="number" min="0" max="400" required')}</div><small>150 per i tecnici, 90 per i licei.</small><label class="l">Studenti da aggiungere, uno per riga<textarea name="nuovi" placeholder="Rossi; Anna&#10;De Luca; Marco"></textarea></label><small>Puoi incollare due colonne copiate da Excel. Servono solo cognome e nome.</small>${piede('Salva')}`,
      async v => { const r = await api('classeSalva', { ...v, id: k?.id || '' }); classe = r.id; toast(r.avviso || 'Classe salvata'); });
  }
  /* Importazione: prima si raccoglie l'elenco (testo, file o Classroom), poi si controlla in anteprima, infine si salva. */
  const campiAnno = () => F('Anno scolastico *', 'as', V.as, 'required pattern="\\d{4}/\\d{4}" title="scrivilo così: 2026/2027."') + F('Ore minime nel triennio *', 'minimo', 150, 'type="number" min="0" max="400" required');
  function importaForm() {
    finestra(`<h2>Importa classi</h2><p>Copia l’elenco dal registro o da un foglio e incollalo qui. Vanno bene anche più classi insieme.</p>
      <div class="f">${campiAnno()}</div>
      ${PROVA || CLASSROOM ? '<div><button type="button" id="room">Prendi da Classroom</button></div>' : ''}
      <label class="l">Elenco<textarea name="testo" rows="8" placeholder="Classe&#9;Cognome&#9;Nome&#10;4E&#9;Rossi&#9;Anna&#10;4F&#9;De Luca&#9;Marco"></textarea></label>
      <label class="l">Oppure un file CSV<input type="file" id="csvf" accept=".csv,.txt,.tsv"></label>
      <div class="f">${F('Classe, se non è scritta nell’elenco', 'classe', '', 'maxlength="5" placeholder="4E"')}</div>
      <small>Si tengono solo classe, cognome e nome: date di nascita, codici fiscali e altre colonne vengono ignorati e non lasciano questo computer. Da Excel: apri il file, copia le righe e incollale.</small>${piede('Continua')}`,
      async v => {
        const righe = FSL.leggiElenco(v.testo, v.classe);
        if (!righe.length) throw new Avviso('Non trovo studenti: incolla almeno cognome e nome, uno studente per riga.');
        anteprima(righe, v.as, v.minimo);
      });
    $('#csvf').onchange = async e => {
      const x = e.target.files[0]; if (!x) return;
      if (/\.xlsx?$/i.test(x.name)) { $('#err').textContent = 'È un file Excel: aprilo, copia le righe e incollale qui sopra.'; return; }
      const buf = await x.arrayBuffer(); let t;
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); }
      $('[name=testo]', D).value = t;
    };
    $('#room')?.addEventListener('click', vaiAClassroom);
  }
  // Il nome del corso spesso contiene la classe: “TPSIT 4E”, “4 E Informatica”.
  const classeDaCorso = c => FSL.siglaClasse(c.sezione) || FSL.siglaClasse((/(?:^|[^\dA-Za-z])([1-5]\s*[ª°^]?\s*[A-Z]{1,3}(?![A-Za-z\d]))/.exec(c.nome) || [])[1]);
  // Ogni docente legge i propri corsi con il proprio account, in una pagina a parte che poi riporta qui.
  async function vaiAClassroom() {
    $('#room').disabled = true;
    try {
      if (PROVA) return corsiForm(FSLDemo.CORSI);
      const { passaggio } = await api('passaggioApri');
      location.href = CLASSROOM + '?passaggio=' + passaggio;
    } catch (e) { if ($('#room')) { $('#room').disabled = false; $('#err').textContent = messaggio(e); } }
  }
  async function daClassroom() {
    history.replaceState(null, '', location.pathname + location.search);
    sez = 'classi'; disegna();
    try { corsiForm((await api('passaggioPrendi')).corsi); } catch (e) { toast(messaggio(e)); }
  }
  function corsiForm(corsi) {
    finestra(`<h2>Corsi di Classroom</h2><p>Controlla a quale classe corrisponde ogni corso. Nel passaggio dopo vedi gli studenti.</p><div class="f">${campiAnno()}</div>
      <div class="tab"><table><thead><tr><th>Corso</th><th class="n">Studenti</th><th>Classe</th></tr></thead><tbody>${corsi.map((c, i) => `<tr data-c="${i}"><td>${esc(c.nome)}${c.sezione ? ' <span class="dim">' + esc(c.sezione) + '</span>' : ''}</td><td class="n">${c.studenti.length}</td><td><input data-cl value="${esc(classeDaCorso(c))}" maxlength="5" placeholder="4E" aria-label="Classe di ${esc(c.nome)}"></td></tr>`).join('')}</tbody></table></div>${piede('Continua')}`,
      async (v, f) => {
        const righe = [];
        $$('[data-c]', f).forEach(r => {
          const c = corsi[r.dataset.c], classe = FSL.siglaClasse($('[data-cl]', r).value);
          if (!classe) throw new Avviso(`Scrivi la classe di “${c.nome}”, per esempio 4E.`);
          c.studenti.map(s => ({ classe, cognome: FSL.maiuscole(s.cognome), nome: FSL.maiuscole(s.nome) })).forEach(s => {
            if (!righe.some(x => x.classe === classe && norm(x.cognome + ' ' + x.nome) === norm(s.cognome + ' ' + s.nome))) righe.push({ ...s, dubbio: !s.cognome || !s.nome });
          });
        });
        if (!righe.length) throw new Avviso('In questi corsi non ci sono studenti.');
        righe.sort((a, b) => a.classe.localeCompare(b.classe) || a.cognome.localeCompare(b.cognome, 'it'));
        anteprima(righe, v.as, v.minimo);
      });
  }
  function anteprima(righe, as, minimo) {
    const daVedere = r => r.dubbio || !r.classe, dubbi = righe.filter(daVedere).length;
    const i = (n, v, t) => `<td><input data-n="${n}" value="${esc(v)}" aria-label="${t}"${n === 'classe' ? ' maxlength="5" size="5"' : ''}></td>`;
    finestra(`<h2>Controlla prima di importare</h2><p>${righe.length === 1 ? 'Uno studente' : righe.length + ' studenti'} per il ${esc(as)}. Correggi qui gli errori e togli la spunta a chi non va importato.</p>
      ${dubbi ? `<p class="nota"><b>${dubbi === 1 ? 'Una riga è da controllare, segnata' : dubbi + ' righe sono da controllare, segnate'} in giallo</b>: manca un dato oppure non è chiaro dove finisce il cognome.</p>` : ''}
      <div><button type="button" id="inverti">Scambia cognome e nome a tutti</button></div>
      <div class="tab"><table id="ant"><thead><tr><th></th><th>Classe</th><th>Cognome</th><th>Nome</th></tr></thead><tbody>${righe.map(r => `<tr${daVedere(r) ? ' class="dubbio"' : ''}><td><input type="checkbox" checked aria-label="Importa ${esc(r.cognome)} ${esc(r.nome)}"></td>${i('classe', r.classe, 'Classe')}${i('cognome', r.cognome, 'Cognome')}${i('nome', r.nome, 'Nome')}</tr>`).join('')}</tbody></table></div>${piede('Importa')}`,
      async (v, f) => {
        const scelte = $$('tbody tr', f).filter(r => $('[type=checkbox]', r).checked).map(r => Object.fromEntries($$('[data-n]', r).map(x => [x.dataset.n, x.value])));
        const r = await api('importa', { as, minimo, righe: scelte });
        if (r.id) classe = r.id;
        toast(r.avviso);
      });
    $('#inverti').onclick = () => $$('#ant tbody tr').forEach(r => { const a = $('[data-n=cognome]', r), b = $('[data-n=nome]', r); [a.value, b.value] = [b.value, a.value]; });
  }
  function precForm(k) {
    finestra(`<h2>Ore anni precedenti, ${esc(k.nome)}</h2><p>Solo le ore valide fatte prima del gestionale: per chi ha ripetuto, non contare l’anno della bocciatura.</p><div class="tab"><table><tbody>${k.studenti.map(s => `<tr><td><label for="r-${s.id}">${esc(s.cognome)} ${esc(s.nome)}</label></td><td><input id="r-${s.id}" data-o="${s.id}" type="number" min="0" max="600" step="0.25" value="${s.orePrec}"></td></tr>`).join('')}</tbody></table></div>${piede('Salva')}`,
      async () => { await api('orePrec', { id: k.id, righe: $$('[data-o]', D).map(i => ({ studId: i.dataset.o, ore: i.value })) }); toast('Ore salvate'); });
  }
  function passaForm(k) {
    const y = +k.as.slice(5), l = k.studenti.filter(s => !s.bocciato);
    finestra(`<h2>Da ${esc(k.nome)} a ${+k.nome[0] + 1}${esc(k.nome.slice(1))}</h2><p>Gli studenti con la spunta passano nella classe del ${y}/${y + 1} con le ore già fatte. Per chi è stato bocciato usa prima “Correggi bocciati”.</p><fieldset>${l.map(s => `<label class="opt"><input type="checkbox" name="s" value="${s.id}" checked><span>${esc(s.cognome)} ${esc(s.nome)}</span></label>`).join('')}</fieldset>${piede('Crea la nuova classe')}`,
      async (v, f) => { const r = await api('classePassaggio', { id: k.id, studenti: new FormData(f).getAll('s') }); classe = r.id; toast('Classe creata'); });
  }
  async function csv(k) {
    try {
      const t = (await api('tabella', { id: k.id })).righe;
      const c = x => typeof x === 'number' ? n(x) : '"' + String(x).replace(/^[=+\-@]/, '\'$&').replace(/"/g, '""') + '"';
      await scarica(new Blob(['\ufeff' + t.map(r => r.map(c).join(';')).join('\r\n')], { type: 'text/csv' }), `Ore_FSL_${k.nome}_${asCartella(k.as)}.csv`);
    } catch (e) { toast(messaggio(e)); }
  }
  async function apriFile(tipo, id, cosa) { try { const r = await api('file', { tipo, id, cosa }); await scarica(new Blob([byte(r.b64)], { type: 'application/pdf' }), r.nome); if (r.avviso) toast(r.avviso); } catch (e) { toast(messaggio(e)); } }

  /* ---------- pulsanti ---------- */
  const A = {
    nuova: () => convForm(null, cerca.trim()), spente() { spente = !spente; lista(); }, finiti() { finiti = !finiti; disegna(); }, indietro() { aperto = false; disegna(); },
    async ricomincia() { FSLDemo.ricomincia(); sel = classe = classeB = null; cerca = ''; await avvia(); toast('Dati di prova ripristinati'); },
    cDoc: c => apriDoc('conv', c.id), cPdf: c => apriFile('conv', c.id, 'bozza'), cRicrea: c => ricrea('conv', c, c.codice), cModifica: c => convForm(c), cRinnova: c => convForm(null, '', c), cVai(c) { sel = rinnovo(c).id; disegna(); }, cFile: c => apriFile('conv', c.id),
    cCarica: c => carica('Carica la convenzione definitiva', `Il PDF firmato di <b>${esc(c.codice)}</b>, già protocollato. Resta nel Drive riservato.`, 'convCarica', c, 'Convenzione completa'),
    cElimina: c => chiedi('Elimina convenzione', `Elimini <b>${esc(c.codice)}</b>. Non si può annullare.`, 'Elimina', 'convElimina', { id: c.id, rev: c.rev }, 'Convenzione eliminata'),
    cDisattiva: c => chiedi('Disattiva convenzione', 'Esce dall’elenco e non accetta nuovi progetti. Si può riattivare.', 'Disattiva', 'convDisattiva', { id: c.id, rev: c.rev }, 'Convenzione disattivata'),
    cRiattiva: c => fai('convRiattiva', { id: c.id, rev: c.rev }, 'Convenzione riattivata'),
    cRiapri: c => chiedi('Riapri per correggere', 'La convenzione torna in corso e il protocollo si cancella dal registro. Il file già archiviato resta nel Drive.', 'Riapri', 'convRiapri', { id: c.id, rev: c.rev }, 'Convenzione riaperta'),
    cProroga: c => finestra(`<h2>Proroga di ${esc(c.ente)}</h2><p>Scadenza attuale: ${it(c.fine)}.</p><div class="f">${F('Nuova scadenza *', 'fine', anni(piu(c.fine, 1), 1), `type="date" required min="${piu(c.fine, 1)}" title="deve essere dopo quella attuale."`)}</div>${PROT()}${piede('Registra proroga')}`, async v => { await api('convProroga', { ...v, id: c.id, rev: c.rev }); toast('Proroga registrata'); }),
    pNuovo: c => progForm(c), pModifica: (c, p) => progForm(c, p), pRipeti: (c, p) => progForm(viva(c), null, p), pDoc: (c, p) => apriDoc('prog', p.id), pPdf: (c, p) => apriFile('prog', p.id, 'bozza'), pRicrea: (c, p) => ricrea('prog', p, p.titolo), pReg: (c, p) => comunicazione(c, p), pOre: (c, p) => oreForm(p), pLink: (c, p) => linkForm(p), pFile: (c, p) => apriFile('prog', p.id),
    pCarica: (c, p) => carica('Carica il progetto definitivo', `Il PDF firmato di <b>${esc(p.titolo)}</b>, già protocollato. Resta nel Drive riservato: il link per le famiglie si crea dopo.`, 'progCarica', p, 'Progetto completo: ora crea il link per le famiglie.'),
    pElimina: (c, p) => chiedi('Elimina progetto', `Elimini <b>${esc(p.titolo)}</b>. Non si può annullare.`, 'Elimina', 'progElimina', { id: p.id, rev: p.rev }, 'Progetto eliminato'),
    pRiapri: (c, p) => chiedi('Riapri per correggere', `Il progetto torna in corso e il protocollo si cancella dal registro.${p.link ? ' Il link per le famiglie smette di funzionare.' : ''}`, 'Riapri', 'progRiapri', { id: p.id, rev: p.rev }, 'Progetto riaperto'),
    pRitira: (c, p) => chiedi('Ritira il link', 'Il link già inviato alle famiglie smette di funzionare.', 'Ritira', 'progRitira', { id: p.id, rev: p.rev }, 'Link ritirato'),
    pConcludi: (c, p) => fai('progConcludi', { id: p.id, rev: p.rev }, 'Progetto concluso'),
    archivio() { archivio = !archivio; if (!archivio && V.classi.find(k => k.id === classe)?.archiviata) classe = null; disegna(); },
    kArchivia: () => chiedi('Archivia la classe', 'Le quinte vanno in archivio da sole il 31 luglio. Se la archivi ora, nomi e ore restano consultabili ma non si modificano più.', 'Archivia', 'classeArchivia', { id: classe }, 'Classe archiviata'),
    kRipristina: () => chiedi('Ripristina la classe', 'La classe torna modificabile. Se il 31 luglio è già passato, tra 30 giorni rientra in archivio da sola.', 'Ripristina', 'classeRipristina', { id: classe }, 'Classe ripristinata'),
    kImporta: () => importaForm(),
    kElimina() { const k = V.classi.find(x => x.id === classe); chiedi('Elimina la classe', `Elimini la <b>${esc(k.nome)}</b> del ${k.as} con i suoi ${k.quanti} studenti. Serve per le classi inserite per errore e non si può annullare.`, 'Elimina', 'classeElimina', { id: classe }, 'Classe eliminata'); },
    kNuova: () => classeForm(), kModifica: () => classeForm(V.classi.find(k => k.id === classe)), kPrec: () => precForm(V.classi.find(k => k.id === classe)), kPassa: () => passaForm(V.classi.find(k => k.id === classe)), kCsv: () => csv(V.classi.find(k => k.id === classe))
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || D.contains(b)) return; const d = b.dataset;
    if (d.vai) { sez = d.vai; if (d.vai === 'conv') { sel = null; aperto = false; } disegna(); }
    else if (d.conv) { sel = d.conv; aperto = true; finiti = false; disegna(); if (innerWidth <= 760) scrollTo(0, 0); }
    else if (d.k) { classe = d.k; disegna(); } else if (d.kb) { classeB = d.kb; disegna(); }
    else if (d.togli) { const s = V.classi.find(k => k.id === classe).studenti.find(x => x.id === d.togli); chiedi('Togli dalla classe', `Togli <b>${esc(s.cognome)} ${esc(s.nome)}</b> da questa classe.`, 'Togli', 'classeTogli', { id: classe, studId: s.id }, 'Studente tolto dalla classe'); }
    else if (b.id === 'esci') { ls.set(GETTONE, null); V = null; ingresso(); }
    else if (d.a) { const c = conv(), p = V.progetti.find(x => x.id === b.closest('[data-p]')?.dataset.p); A[d.a](c, p); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'q') { cerca = e.target.value; lista(); } });
  document.addEventListener('change', async e => { if (e.target.id === 'who') { io = e.target.value; classe = classeB = null; await avvia(); } });
  avvia();
})();
