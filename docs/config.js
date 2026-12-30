// Indirizzo dello script (finisce con /exec). Vuoto = dati di prova, che restano nel browser.
// Aggiungendo ?prova all'indirizzo del sito si usano sempre i dati inventati.
window.FSL_CONFIG = {
  // Applicazione che legge i corsi di Classroom con l'account di chi la apre. Vuoto = il pulsante non compare.
  CLASSROOM_URL: 'https://script.google.com/a/macros/iisgalvanimi.edu.it/s/AKfycbwngZEYF88BPmfXsMqU88JVbr_8Pn1K0Ipf4boS8Hcm5R4xR79tW6Da9MhG9cSyOUI3/exec',
  API_URL: location.search === '?prova' ? '' : 'https://script.google.com/macros/s/AKfycbwjz2hyoKk1bhyiyPOXeIWjSLLZ2x91mudlhDsjmPhTPFHqWnMkfkxIvs3eS2IL2aI/exec'
};
