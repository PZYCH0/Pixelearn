function lend(w) {
  w.DecompressionStream = DecompressionStream; w.ReadableStream = ReadableStream; w.TextDecoder = TextDecoder;
  w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {};
  if (!w.Blob.prototype.arrayBuffer) w.Blob.prototype.arrayBuffer = function () {
    return new Promise((res) => { const fr = new w.FileReader(); fr.onload = () => res(fr.result); fr.readAsArrayBuffer(this); });
  };
  w.fetch = (u, o) => {
    if (o && o.body && typeof o.body !== 'string' && o.body.byteLength !== undefined) o = Object.assign({}, o, { body: Buffer.from(new Uint8Array(o.body)) });
    return fetch(new URL(u, w.location.href), o).then(async (r) => {
      const buf = await r.arrayBuffer();
      const text = Buffer.from(buf).toString();
      return { ok: r.ok, status: r.status, json: async () => JSON.parse(text), text: async () => text, arrayBuffer: async () => buf };
    });
  };
  const ES = EventSource;
  w.EventSource = class extends ES { constructor(u) { super(new URL(u, w.location.href).href); } };
  w.EventSource.CLOSED = 2;
  w.__buzz = 0; w.navigator.vibrate = () => { w.__buzz++; return true; };
  w.__plays = 0;
  w.HTMLMediaElement.prototype.play = function () { w.__plays++; this._on = true; return Promise.resolve(); };
  w.HTMLMediaElement.prototype.pause = function () { this._on = false; };
  Object.defineProperty(w.HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !this._on; } });
}
module.exports = lend;
