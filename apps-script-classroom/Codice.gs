/* FSL Classroom: legge i corsi di chi apre la pagina e passa gli elenchi al gestionale.
   Gira con l'account di chi la usa, chiede solo due autorizzazioni di lettura e non conserva nulla. */
var GESTIONALE = 'https://script.google.com/macros/s/AKfycbwjz2hyoKk1bhyiyPOXeIWjSLLZ2x91mudlhDsjmPhTPFHqWnMkfkxIvs3eS2IL2aI/exec';
var SITO = 'https://malizia-g.github.io/gestionale-fsl/';

function doGet(e) {
  var p = String(e && e.parameter && e.parameter.passaggio || ''), t = HtmlService.createTemplateFromFile('Pagina');
  t.passaggio = /^[\w-]{36}$/.test(p) ? p : ''; t.gestionale = GESTIONALE; t.sito = SITO;
  return t.evaluate().setTitle('Corsi di Classroom per il gestionale FSL').addMetaTag('viewport', 'width=device-width,initial-scale=1');
}
function tutte_(leggi, campo) {
  var l = [], t; do { var r = leggi(t); l = l.concat(r[campo] || []); t = r.nextPageToken; } while (t);
  return l;
}
// Le chiama la pagina.
function corsi() {
  return tutte_(function (t) { return Classroom.Courses.list({ teacherId: 'me', courseStates: ['ACTIVE'], pageSize: 50, pageToken: t }); }, 'courses')
    .map(function (c) { return { id: c.id, nome: c.name || '', sezione: c.section || '' }; });
}
function studenti(id) {
  return tutte_(function (t) { return Classroom.Courses.Students.list(String(id), { pageSize: 100, pageToken: t }); }, 'students')
    .map(function (s) { var n = s.profile && s.profile.name || {}; return { cognome: n.familyName || '', nome: n.givenName || '' }; });
}
