/* Riempie i segnaposto {{nome}} di un modello .docx e lo restituisce pronto da scaricare.
   {{nome}} vuoto diventa una riga da compilare a mano; {{-nome}} vuoto resta vuoto. */
window.Word = (function () {
  const dec = new TextDecoder(), enc = new TextEncoder();
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt() + ';');

  async function apri(buf) {
    const v = new DataView(buf), out = [];
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Il modello non è un file Word valido.');
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n--;) {
      const met = v.getUint16(p + 10, true), len = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), l = v.getUint32(p + 42, true);
      const nome = dec.decode(new Uint8Array(buf, p + 46, nl)), da = l + 30 + v.getUint16(l + 26, true) + v.getUint16(l + 28, true);
      let b = new Uint8Array(buf, da, len);
      if (met === 8) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      if (!nome.endsWith('/')) out.push([nome, b]);
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return out;
  }
  function chiudi(files) {
    const corpo = [], indice = []; let pos = 0;
    for (const [nome, b] of files) {
      const nm = enc.encode(nome), c = crc(b);
      const testa = centrale => {
        const a = new DataView(new ArrayBuffer(centrale ? 46 : 30)); let o = 0;
        const u4 = x => { a.setUint32(o, x, true); o += 4; }, u2 = x => { a.setUint16(o, x, true); o += 2; };
        u4(centrale ? 0x02014b50 : 0x04034b50); if (centrale) u2(20);
        u2(20); u2(0x800); u2(0); u2(0); u2(0x21); u4(c); u4(b.length); u4(b.length); u2(nm.length); u2(0);
        if (centrale) { u2(0); u2(0); u2(0); u4(0); u4(pos); }
        return new Uint8Array(a.buffer);
      };
      indice.push(testa(true), nm);
      const l = testa(false); corpo.push(l, nm, b); pos += l.length + nm.length + b.length;
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, indice.reduce((s, x) => s + x.length, 0), true); e.setUint32(16, pos, true);
    return new Blob([...corpo, ...indice, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  // Word può spezzare un segnaposto in più pezzi: si ragiona sul testo intero del paragrafo.
  function riempiXml(x, dati) {
    return x.replace(/<w:p[ >](?:(?!<w:p[ >])[\s\S])*?<\/w:p>/g, par => {
      const pezzi = [...par.matchAll(/(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g)], tutto = pezzi.map(m => m[2]).join('');
      if (!tutto.includes('{{')) return par;
      const testi = pezzi.map(m => m[2]), inizio = []; let n = 0;
      for (const t of testi) { inizio.push(n); n += t.length; }
      for (const m of [...tutto.matchAll(/\{\{(-?)(\w+)\}\}/g)].reverse()) {
        const val = String(dati[m[2]] ?? '').trim(), nuovo = xml(val || (m[1] ? '' : '____________________')), a = m.index, b = a + m[0].length;
        for (let i = testi.length; i--;) {
          const da = Math.max(a, inizio[i]) - inizio[i], fin = Math.min(b, inizio[i] + pezzi[i][2].length) - inizio[i];
          if (fin <= da) continue;
          testi[i] = testi[i].slice(0, da) + (inizio[i] + da === a ? nuovo : '') + testi[i].slice(fin);
        }
      }
      let i = 0;
      return par.replace(/(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g, () => '<w:t xml:space="preserve">' + testi[i++] + '</w:t>');
    });
  }
  async function compila(buf, dati) {
    return chiudi((await apri(buf)).map(([n, b]) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n) ? [n, enc.encode(riempiXml(dec.decode(b), dati))] : [n, b]));
  }
  return { compila };
})();
