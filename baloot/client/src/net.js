// اتصال الجلسة: يعيد الاتصال وحده، ويكتشف الخط الميت بنبضة. لا يعيد إرسال أمر قديم أبدًا.
const KEY = 'baloot.me';
export function me() {
  let m = null; try { m = JSON.parse(localStorage.getItem(KEY)); } catch { /* الوضع الخاص */ }
  if (!/^[0-9a-f]{32}$/.test(m?.token)) m = { token: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), name: '' };
  return m;
}
export function saveMe(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* الوضع الخاص */ } }
export async function createRoom() { const r = await fetch('/api/rooms', { method: 'POST' }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()).code; }

export function connect(code, who, { onSync, onNo, onGone, onLink }) {
  let ws = null, dead = false, tries = 0, timer = 0, beat = 0, heard = 0;
  const open = () => {
    clearTimeout(timer); if (dead) return;
    const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}`);
    s.onopen = () => { if (s !== ws) return; heard = Date.now(); s.send(JSON.stringify({ t: 'hello', token: who.token, name: who.name })); };
    s.onmessage = e => {
      if (s !== ws) return; heard = Date.now(); if (e.data === 'pong') return;
      const m = JSON.parse(e.data); if (m.t === 'sync') { tries = 0; onLink(true); onSync(m); } else if (m.t === 'gone') { stop(); onGone(); } else if (m.t === 'no') onNo(m.code);
    };
    s.onclose = e => { if (s !== ws || dead) return; ws = null; if (e.code === 4004) { stop(); return onGone(); } onLink(false); timer = setTimeout(open, Math.min(8000, 500 * 2 ** tries++)); };
  };
  const again = () => { const old = ws; ws = null; old?.close(); onLink(false); open(); };
  beat = setInterval(() => { if (!ws || ws.readyState !== 1) return; if (Date.now() - heard > 25000) return again(); if (Date.now() - heard > 9000) ws.send('ping'); }, 5000);
  const back = () => { if (dead || document.hidden) return; if (!ws || ws.readyState > 1) { tries = 0; open(); } else if (ws.readyState === 1) { const t = Date.now(); ws.send('ping'); setTimeout(() => { if (!dead && ws?.readyState === 1 && heard < t) again(); }, 3000); } };
  const stop = () => { dead = true; clearInterval(beat); clearTimeout(timer); document.removeEventListener('visibilitychange', back); removeEventListener('online', back); const s = ws; ws = null; s?.close(); };
  document.addEventListener('visibilitychange', back); addEventListener('online', back); open();
  return { stop, send: m => { if (ws?.readyState !== 1) return false; ws.send(JSON.stringify(m)); return true; } };
}
