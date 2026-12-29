// Connects the page to the shared feeding log (worker/worker.js). Reading is open, writing needs the PIN.
{
const API = 'https://snake-feeding.ekston2133.workers.dev';
const subs = [];
let state = null, stamp = 0;
const getPin = () => { try { return localStorage.snakePin || ''; } catch { return getPin.kept || ''; } };
const setPin = p => { getPin.kept = p; try { p ? localStorage.snakePin = p : localStorage.removeItem('snakePin'); } catch {} };
const fail = (code, say) => Object.assign(new Error(code), { code, say });
const tell = () => subs.forEach(s => s.next({ docs: state[s.name].map(x => ({ id: x.id, data: () => x.data })) }));

let stale = false;
function offline(on) {
  if (stale === on) return; stale = on;
  dispatchEvent(new CustomEvent('store-stale', { detail: on }));
}
async function pull() {
  const mine = ++stamp;
  try {
    const r = await fetch(API + '/state', { signal: AbortSignal.timeout?.(10000) });
    if (!r.ok) throw 0;
    const s = await r.json();
    if (mine === stamp) { state = s; tell(); }
    offline(false);
  } catch { offline(true); }
}
function askPin(note) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form class="info"><h2>Enter the PIN</h2><p id="pin-note"></p>
      <label for="pin">PIN<input id="pin" type="password" autocomplete="off" required></label>
      <div class="row"><button class="plain">Save on this device</button><button class="plain" type="button" id="pin-no">Cancel</button></div></form>`;
    d.style.width = 'min(420px, calc(100vw - 24px))';
    d.querySelector('#pin-note').textContent = note || 'Anyone can look at this page. Logging a feeding needs the PIN.';
    let out = null;
    d.querySelector('form').onsubmit = e => { e.preventDefault(); out = d.querySelector('#pin').value; d.close(); };
    d.querySelector('#pin-no').onclick = () => d.close();
    d.onclose = () => { d.remove(); done(out); };
    document.body.append(d); d.showModal();
  });
}
async function write(op, path, data) {
  let note = '';
  for (;;) {
    let pin = getPin();
    if (!pin) { pin = await askPin(note); if (!pin) throw fail('cancelled'); }
    let r;
    try {
      r = await fetch(API + '/write', { method: 'POST', body: JSON.stringify({ op, path, data }),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + encodeURIComponent(pin) }, signal: AbortSignal.timeout?.(15000) });
    } catch { throw fail('unavailable', 'Not saved. Check the connection and try again.'); }
    if (r.status === 401) { setPin(''); note = 'That PIN is not right. Please try again.'; continue; }
    if (r.status === 429) throw fail('locked', 'Not saved. Too many wrong PINs, try again in 15 minutes.');
    if (r.status === 503) throw fail('no_pin', 'Not saved. No PIN has been set up for this log yet.');
    if (!r.ok) throw fail('unavailable', 'Not saved. Something went wrong, please try again.');
    setPin(pin); stamp++; state = await r.json(); tell(); offline(false); return;
  }
}
window.snakeStore = {
  collection: name => ({ orderBy() { return this; }, limit() { return this; }, onSnapshot(next) { subs.push({ name, next }); if (state) tell(); } }),
  doc: path => ({ set: d => write('set', path, d), update: d => write('update', path, d), delete: () => write('delete', path) }),
};
pull();
setInterval(() => { if (!document.hidden) pull(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
}
