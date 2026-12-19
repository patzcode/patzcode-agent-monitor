// Descargar un adjunto de una tarea para guardarlo en el equipo de la ventana (la vista lo guarda con el diálogo de
// descargas). Solo https, hasta 25 MB. Las cabeceras las decide cada tablero: la clave solo va a su propio dominio.
const MAX = 25 * 1024 * 1024;
async function fileFetch(url, headers = {}) {
  try {
    if (new URL(url).protocol !== 'https:') throw new Error('solo https');
    const res = await fetch(url, { redirect: 'follow', headers });
    if (!res.ok) throw new Error(`respondió ${res.status}`);
    if (Number(res.headers.get('content-length')) > MAX) throw new Error('pesa más de 25 MB; ábrelo en el navegador');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX) throw new Error('pesa más de 25 MB; ábrelo en el navegador');
    return { b64: buf.toString('base64'), mime: (res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim() };
  } catch (e) { return { error: e.message || String(e) }; }
}
module.exports = { fileFetch };
