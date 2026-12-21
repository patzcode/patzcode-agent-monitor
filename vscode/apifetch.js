// Pedido a la API de un tablero con límite de tiempo: si el servicio no contesta, se corta en vez de quedar en
// «Actualizando…» para siempre, y los fallos de red salen en español (fetch solo dice «fetch failed»).
const LIMIT = 20000;
async function apiFetch(name, url, opts = {}) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(LIMIT) });
    const text = await res.text();  // dentro del límite: también puede colgarse a mitad de la respuesta
    let body = null;
    try { body = JSON.parse(text); } catch (_) {}
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    if (e.name === 'TimeoutError') throw new Error(`${name} no respondió en ${LIMIT / 1000} segundos`);
    const why = e.cause && e.cause.code;
    throw new Error(`Sin conexión con ${name}${why ? ` (${why})` : ''}`);
  }
}
module.exports = { apiFetch };
