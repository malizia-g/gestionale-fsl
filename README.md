# Gestionale FSL

- `docs/`: il sito. Non contiene dati. Con `API_URL` vuoto in `docs/config.js` funziona con dati inventati, che restano nel browser.
- `apps-script/`: lo script che collega il sito al Drive e al foglio "Registro FSL".
- `test/`: prove automatiche (`node test/prova.js`).

Il repository è pubblico: qui non vanno mai nomi di studenti, ID del Drive, modelli veri o file firmati. L'ID del Drive si scrive solo nella copia dello script su script.google.com.

Provare in locale: `python3 -m http.server -d docs`, poi aprire http://localhost:8000.

## Installazione

Conviene fare una prima prova con `RADICE` vuoto: lo script crea la cartella "FSL prova" nel tuo Drive e non tocca il Drive FSL.

1. **Script.** Su script.google.com crea un progetto "Gestionale FSL" con l'account della scuola. Nelle impostazioni attiva "Mostra il file manifest appsscript.json". Copia i tre file di `apps-script/`: `Codice.gs`, `Logica.gs`, `appsscript.json`.
2. **Preparazione.** Esegui la funzione `prepara` e accetta le autorizzazioni. Crea le cartelle, il foglio "Registro FSL" e il controllo notturno per l'archivio; l'indirizzo compare nel registro di esecuzione. Si può rieseguire senza perdere dati.
3. **Modelli.** In `00 Modulistica / Modelli del sito` metti tre documenti Google: `convenzione-ministero`, `convenzione-istituto`, `progetto-classe`. Si modificano direttamente nel Drive: basta lasciare i segnaposto tra doppie graffe, come `{{ente}}`. Un segnaposto senza dato diventa una riga da compilare; con il trattino, come `{{-ente}}`, resta vuoto. I modelli veri non vanno nel repository, che è pubblico.
4. **Utenti.** Nel Registro, scheda `utenti`, una riga per persona: e-mail, nome, ruolo.
5. **Pubblicazione.** Esegui il deployment > Nuovo > Applicazione web. Esegui come: Me. Chi ha accesso: Chiunque. Lo script controlla da solo chi entra. Copia l'indirizzo che finisce con `/exec` in `docs/config.js`.
6. **Sito.** In GitHub: Settings > Pages > ramo `main`, cartella `/docs`.

Per passare al Drive condiviso: scrivi il suo ID in `RADICE`, in cima a `Codice.gs`, riesegui `prepara`, ricarica modelli e utenti, pubblica una nuova versione dello stesso deployment. Prima, un gestore del Drive limita l'accesso a "03 Riservato": lì ci sono nomi e ore degli studenti.

## Ruoli

| Ruolo | Che cosa può fare |
|---|---|
| `docente` | Crea convenzioni e progetti, gestisce i propri, inserisce le ore dei propri. Vede i nomi solo delle classi in cui ha un progetto |
| `gruppo` | Tutto, comprese classi, bocciati e correzioni |
| `segreteria` | Apre i documenti in corso, carica i PDF protocollati, registra proroghe, gestisce classi e bocciati |
| `consulta` | Legge soltanto, senza nomi di studenti |

## Accesso di tutti i docenti

Di partenza entra solo chi è nella scheda `utenti`. Con `apriAiDocenti` entrano anche i membri del gruppo mail `docenti`, con il ruolo `docente`; la scheda `utenti` serve allora solo per chi ha un ruolo diverso. `chiudiAiDocenti` torna alla situazione di partenza. `provaGruppo` controlla che l'account dello script possa leggere i membri, senza aprire nulla.

## Come funziona

- **Accesso.** Si scrive l'e-mail della scuola e arriva un codice di 6 cifre. L'accesso dura 30 giorni; per toglierlo a qualcuno si cancella la sua riga in `utenti`.
- **Dirigente.** Nei modelli non compaiono nome, nascita e codice fiscale.
- **Documenti modificabili.** Creando una convenzione o un progetto, lo script copia il modello, lo compila e lo salva in `01 Convenzioni e progetti / Modificabili / ENTE_ANNO`. "Apri il documento" dà il permesso di modifica solo a chi può gestire quella scheda; Google avvisa per e-mail la prima volta. Se poi si cambiano i dati nel sito, il documento resta com'è: si corregge a mano o si usa "Ricrea il documento". Il protocollo della convenzione entra da solo nei progetti ancora in corso.
- **Definitivi.** Sono solo PDF, in `01 Convenzioni e progetti / Definitivi / ENTE_ANNO`. La firma digitale va fatta in formato PDF (PAdES), non .p7m.
- **Link per le famiglie.** Il PDF firmato resta riservato. Quando si carica il progetto definitivo, lo script salva anche una copia senza firme ricavata dal documento: è quella che va alle famiglie. Finisce in una cartella pubblica del Mio Drive di chi ha pubblicato lo script, perché il Drive FSL è chiuso all'esterno.
- **Importare le classi.** In "Classi e ore", "Importa classi": si incolla l'elenco copiato dal registro o da un foglio, oppure si sceglie un CSV, anche con più classi insieme. Si tengono solo classe, cognome e nome. Prima di salvare c'è un'anteprima da correggere; chi è già presente non viene duplicato. Dopo un'importazione grande, i fogli ore nel Drive si completano di notte. Una classe senza progetti si può eliminare.
- **Classroom.** "Prendi da Classroom" apre una seconda applicazione, che gira con l'account di chi la usa e legge solo i suoi corsi. L'elenco torna al gestionale con un codice usa e getta e si controlla prima di salvare. Possono importare anche i docenti; se più docenti importano la stessa classe, chi c'è già non viene duplicato.
- **Bocciati.** Le ore dell'anno concluso con la bocciatura restano in archivio e non entrano nel totale. Togliendo la spunta tornano a contare; la nuova classe invece va corretta a mano.
- **Archivio.** Il 31 luglio tutte le quinte dell'anno passano in archivio da sole: la cartella della classe si sposta da `02 Classi` a `04 Archivio`. Nomi e ore si consultano ancora nel sito, ma non si modificano. Il gruppo può ripristinare una classe: se la data è passata, dopo 30 giorni torna in archivio. Per anticipare c'è "Archivia ora". Convenzioni e progetti restano in `01 Convenzioni e progetti`. Si può segnare un bocciato anche dopo l'archiviazione.
- **Ore.** Il foglio di classe in `02 Classi` è una copia: si corregge dal sito.
- **Scadenze.** Il promemoria del lunedì al gruppo FSL è spento. Si accende con `attivaAvvisi` e si spegne con `fermaAvvisi`.
- **Progetti individuali.** Per ora esclusi (`SOLO_CLASSE` in `docs/logica.js`).

## Collegare Classroom

È un secondo progetto Apps Script, separato perché chi lo apre autorizzi solo la lettura dei propri corsi e non il Drive.

1. Crea il progetto "FSL Classroom" con i tre file di `apps-script-classroom/`.
2. Nell’editor: Esegui il deployment > Nuovo deployment > Applicazione web. Esegui come: Utente che accede all'applicazione web. Chi ha accesso: Tutti in IIS Galvani.
3. Copia l'indirizzo `/exec` in `CLASSROOM_URL`, dentro `docs/config.js`.

Ogni docente autorizza una volta sola. Se la scuola blocca le applicazioni non approvate, l’amministratore deve consentirla, o attivare "Trust internal apps" nella console Google.

## Modificare le regole

Le regole stanno in `docs/logica.js`. Dopo ogni modifica: `node test/copia.js`, `node test/prova.js`, poi ricopia `Logica.gs` nello script e pubblica una nuova versione.
