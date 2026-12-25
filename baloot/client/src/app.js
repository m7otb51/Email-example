import { adviseBid, adviseCard, finalHands, isSecret, luckyDeck, normalSecret, outlook, HELD, cleanPlan, stackedDeck, points, provable, riskyCards, Session, balootSwallowed, bestProjects, canClaim, canSawa, categoriesFor, categoriesNow, claimKey, judge, SLIP_RATE, SUITS, ashkalEligible, decideBot, randomDealer, revealLimit, shuffledDeck, strength, suitOf, teamOf, view, withSlip } from './engine/index.js';
import { back, face, pip, uri } from './faces.js';
import { paintCarpet } from './carpet.js';
import { tea } from './scene.js';
import { connect, createRoom, me, saveMe } from './net.js';

const $ = id => document.getElementById(id), ME = 0, KEY = 'baloot.v1';
const PLACE = ['أنت', 'يمينك', 'خويك', 'يسارك']; let WHO = PLACE;
const LEVEL = { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم', professional: 'محترف' };
const SUIT = { S: 'سبيت', H: 'هاص', C: 'شريا', D: 'ديمن' }, RANK = { A: 'إكة', K: 'شايب', Q: 'بنت', J: 'ولد', T: 'عشرة', 9: 'تسعة', 8: 'ثمانية', 7: 'سبعة' };
const KIND = { sira: 'سرا', fifty: 'خمسين', hundred: 'مية', fourhundred: 'أربعمية' }, RAISE = ['', '', 'دبل', 'ثري', 'فور', 'قهوة'];
const CLAIM = { revoke: 'قاطع', no_ruff: 'ما دق', no_raise: 'ما كبّر', locked_lead: 'فتح الحكم في المقفول', false_akka: 'إيكة غلط', false_project: 'مشروع غلط', false_baloot: 'بلوت غلط', false_sawa: 'سوا غلط' };
const REJECT = { not_your_turn: 'مو دورك', wrong_phase: 'مو وقتها', not_available: 'ما تقدر الحين', already_claimed: 'هذا القيد انرفع من قبل', taken: 'المقعد انأخذ', locked: 'ما تقدر تبدل مقعدك وسط الصكة', full: 'الجلسة مليانة', not_host: 'هذي لصاحب الجلسة', secret: 'كلمة السر غلط', malformed: 'هذا اللاعب ما لعب في الأكلة هذي', stale: 'تغيّر الدور' };
const name = c => `${RANK[c[0]]} ${SUIT[c[1]]}`;
const art = new Map(), img = c => art.get(c) ?? art.set(c, uri(c === 'back' ? back() : face(c))).get(c);
const suitImg = s => uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${pip(s, 50, 50, 100)}</svg>`);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== undefined)); return e; };

/** online: الجلسة مع الأخوياء. game.state فيها هو ما أرسله السيرفر لي فقط، وlocal صكة الجهاز محفوظة على جنب */
let online = null, local = null;
let game = null, cfg = { level: 'intermediate', slips: true, cheat: false, pass: '', tools: {}, stack: [], tidy: false, room: null, theme: 'dark' }, order = [], sel = new Set(), armed = { akka: false, baloot: false };
let showing = null, revealing = null, timer = 0, sheetOpen = false, idSeq = 0, lastWindow = 0;
const bubbles = new Map(), els = new Map();

// ───────── الحفظ
/** المميزات ومفاتيحها. لا شيء منها يغيّر اللعب أمام الباقين */
const TOOLS = [['cards', 'ورق الكل مكشوف', 1], ['fouls', 'تنبيه المخالفات', 1], ['mine', 'مشاريعك وبلوتك', 1], ['best', 'أفضل ورقة', 1], ['buy', 'تشتري أو لا', 1], ['dbl', 'تدبل أو لا', 1], ['count', 'عداد الأبناط', 1], ['kaboot', 'فرصة كبوت', 0], ['next', 'الورق الجاي', 0], ['theirs', 'مشاريع الخصم', 0], ['safe', 'اقطع بأمان', 0]];
const LUCK = { '': 'عادي', sun: 'صن', hokm: 'حكم', project: 'مشروع' };
let hidden = false, zoom = null, zoomTimer = 0;
const cheating = () => cfg.cheat && !hidden && (!online || !!online.data?.spy), tool = k => cheating() && (cfg.tools[k] ?? !!TOOLS.find(t => t[0] === k)[2]);
const newDeck = () => { if (cfg.cheat && cfg.stack.flat().length) { const d = stackedDeck(ME, game.state.dealer, cfg.stack); cfg.stack = []; return d; } return normalDeck(); };
const normalDeck = () => (cfg.cheat && LUCK[cfg.tools.luck] && cfg.tools.luck ? luckyDeck(ME, game.state.dealer, cfg.tools.luck) : shuffledDeck());
function save() { const g = online ? local : game; try { localStorage.setItem(KEY, JSON.stringify({ cfg, dealer: g?.dealer, log: g?.log ?? null })); } catch { /* الوضع الخاص */ } }
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (!d) return;
    if (LEVEL[d.cfg?.level]) cfg = { level: d.cfg.level, slips: d.cfg.slips !== false, cheat: d.cfg.cheat === true, pass: typeof d.cfg.pass === 'string' ? d.cfg.pass : '', tools: d.cfg.tools && typeof d.cfg.tools === 'object' ? d.cfg.tools : {}, stack: cleanPlan(d.cfg.stack), tidy: d.cfg.tidy === true, room: typeof d.cfg.room === 'string' ? d.cfg.room : null, theme: d.cfg.theme === 'light' ? 'light' : 'dark' };
    if (d.log?.length) { const g = Session.replay(d.dealer, {}, d.log); if (g.state.phase !== 'match_end') { game = g; idSeq = d.log.length; } }
  } catch { game = null; }
}

// ───────── سير اللعب
const now = () => (online ? game.state : view(game.state, ME));
function send(seat, action) {
  if (online) {
    if (online.busy) return false;
    if (!online.net.send({ t: 'act', id: `${Date.now()}-${idSeq++}`, turnId: game.state.turnId, action })) { toast('الاتصال مقطوع، نحاول نرجعك'); return false; }
    online.busy = true; return true;
  }
  const before = game.state, ack = game.submit(seat, { id: `${Date.now()}-${idSeq++}`, turnId: before.turnId, action });
  if (!ack.ok) { if (seat === ME) toast(action.type === 'kawesh' ? 'ما يحق لك التكويش' : action.akka ? 'الإيكة ما تنقال مع هذي الورقة' : REJECT[ack.code] ?? 'ما تقدر الحين'); return false; }
  announce(seat, action, before); after(before); return true;
}
function system(action) { const before = game.state; game.system(action); after(before); }
function after(before) {
  const s = game.state;
  if (s.record.tricks.length && before.phase === 'play') {
    const n = before.record.tricks.length - 1, t = s.record.tricks[n];
    if (t?.plays.length === 4 && before.record.tricks[n].plays.length === 3) showing = { trick: n, until: Date.now() + 1900 };
  }
  if (s.phase === 'await_deal' && before.phase !== 'await_deal') { toast('توزيعة جديدة'); showing = null; }
  if (s.phase === 'last_window' && before.phase !== 'last_window') lastWindow = Date.now() + (s.record.sawa ? 15000 : 8000);
  if (before.phase === 'compare' && s.phase === 'play' && s.projectTeam !== null) toast(s.projectTeam === 0 ? 'مشروعكم أعلى' : 'مشروعهم أعلى');
  if (s.phase === 'play' && before.phase !== 'play' && !s.record.tricks[0].plays.length && before.phase !== 'decision') bubbles.clear();
  if (s.claims.length > before.claims.length && s.claims.at(-1).verdict.penalty === 'void') toast('القيد صحيح: البلوت ما ينحسب لهم', 7000);
  if (s.contract && !before.contract) {
    // أهم معلومة في اليد: صن أو حكم. وأوضحها إذا طلبت حكم وصارت صن
    const c = s.contract, mineLost = c.mode === 'sun' && c.buyer !== ME && s.bids.some(b => b.seat === ME && b.call === 'hokm');
    toast(mineLost ? `${WHO[c.buyer]} أخذها صن فوق حكمك. ما فيه حكم` : c.mode === 'sun' ? `اللعب صن، المشتري ${WHO[c.buyer]}` : `اللعب حكم ${SUIT[c.trump]}، المشتري ${WHO[c.buyer]}`, 7000);
  }
  if (tool('fouls')) { const old = new Set(violations(before).map(claimKey)), fresh = violations(s).filter(c => !old.has(claimKey(c))); if (fresh.length) toast(fresh.map(c => caught(c) + (c.accused === ME && tool('safe') ? (provable(s, ME) ? '، وتنكشف عليك' : '، وما يقدرون يثبتونها') : '')).join('، '), 12000, 'alert'); }
  if (!online) save(); render(); schedule();
}
function announce(seat, a, before) {
  const v = game.state;
  if (a.type === 'bid') say(seat, a.call === 'pass' ? (before.phase === 'bid2' ? 'ولا' : 'بس') : a.call === 'hokm' ? `حكم ${SUIT[a.suit ?? suitOf(before.exposed)]}` : a.call === 'sun' ? 'صن' : 'أشكل');
  else if (a.type === 'kawesh') say(seat, 'كوّش');
  else if (a.type === 'confirm') say(seat, a.mode === 'sun' ? 'صن' : `حكم ${SUIT[before.bid.suit]}`);
  else if (a.type === 'raise') say(seat, RAISE[v.level] + (before.contract.mode === 'hokm' && (v.level === 2 || v.level === 4) ? (a.open ? ' مفتوح' : ' مقفول') : ''));
  else if (a.type === 'declare') say(seat, KIND[a.kind]);
  else if (a.type === 'state') say(seat, a.quad ? `أربع ${RANK[a.top]}` : RANK[a.top]);
  else if (a.type === 'reveal') { showReveal(seat, a); say(seat, `فرش ${KIND[before.record.declarations[a.declaration].kind]}`); }
  else if (a.type === 'play') { if (a.baloot) say(seat, 'بلوت'); else if (a.akka) say(seat, 'إيكة'); }
  else if (a.type === 'sawa') say(seat, 'سوا');
  else if (a.type === 'open_claim' || (a.type === 'claim' && before.phase !== 'claiming')) say(seat, 'قيد');
}
function say(seat, text) { bubbles.set(seat, { text, until: Date.now() + 2300 }); setTimeout(() => { const b = bubbles.get(seat); if (b && b.until <= Date.now()) { bubbles.delete(seat); if (game && !$('game').hidden) plates(now()); } }, 2350); }

let bench = null; // مشروع مفروش على الطاولة
function showReveal(seat, a) { bench = { seat, cards: game.state.record.declarations[a.declaration].revealed ?? a.cards, until: Date.now() + 2600 }; setTimeout(() => { if (bench && bench.until <= Date.now()) { bench = null; if (game) render(); } }, 2650); }

function schedule(delay) {
  clearTimeout(timer);
  if (!game || $('game').hidden || sheetOpen) return;
  const wait = showing ? Math.max(0, showing.until - Date.now()) : bench ? Math.max(0, bench.until - Date.now()) : delay ?? 750;
  timer = setTimeout(step, wait);
}
function step() {
  if (!game || sheetOpen || $('game').hidden) return;
  if (showing) { showing = null; render(); return schedule(350); }
  const s = game.state;
  if (s.phase === 'await_deal') { order = []; if (online) return; return system({ type: 'deal', deck: newDeck() }); }
  if (s.phase === 'round_end' || s.phase === 'match_end') { if (!online?.data.you.ready) resultSheet(); return; }
  if (s.phase === 'decision' && now().waiting[0] === ME) return decisionSheet();
  if (s.phase === 'claiming' && s.claimant === ME) return claimSheet();
  if (s.phase === 'compare' && now().waiting[0] === ME) return stateSheet();
  if (online) return;
  for (const seat of [1, 2, 3]) {
    const v = view(s, seat); let a = decideBot(v, cfg.level);
    if (a && cfg.slips) a = withSlip(a, v, SLIP_RATE[cfg.level]);
    if (a) return void send(seat, a);
  }
  const c = s.claims.at(-1);
  if (c && s.phase === 'decision') return;
  if (s.phase === 'last_window') { if (Date.now() >= lastWindow) return system({ type: 'close_window' }); render(); schedule(500); }
}

// ───────── القياسات
let G = {};
function measure() {
  const W = innerWidth, H = innerHeight, p = getComputedStyle($('probe')), t = parseFloat(p.paddingTop), b = parseFloat(p.paddingBottom);
  const cw = Math.min(W > 700 ? 108 : 92, W * 0.225, H * 0.125), ch = cw * 1.4, handY = H - b - 14 - ch / 2, top = t + 62;
  const actionsY = handY - ch / 2 - 26, side = Math.min(46, cw * 0.55);
  G = { W, H, b, cw, ch, handY, top, side, tw: cw * 0.94, cx: W / 2, cy: (top + side * 1.4 + 26 + actionsY - 54) / 2, actionsY };
  $('actions').style.bottom = `${H - actionsY}px`;
}
const fanAt = seat => ({ 1: [G.W - 12, G.cy, -90], 2: [G.cx, G.top + G.side * 0.62, 180], 3: [12, G.cy, 90] })[seat];
const spot = seat => ({ 0: [G.cx, G.cy + G.ch * 0.5], 1: [G.cx + G.cw * 0.74, G.cy], 2: [G.cx, G.cy - G.ch * 0.5], 3: [G.cx - G.cw * 0.74, G.cy] })[seat];
const tilt = (card, seat) => [0, -7, 3, 6][seat] + ((card.charCodeAt(0) * 7 + card.charCodeAt(1)) % 9) - 4;
function handSlot(i, n) {
  const gap = Math.min(G.cw * 0.64, (Math.min(G.W, 760) - 36 - G.cw) / Math.max(1, n - 1)), m = i - (n - 1) / 2, a = m * Math.min(2.6, 16 / n);
  return { x: G.cx + m * gap, y: G.handY + Math.abs(m) ** 1.8 * 1.15, r: a };
}

// ───────── الرسم
function layout(v) {
  const L = [], put = (key, card, x, y, w, r, z, extra = {}) => L.push({ key, card, x, y, w, r, z, ...extra });
  const sawa = v.record.sawa;
  if (sawa) sorted(sawa.cards).forEach((c, i, all) => { const m = i - (all.length - 1) / 2; put(c, c, G.cx + m * Math.min(G.tw * 0.72, (G.W - 24 - G.tw) / Math.max(1, all.length - 1)), G.cy, G.tw, m * 3, 30 + i, { from: sawa.seat === ME ? null : fanAt(sawa.seat) }); });
  // أوراق الخصوم والخوي من ظهرها
  for (const seat of [1, 2, 3]) {
    if (sawa?.seat === seat) continue;
    const [fx, fy, fr] = fanAt(seat), n = v.counts[seat], w = G.side;
    if (tool('cards')) {
      const r = seat === 2 ? 0 : fr, a = (r * Math.PI) / 180, W = w * 1.2, inset = seat === 1 ? -14 : seat === 3 ? 14 : 0;
      if (zoom === seat) {
        const zw = Math.min(G.cw, (G.W - 24) / 3), gap = Math.min(zw * 0.86, (Math.min(G.W, 760) - 20 - zw) / Math.max(1, n - 1));
        sorted(game.state.hands[seat]).forEach((c, i) => put('o' + c, c, G.cx + (i - (n - 1) / 2) * gap, G.cy, zw, 0, 52 + i, { peek: seat }));
        continue;
      }
      sorted(game.state.hands[seat]).forEach((c, i) => { const along = (i - (n - 1) / 2) * Math.min(20, 136 / n); put('o' + c, c, fx + inset + Math.cos(a) * along, fy + (seat === 2 ? 14 : 0) + Math.sin(a) * along, W, r, 5 + i, { peek: seat, from: [G.cx, G.cy, 0] }); });
      continue;
    }
    for (let i = 0; i < n; i++) {
      const m = i - (n - 1) / 2, a = (fr * Math.PI) / 180, along = m * Math.min(15, 96 / n);
      put(`b${seat}${i}`, null, fx + Math.cos(a) * along, fy + Math.sin(a) * along, w, fr + m * 4, 5 + i, { from: [G.cx, G.cy, 0] });
    }
  }
  // يدي
  order = [...order.filter(c => v.hand.includes(c)), ...v.hand.filter(c => !order.includes(c))]; if (cfg.tidy) order = sorted(order);
  if (sawa?.seat !== ME) order.forEach((c, i) => { const h = handSlot(i, order.length); put(c, c, h.x, h.y - (sel.has(c) ? 24 : 0), G.cw, h.r, 60 + i, { mine: true, from: [G.cx, G.cy, 0] }); });
  // المكشوفة والرزمة
  if (['bid1', 'bid2', 'confirm', 'doubling'].includes(v.phase)) {
    for (let i = 0; i < 4; i++) put(`d${i}`, null, G.cx - G.cw * 0.6 + i * 1.2, G.cy - i * 1.6, G.tw, -12, 10 + i, { from: [G.cx, G.cy, 0] });
    put('x' + v.exposed, v.exposed, G.cx + G.cw * 0.56, G.cy + 4, G.tw, 8, 20, { from: [G.cx - G.cw * 0.6, G.cy, -12] });
  }
  // الأكلة
  const T = v.record.tricks, n = showing ? showing.trick : T.length - 1;
  if (['play', 'compare', 'last_window', 'claiming', 'decision'].includes(v.phase) && T[n]) T[n].plays.forEach((p, i) => {
    const [x, y] = spot(p.seat), f = p.seat === ME ? null : fanAt(p.seat); put(p.card, p.card, x, y, G.tw, tilt(p.card, p.seat), 30 + i, { from: f && [f[0], f[1], f[2]] });
  });
  if (bench) bench.cards.forEach((c, i, all) => { const m = i - (all.length - 1) / 2; put(`r${c}`, c, G.cx + m * G.tw * 0.52, G.cy, G.tw, m * 4, 46 + i, { from: bench.seat === ME ? [G.cx, G.handY, 0] : fanAt(bench.seat) }); });
  return L;
}
const move = (e, x, y, r, w) => { e.style.transform = `translate(${x - w / 2}px, ${y - w * 0.7}px) rotate(${r}deg)`; };
function render() {
  if (!game || $('game').hidden) return;
  const v = now(), tip = tips(v), L = layout(v), keep = new Set(L.map(l => l.key)), T = v.record.tricks;
  const swept = T.length > 1 && T.at(-1).plays.length === 0 ? T.at(-2) : v.phase === 'last_window' ? T.at(-1) : null;
  for (const [k, e] of els) if (!keep.has(k)) {
    els.delete(k);
    const won = swept?.plays.some(p => p.card === k) ? swept.winner : null;
    if (won === null) { e.remove(); continue; }
    const [x, y] = won === ME ? [G.cx, G.H + G.ch] : fanAt(won); move(e, x, y, 40, G.tw); e.style.zIndex = 4; setTimeout(() => e.remove(), 320);
  }
  for (const l of L) {
    let e = els.get(l.key);
    if (!e) {
      e = el(l.mine || l.peek ? 'button' : 'div', { className: 'card' }); e.style.backgroundImage = `url("${img(l.card ?? 'back')}")`;
      if (l.from) { e.style.width = `${l.w}px`; e.style.height = `${l.w * 1.4}px`; move(e, ...l.from, l.w); }
      $('cards').append(e); els.set(l.key, e); if (l.mine) grip(e, l.card); if (l.peek) e.onclick = () => zoomIn(l.peek); if (l.from) e.getBoundingClientRect();
    }
    if (e.classList.contains('drag')) continue;
    e.style.width = `${l.w}px`; e.style.height = `${l.w * 1.4}px`; e.style.zIndex = l.z; move(e, l.x, l.y, l.r, l.w);
    e.classList.toggle('mine', !!l.mine); e.classList.toggle('pick', (revealing !== null && sel.has(l.card)) || (!!showing && T[showing.trick].plays.some(p => p.card === l.card && p.seat === T[showing.trick].winner)));
    e.classList.toggle('tip', !!l.mine && tip.best === l.card); e.classList.toggle('risk', !!l.mine && tip.risk.includes(l.card));
    if (l.card) { e.setAttribute('aria-label', name(l.card)); if (!l.mine && !l.peek) { e.setAttribute('role', 'img'); e.tabIndex = -1; } }
  }
  plates(v); bar(v); actions(v);
}
function plates(v) {
  const box = $('plates'), wait = v.waiting; box.replaceChildren();
  for (const seat of [0, 1, 2, 3]) {
    const [x, y] = seat === ME ? [G.cx, 0] : seat === 2 ? [G.cx, G.top + G.side * 1.42 + (tool('cards') ? 32 : 12)] : [seat === 1 ? G.W - 46 : 46, G.cy + (tool('cards') ? 104 : 76)];
    if (seat !== ME) {
      const p = el('div', { className: 'plate' + (!showing && wait.includes(seat) ? ' turn' : '') + (online && person(seat) && !person(seat).online ? ' off' : '') }, WHO[seat], v.dealer === seat && !v.result ? el('em', { textContent: 'موزع' }) : null, v.contract?.buyer === seat ? el('em', { className: 'b', textContent: 'مشتري' }) : null);
      p.style.left = `${x}px`; p.style.top = `${y}px`; box.append(p);
      const half = p.offsetWidth / 2 + 6; p.style.left = `${Math.max(half, Math.min(G.W - half, x))}px`;
    }
    const b = bubbles.get(seat);
    if (b) {
      const s = el('div', { className: 'say', textContent: b.text }), [bx, by] = seat === ME ? [G.cx, G.actionsY - 114] : seat === 2 ? [G.cx, y + 34] : [x, G.cy - 78];
      s.style.left = `${bx}px`; s.style.top = `${by}px`; box.append(s);
      const half = s.offsetWidth / 2 + 6; s.style.left = `${Math.max(half, Math.min(G.W - half, bx))}px`;
    }
  }
}
function bar(v) {
  $('us').textContent = v.scores[0]; $('them').textContent = v.scores[1];
  const d = $('deal'), c = v.contract; d.replaceChildren();
  if (!c) { if (v.phase !== 'await_deal') d.append(`الموزع ${WHO[v.dealer]}`); return; }
  if (c.trump) d.append(el('img', { src: suitImg(c.trump), alt: '' }), `حكم ${SUIT[c.trump]}`); else d.append(c.ashkal ? 'أشكل' : 'صن');
  if (v.level > 1) d.append(' ' + RAISE[v.level] + (v.locked ? ' مقفول' : ''));
  else d.append(el('small', { textContent: WHO[c.buyer] }));
}
const btn = (text, fn, cls = '', suit) => { const b = el('button', { className: `btn ${cls}`, onclick: fn }, suit ? el('img', { src: suitImg(suit), alt: '' }) : null, text); if (cls.includes('toggle')) b.setAttribute('aria-pressed', cls.includes('on')); return b; };
function actions(v) {
  const box = $('actions'), extra = tips(v), out = [], mine = v.waiting.includes(ME) && !showing, act = a => () => send(ME, a), hint = t => out.push(el('p', {}, el('span', { textContent: t })));
  if (mine && (v.phase === 'bid1' || v.phase === 'bid2')) {
    const second = v.phase === 'bid2';
    hint(v.bid ? `${WHO[v.bid.seat]} قال ${v.bid.call === 'hokm' ? 'حكم' : v.bid.call === 'sun' ? 'صن' : 'أشكل'}. تزيد؟` : second ? 'الشراء الثاني' : 'الشراء الأول');
    out.push(btn(second ? 'ولا' : 'بس', act({ type: 'bid', call: 'pass' })));
    if (!v.bid) for (const s of second ? SUITS.filter(x => x !== suitOf(v.exposed)) : [suitOf(v.exposed)]) out.push(btn(second ? SUIT[s] : 'حكم', act({ type: 'bid', call: 'hokm', ...(second ? { suit: s } : {}) }), '', s));
    out.push(btn('صن', act({ type: 'bid', call: 'sun' }), 'main'));
    if (ashkalEligible(v, ME)) out.push(btn('أشكل', act({ type: 'bid', call: 'ashkal' })));
    out.push(btn('كوّش', act({ type: 'kawesh' })));
  } else if (mine && v.phase === 'confirm') {
    hint('ما أحد زاد عليك'); out.push(btn(`كمّل حكم`, act({ type: 'confirm', mode: 'hokm' }), 'main', v.bid.suit), btn('حوّلها صن', act({ type: 'confirm', mode: 'sun' })));
  } else if (mine && v.phase === 'doubling') {
    const next = RAISE[v.level + 1], lockable = v.contract.mode === 'hokm' && v.level % 2 === 1;
    hint(v.level === 1 ? `${WHO[v.contract.buyer]} اشترى ${v.contract.trump ? 'حكم' : 'صن'}. تدبل؟` : `قال ${RAISE[v.level]}. ترد؟`);
    out.push(btn('لا', act({ type: 'pass' })));
    if (lockable) out.push(btn(`${next} مقفول`, act({ type: 'raise' }), 'main'), btn(`${next} مفتوح`, act({ type: 'raise', open: true }), 'main')); else out.push(btn(next, act({ type: 'raise' }), 'main'));
  } else if (revealing !== null) {
    const down = v.record.tricks.flatMap(t => t.plays.filter(p => p.seat === ME).map(p => p.card));
    hint(`اختر أوراق ${KIND[v.record.declarations[revealing].kind]}، واللي نزلتها تنحسب معها`);
    out.push(btn('إلغاء', () => { revealing = null; sel.clear(); render(); schedule(); }),
      btn('افرش', () => { const cards = [...sel], n = revealing; if (!cards.length || cards.length + down.length < 3) return toast('المشروع ثلاث أوراق وأكثر'); if (send(ME, { type: 'reveal', declaration: n, cards })) { revealing = null; sel.clear(); render(); } }, 'main'));
  } else if (v.phase === 'play' || v.phase === 'last_window') {
    const T = v.record.tricks, t = T.length - 1, cur = T[t].plays, played = cur.some(p => p.seat === ME);
    if (showing) { const w = T[showing.trick].winner; hint(w === ME ? 'أخذتها أنت' : `أخذها ${WHO[w]}`); }
    else if (v.phase === 'last_window') hint(windowText(v, Math.max(0, Math.ceil((lastWindow - Date.now()) / 1000))));
    else if (mine) hint('دورك');
    if (v.phase === 'play') {
      if (t === 0 && !played) out.push(btn('مشروع', projectSheet));
      if (t > 0 && t < 3 && !played && v.projectTeam === 0) v.record.declarations.forEach((d, i) => { if (d.seat === ME && !d.revealed && t <= revealLimit(v, i)) out.push(btn(`افرش ${KIND[d.kind]}`, () => { if (showing) { showing = null; } revealing = i; sel.clear(); clearTimeout(timer); render(); })); });
      if (v.record.trump) {
        out.push(btn('بلوت', () => { armed.baloot = !armed.baloot; render(); }, armed.baloot ? 'toggle on' : 'toggle'));
        if (mine && !cur.length) out.push(btn('إيكة', () => { armed.akka = !armed.akka; render(); }, armed.akka ? 'toggle on' : 'toggle'));
      }
    }
    if (mine && canSawa(v, ME)) out.push(btn('سوا', askSawa));
    if (canClaim(v, ME)) out.push(btn('قيد', askClaim, 'main'));
    if (v.phase === 'last_window' && !showing) out.push(btn('احسب', () => { if (online) return online.data.you.ready ? toast('ننتظر الباقين') : online.net.send({ t: 'ready' }); lastWindow = 0; step(); }));
  }
  if (revealing === null && !cfg.tidy && v.hand.length > 1 && ['bid1', 'bid2', 'doubling', 'play'].includes(v.phase) && !(mine && v.phase.startsWith('bid'))) out.push(btn('رتّب', sortHand));
  if (!showing && revealing === null) { const at = out.findLastIndex(e => e.tagName === 'P') + 1; out.splice(at, 0, ...extra.hints.map(t => el('p', { className: 'tipline' }, el('span', { textContent: t }))), extra.count ? el('p', { className: 'count' }, el('span', { textContent: extra.count })) : ''); }
  box.replaceChildren(...out);
}
/** الحكم المعروف الآن: قبل بداية اللعب يكون في العقد أو في آخر مزايدة */
const trumpNow = () => { const s = game.state; return s.contract ? s.contract.trump : s.bid?.call === 'hokm' ? s.bid.suit : null; };
/** الأقوى أولًا في كل نوع، والألوان متبادلة حتى لو نقص نوع */
function sorted(hand) {
  const t = trumpNow(), has = l => l.filter(s => hand.some(c => suitOf(c) === s)), b = has(['S', 'C']), r = has(['H', 'D']), [x, y] = r.length > b.length ? [r, b] : [b, r];
  return [x[0], y[0], x[1], y[1]].filter(Boolean).flatMap(s => hand.filter(c => suitOf(c) === s).sort((a, b) => strength(b, t) - strength(a, t)));
}
/** يبقى الورق مرتبًا بعدها حتى ترتبه بيدك */
function sortHand() { cfg.tidy = true; save(); render(); }
function zoomIn(seat) { clearTimeout(zoomTimer); zoom = zoom === seat ? null : seat; if (zoom) zoomTimer = setTimeout(() => { zoom = null; render(); }, 6000); render(); }

// ───────── اللمس والسحب: لمستان أو سحب لفوق للعب، وسحب جانبي للترتيب
function grip(e, card) {
  let d = null;
  const isMine = () => e.classList.contains('mine');
  e.addEventListener('pointerdown', ev => { if (!isMine() || d) return; d = { x: ev.clientX, y: ev.clientY, moved: false, at: order.indexOf(card) }; e.setPointerCapture(ev.pointerId); });
  e.addEventListener('pointermove', ev => {
    if (!d) return; const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 9) return;
    d.moved = true; if (!isMine()) return;
    e.classList.add('drag'); e.style.zIndex = 79; const h = handSlot(d.at, order.length); move(e, h.x + dx, h.y + dy, 0, G.cw); d.dy = dy; d.x1 = h.x + dx;
  });
  const end = ok => () => {
    if (!d) return; const g = d; d = null; const dragged = e.classList.contains('drag'); e.classList.remove('drag');
    if (!ok || !isMine()) return render();
    if (!g.moved) return; // اللمسة يعالجها click
    if (!dragged) return;
    if (g.dy < -G.ch * 0.55 && revealing === null) { if (!playCard(card)) render(); return; }
    const n = order.length, to = [...Array(n).keys()].reduce((a, b) => (Math.abs(handSlot(b, n).x - g.x1) < Math.abs(handSlot(a, n).x - g.x1) ? b : a));
    order.splice(order.indexOf(card), 1); order.splice(to, 0, card); if (cfg.tidy) { cfg.tidy = false; save(); } skip = Date.now(); render();
  };
  let skip = 0;
  e.addEventListener('pointerup', end(true)); e.addEventListener('pointercancel', end(false));
  let start = null; e.addEventListener('pointerdown', ev => (start = [ev.clientX, ev.clientY]));
  e.addEventListener('click', ev => {
    if (!isMine() || Date.now() - skip < 80 || (start && ev.detail && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) >= 9)) return;
    if (revealing !== null) { sel.has(card) ? sel.delete(card) : sel.add(card); return render(); }
    if (sel.has(card)) return void playCard(card);
    sel.clear(); sel.add(card); render();
  });
}
function playCard(card) {
  const s = game.state;
  if (s.phase !== 'play') { toast('مو وقت اللعب'); return false; }
  if (showing && s.turn === ME) { showing = null; }
  const T = s.record.tricks.at(-1);
  const a = { type: 'play', card, ...(armed.baloot && s.record.trump ? { baloot: true } : {}), ...(armed.akka && !T.plays.length ? { akka: true } : {}) };
  if (!send(ME, a)) return false;
  sel.clear(); armed = { akka: false, baloot: false }; render(); return true;
}

// ───────── النوافذ
let lastFocus = null;
function sheet(title, build, { closable = true } = {}) {
  const s = $('sheet'); clearTimeout(timer); $('toast').replaceChildren(); if (!sheetOpen) lastFocus = document.activeElement; sheetOpen = true;
  s.className = ''; s.replaceChildren(el('h2', { id: 'sheetTitle', textContent: title })); build(s); s.hidden = $('veil').hidden = false; s.scrollTop = 0; s.focus();
  forced = closable ? null : game?.state.phase ?? null;
  $('veil').onclick = closable ? closeSheet : null; s.onkeydown = e => { if (e.key === 'Escape' && closable) closeSheet(); };
}
/** مرحلة النافذة الإلزامية المفتوحة: تُقفل وحدها إذا انتقلت الطاولة عنها */
let forced = null;
function closeSheet() { sheetOpen = false; forced = null; $('sheet').hidden = $('veil').hidden = true; $('sheet').replaceChildren(); lastFocus?.focus?.(); if (game && !$('game').hidden) { if (game.state.phase === 'last_window' && !online) lastWindow = Math.max(lastWindow, Date.now() + 3000); render(); schedule(); } }
const para = t => el('p', { textContent: t });
const row = (...b) => el('div', { className: 'row' }, ...b);
/** مجموعة اختيار واحد */
function options(list, value, pick) { return el('div', { className: 'opts' }, ...list.map(([v, t]) => { const b = el('button', { textContent: t, onclick: () => pick(v) }); b.setAttribute('aria-pressed', v === value); return b; })); }

function projectSheet() {
  sheet('وش مشروعك؟', s => { const sun = game.state.record.mode === 'sun'; s.append(options(Object.entries(KIND).filter(([k]) => sun || k !== 'fourhundred'), null, k => { closeSheet(); send(ME, { type: 'declare', kind: k }); }), row(btn('إلغاء', closeSheet))); });
}
function stateSheet() {
  let quad = null, top = null; const d = game.state.record.declarations[game.state.contested[0]], hundred = d.kind === 'hundred'; if (!hundred) quad = d.kind === 'fourhundred';
  const draw = () => sheet(`${KIND[d.kind]} عندكم وعندهم. وش أعلى ورقة عندك؟`, s => {
    if (hundred) s.append(el('h3', { textContent: 'نوع المية' }), options([[false, 'خمس متسلسلة'], [true, 'أربع متشابهة']], quad, x => { quad = x; draw(); }));
    s.append(el('h3', { textContent: 'أعلى ورقة' }), options(Object.entries(RANK).sort((a, b) => 'AKQJT987'.indexOf(a[0]) - 'AKQJT987'.indexOf(b[0])), top, x => { top = x; draw(); }));
    const ok = btn('قلها', () => { closeSheet(); send(ME, { type: 'state', quad, top }); }, 'main'); ok.disabled = quad === null || !top; s.append(row(ok));
  }, { closable: false });
  draw();
}
const windowText = (v, s) => `${v.record.sawa ? (v.record.sawa.seat === ME ? 'قلت سوا. ' : `${WHO[v.record.sawa.seat]} قال سوا. `) : ''}الحساب بعد ${s}`;
function askSawa() {
  sheet('تقول سوا؟', s => s.append(para('ينكشف ورقك للكل وتاخذ كل الأكلات الباقية. وإذا فيه ورقة تقدر تاكل منك، يقدرون يقيّدون عليك.'),
    row(btn('لا، كمّل', closeSheet), btn('سوا', () => { closeQuiet(); if (!send(ME, { type: 'sawa' })) schedule(); }, 'main'))));
}
function askClaim() {
  sheet('تبي تقيّد؟', s => s.append(para('بينكشف لك كل الورق اللي انلعب. بعدها ما تقدر تتراجع، ولازم تثبّت القيد. وإذا طلع غلط ينقلب عليكم.'),
    row(btn('لا، كمّل', closeSheet), btn('اكشف الورق', () => { closeQuiet(); showing = null; revealing = null; sel.clear(); if (send(ME, { type: 'open_claim' }) && !online) claimSheet(); }, 'main'))));
}
const BAD = { revoke: 'الورقة اللي قطع فيها', no_ruff: 'الورقة اللي نزلها بدل الدق', no_raise: 'الورقة اللي ما كبّر فيها', locked_lead: 'ورقة الحكم اللي فتح فيها', false_akka: 'الورقة اللي قال معها إيكة', false_baloot: 'الورقة اللي قال معها بلوت' };
/** بعد الكشف لا يوجد إغلاق. اللاعب والأكلة يُعرفان من الورقة المختارة */
function claimSheet() {
  const v = now(), T = v.record.tricks.filter(t => t.plays.length), done = new Set(v.claims.map(c => claimKey(c.claim)));
  let category = null, bad = null, proof = null, declaration = null;
  const isNew = c => !done.has(claimKey(c)), foe = s => s === 1 || s === 3;
  const draw = () => {
    const y = $('sheet').scrollTop, project = category === 'false_project', sawa = category === 'false_sawa', needsProof = ['revoke', 'no_ruff', 'no_raise', 'locked_lead'].includes(category);
    sheet('ثبّت قيدك', s => {
      s.classList.add('claim');
      s.append(options(categoriesNow(v.record).filter(k => k !== 'false_sawa' || (foe(v.record.sawa.seat) && isNew({ category: k, accused: v.record.sawa.seat, trick: v.record.sawa.trick }))).map(k => [k, CLAIM[k]]), category, x => { category = x; bad = proof = declaration = null; draw(); }));
      const step = !category ? 'اختر المخالفة' : project ? 'اختر المشروع الغلط' : sawa ? 'ورقه ما يضمن كل الباقي؟ ثبّت القيد' : !bad ? `اختر ${BAD[category]}` : needsProof ? 'اختر الورقة اللي كشفته، أو ثبّت بدونها' : 'ثبّت القيد';
      s.append(el('p', { className: 'step', textContent: step }));
      if (project) {
        const list = v.record.declarations.flatMap((d, i) => (foe(d.seat) && isNew({ category, accused: d.seat, declaration: i }) ? [[i, `${KIND[d.kind]} ${WHO[d.seat]}`]] : []));
        s.append(list.length ? options(list, declaration, x => { declaration = x; draw(); }) : para('ما أعلنوا أي مشروع. اختر مخالفة ثانية.'));
        const shown = v.record.declarations[declaration]?.revealed;
        if (shown) s.append(el('div', { className: 'trick' }, ...shown.map(c => el('figure', {}, el('img', { src: img(c), alt: name(c) })))));
      }
      if (sawa) s.append(el('div', { className: 'trick' }, ...sorted(v.record.sawa.cards).map(c => el('figure', {}, el('img', { src: img(c), alt: name(c) })))));
      const grid = el('div', { className: 'played' });
      grid.append(...[1, 2, 3, 0].map(p => el('b', { textContent: WHO[p] })));
      T.forEach((t, n) => {
        for (const p of [1, 2, 3, 0]) {
          const x = t.plays.find(q => q.seat === p);
          if (!x) { grid.append(el('span')); continue; }
          const first = !bad && category && !project && !sawa && foe(p) && isNew({ category, accused: p, trick: n });
          const second = bad && needsProof && p === bad.seat && n > bad.trick, chosen = x.card === bad?.card || x.card === proof;
          const b = el('button', { disabled: !(first || second || chosen) }, el('img', { src: img(x.card), alt: name(x.card) }));
          b.className = x.card === bad?.card ? 'bad' : x.card === proof ? 'proof' : category && !project && !sawa && !first && !second ? 'dim' : '';
          const said = [t.lead === p && 'فتح', x.akka && 'إيكة', x.baloot && 'بلوت'].filter(Boolean).join('، '); if (said) b.append(el('em', { textContent: said }));
          b.setAttribute('aria-pressed', chosen); b.setAttribute('aria-label', `${WHO[p]}، ${name(x.card)}، الأكلة ${n + 1}${said ? `، ${said}` : ''}`);
          b.onclick = () => { if (x.card === bad?.card) bad = proof = null; else if (x.card === proof) proof = null; else if (!bad) bad = { card: x.card, seat: p, trick: n }; else proof = x.card; draw(); };
          grid.append(b);
        }
      });
      s.append(grid);
      const ok = btn('ثبّت القيد', () => {
        const claim = project ? { category, accused: v.record.declarations[declaration].seat, declaration } : sawa ? { category, accused: v.record.sawa.seat, trick: v.record.sawa.trick } : { category, accused: bad.seat, trick: bad.trick, ...(proof ? { proof } : {}) };
        closeQuiet(); send(ME, { type: 'claim', claim });
      }, 'main');
      ok.disabled = project ? declaration === null : !sawa && !bad; s.append(el('div', { className: 'row stick' }, ok));
    }, { closable: false });
    $('sheet').scrollTop = y;
  };
  draw();
}
const claimed = c => game.state.record.tricks[c.claim.trick]?.plays.find(p => p.seat === c.claim.accused)?.card;
const claimText = c => `${c.claim.accused === ME ? 'ك' : WHO[c.claim.accused]}: ${CLAIM[c.claim.category]}${claimed(c) ? `، ${name(claimed(c))}` : ''}`;
function proofCards(c) {
  const list = [[claimed(c), 'ورقة المخالفة'], ...(c.verdict.valid ? [[c.verdict.evidence[0], 'ورقة الإثبات']] : [])].filter(x => x[0]);
  return list.length ? el('div', { className: 'trick' }, ...list.map(([k, t]) => el('figure', {}, el('img', { src: img(k), alt: name(k) }), t))) : '';
}
function decisionSheet() {
  const c = game.state.claims.at(-1), mine = c.by === ME;
  sheet(mine ? 'قيدك صحيح' : 'قيدهم غلط', s => {
    s.append(para(mine ? claimText(c) : `${WHO[c.by]} قيّد عليك (${CLAIM[c.claim.category]}) وما ثبتت المخالفة.`));
    s.append(proofCards(c));
    s.append(para('التسجيل ينهي اليد لكم بقيمتها كاملة. إذا كمّلت، يسقط حقك في هذي المخالفة.'), row(btn('كمّل اللعب', () => { closeSheet(); send(ME, { type: 'decide', choice: 'continue' }); }), btn('سجّلها', () => { closeSheet(); send(ME, { type: 'decide', choice: 'record' }); }, 'main')));
  }, { closable: false });
}
function resultSheet() {
  const s = game.state, r = s.result, end = s.phase === 'match_end', h = s.history.at(-1), buyer = WHO[h.contract.buyer], c = s.claims.at(-1);
  const us = h.contract.buyer === ME, bought = us ? 'اشتريت أنت' : `${buyer} اشترى`, won = r.points[0] > r.points[1];
  const why = { made: `${bought} ${us ? 'ونجحت' : 'ونجح'}.`, failed: `${bought} ${us ? 'وخسرت' : 'وخسر'}.`, doubled: r.winner === 0 ? `كسبتوا ${RAISE[h.level]}.` : `كسبوا ${RAISE[h.level]}.`, kaboot: r.winner === 0 ? 'كبوت لكم.' : 'كبوت عليكم.', qaid: c ? `${WHO[c.by]} ${c.by === ME ? 'قيّدت' : 'قيّد'} ${c.claim.accused === ME ? 'علي' : 'على '}${claimText(c)}. ${c.verdict.valid ? 'القيد صحيح.' : 'القيد غلط وانقلب.'}` : '' }[r.reason];
  sheet(end ? (s.winner === 0 ? 'الصكة لكم' : 'الصكة لهم') : won ? 'اليد لكم' : r.points[0] === r.points[1] ? 'تساويتوا في اليد' : 'اليد لهم', b => {
    b.append(para(why), el('div', { className: 'big' }, ...['لنا', 'لهم'].map((t, i) => el('div', {}, el('b', { textContent: r.points[i] }), el('span', { textContent: t })))));
    if (r.reason === 'qaid' && c) b.append(proofCards(c));
    const t = el('table'), line = (a, x, tag = 'td') => t.append(el('tr', {}, ...[a, ...x].map(k => el(tag, { textContent: k }))));
    line('', ['لنا', 'لهم'], 'th'); if (r.reason !== 'qaid') line('الأبناط', r.totals); line('المجموع', s.scores); b.append(t);
    if (online) return void b.append(row(...(end ? [btn('تغيير المقاعد', () => online.net.send({ t: 'lobby' })), btn('صكة جديدة', () => online.net.send({ t: 'start' }), 'main')] : [btn('اليد الجاية', () => { closeQuiet(); online.data.you.ready = true; online.net.send({ t: 'ready' }); render(); }, 'main')])), end ? row(btn('اطلع من الجلسة', leaveRoom)) : '');
    b.append(row(end ? btn('صكة جديدة', () => { closeQuiet(); start(); }, 'main') : btn('اليد الجاية', () => { closeQuiet(); order = []; sel.clear(); showing = null; system({ type: 'deal', deck: newDeck() }); }, 'main')), end ? row(btn('الرئيسية', () => { closeQuiet(); game = null; save(); home(); })) : '');
  }, { closable: false });
}
function closeQuiet() { sheetOpen = false; forced = null; $('sheet').hidden = $('veil').hidden = true; }
function scoreSheet() {
  sheet('النشرة', s => {
    const H = game.state.history; if (!H.length) s.append(para('ما انحسبت أي يد للحين.'));
    else { const t = el('table'); t.append(el('tr', {}, ...['اليد', 'لنا', 'لهم'].map(k => el('th', { textContent: k })))); H.forEach((h, i) => t.append(el('tr', {}, ...[`${i + 1}. ${h.contract.mode === 'sun' ? 'صن' : 'حكم'} ${WHO[h.contract.buyer]}`, ...h.result.points].map(k => el('td', { textContent: k }))))); s.append(t); }
    s.append(row(btn('رجوع', closeSheet)));
  });
}
function menuSheet() {
  sheet('القائمة', s => {
    const T = game.state.record.tricks.filter(t => t.winner !== null).at(-1);
    if (T && ['play', 'last_window'].includes(game.state.phase)) s.append(el('h3', { textContent: `آخر أكلة، أخذها ${WHO[T.winner]}` }), el('div', { className: 'trick' }, ...T.plays.map(p => el('figure', {}, el('img', { src: img(p.card), alt: name(p.card) }), WHO[p.seat]))));
    const look = el('div', { className: 'opts' }), draw = () => look.replaceChildren(...options(Object.entries(THEME), cfg.theme, t => { setTheme(t); draw(); }).children); draw();
    s.append(el('h3', { textContent: 'السجادة' }), look, row(btn('كيف ألعب؟', helpSheet), btn('النشرة', scoreSheet)));
    if (online) return void s.append(row(btn('أرسل الرابط', share), btn('اطلع من الجلسة', leaveRoom)), row(btn('كمّل', closeSheet, 'main')));
    s.append(row(btn('اطلع للرئيسية', () => { closeQuiet(); home(); }), btn('كمّل', closeSheet, 'main')));
  });
}
// ───────── الغش: على الجهاز من حالة اللعب، وفي الجلسة من السيرفر بعد كلمة السر. لا يظهر منه شيء عند الباقين
/** كل المخالفات الواقعة في اليد، بالأيدي الحقيقية */
function violations(s) {
  if (!s.original?.[0].length) return [];
  const ok = c => judge(s.record, s.original, c, s.rules).valid;
  return [...s.record.tricks.flatMap((t, trick) => t.plays.flatMap(p => categoriesFor(s.record.mode).filter(k => k !== 'false_project').map(category => ({ category, accused: p.seat, trick })))),
    ...s.record.declarations.map((d, declaration) => ({ category: 'false_project', accused: d.seat, declaration })), ...(s.record.sawa ? [{ category: 'false_sawa', accused: s.record.sawa.seat, trick: s.record.sawa.trick }] : [])].filter(ok);
}
const projectText = p => `${KIND[p.kind]}: ${p.quad ? `أربع ${RANK[p.top]}` : `${[...p.cards].sort((a, b) => 'AKQJT987'.indexOf(a[0]) - 'AKQJT987'.indexOf(b[0])).map(c => RANK[c[0]]).join('، ')} ${SUIT[suitOf(p.cards[0])]}`}`;
/** مشاريعي وبلوتي في وقتها فقط: الإعلان في الأكلة الأولى، والفرش بعدها */
function myHints(v) {
  const T = v.record.tricks, t = T.length - 1, first = game.state.original[ME], trump = v.record.trump, out = [];
  if (v.phase !== 'play' || T[t].plays.some(p => p.seat === ME)) return out;
  const said = v.record.declarations.map((d, i) => ({ ...d, i })).filter(d => d.seat === ME), left = said.filter(d => t === 0 || d.revealed).map(d => d.kind);
  const best = bestProjects(first, v.record.mode).filter(p => { const i = left.indexOf(p.kind); if (i >= 0) left.splice(i, 1); return i < 0; });
  if (t === 0) for (const p of best) out.push(`عندك ${projectText(p)}`);
  else if (v.projectTeam === 0) for (const d of said) if (!d.revealed && t <= revealLimit(v, d.i)) { const i = best.findIndex(p => p.kind === d.kind); if (i >= 0) out.push(`افرش ${projectText(best.splice(i, 1)[0])}`); }
  const pair = trump ? [`K${trump}`, `Q${trump}`] : [];
  if (pair.length && pair.every(c => first.includes(c)) && !balootSwallowed(v.record, ME, v.rules)) {
    const inHand = pair.filter(c => v.hand.includes(c));
    if (inHand.length === 2 && t === 0) out.push('عندك بلوت'); else if (inHand.length === 1) out.push(`اضغط بلوت مع ${name(inHand[0])}`);
  }
  return out;
}
/** يرص التوزيعة الجاية: يختار اللاعب ثم أوراقه. لمس ورقة عند غيره ينقلها */
function stackSheet() {
  const plan = cleanPlan(cfg.stack), names = [...(online?.data && online.data.you.seat !== null || !online ? WHO : PLACE), 'المكشوفة']; let to = 0;
  sheet('رصّ الورق', s => {
    const tabs = el('div', { className: 'opts' }), info = para(''), grid = el('div', { className: 'peek stack' });
    const draw = () => {
      [...tabs.children].forEach((b, i) => { b.setAttribute('aria-pressed', i === to); b.textContent = names[i] + (plan[i].length ? ` ${plan[i].length}` : ''); });
      info.textContent = to === 4 ? 'الورقة اللي تنكشف وقت الشراء.' : 'أول 5 في اليد، و2 بعد الشراء.';
      for (const b of grid.children) { const c = b.dataset.c, who = plan.findIndex(l => l.includes(c)); b.setAttribute('aria-pressed', who === to); b.classList.toggle('other', who >= 0 && who !== to); b.lastChild.textContent = who === to ? plan[who].indexOf(c) + 1 : ''; b.setAttribute('aria-label', name(c) + (who >= 0 ? `، ${names[who]}` : '')); }
    };
    names.forEach((_, i) => tabs.append(el('button', { onclick: () => { to = i; draw(); } })));
    for (const x of ['S', 'H', 'C', 'D']) for (const r of 'AKQJT987') {
      const c = r + x, b = el('button', { onclick: () => { const who = plan.findIndex(l => l.includes(c)); if (to === 4 && who !== 4) plan[4] = []; if (who !== to && plan[to].length >= HELD) return; if (who >= 0) plan[who] = plan[who].filter(p => p !== c); if (who !== to) plan[to].push(c); draw(); } }, el('img', { src: img(c), alt: '' }), el('b')); b.dataset.c = c; grid.append(b);
    }
    s.append(tabs, info, grid, el('div', { className: 'stick' }, row(btn('امسح الكل', () => { plan.forEach((_, i) => (plan[i] = [])); draw(); }), btn('تم', () => { cfg.stack = plan; save(); tellServer(); closeSheet(); if (plan.flat().length) toast('انرص الورق للتوزيعة الجاية'); }, 'main')))); draw();
  });
}
/** نصائح الدور. تُحسب مرة لكل دور لأن فيها تجارب عشوائية */
let tipKey = '', tipVal = null;
function tips(v) {
  const none = { hints: [], best: null, risk: [], count: '' }; if (!cheating() || showing || revealing !== null) return none;
  const g = game.state, key = JSON.stringify([v.round, v.turnId, v.phase, v.hand, v.waiting, cfg.tools]); if (key === tipKey) return tipVal;
  const out = { ...none, hints: [], risk: [] }, mine = v.waiting.includes(ME), T = v.record.tricks, say = r => `تقريبًا ${r.points[0]} لنا و${r.points[1]} لهم`;
  const bids = { hands: g.hands, deck: g.deck, exposed: v.exposed, dealer: v.dealer };
  if (mine && ['bid1', 'bid2', 'confirm'].includes(v.phase)) {
    if (tool('buy')) {
      if (v.phase === 'confirm') { const H = finalHands(bids, ME), [h, s] = ['hokm', 'sun'].map(mode => outlook(H, v.dealer, { mode, trump: mode === 'hokm' ? v.bid.suit : null, buyer: ME })), up = s.win >= 0.6 && s.points[0] - s.points[1] > h.points[0] - h.points[1]; out.hints.push(`${up ? 'حوّلها صن' : 'كمّل حكم'}، ${say(up ? s : h)}`); }
      else { const a = adviseBid(bids, ME, v.bid ? [] : v.phase === 'bid2' ? SUITS.filter(s => s !== suitOf(v.exposed)) : [suitOf(v.exposed)]); out.hints.push(a.call === 'pass' ? 'لا تشتري' : `اشتر ${a.call === 'sun' ? 'صن' : `حكم ${SUIT[a.suit]}`}، ${say(a)}`); }
    }
    if (tool('next')) out.hints.push(`يجيك لو اشتريت: ${finalHands(bids, ME)[ME].slice(6).map(name).join('، ')}`);
  }
  if (mine && v.phase === 'doubling' && tool('dbl')) {
    const c = v.contract, r = outlook(finalHands(bids, c.taker), v.dealer, c, 1, 24), win = teamOf(c.buyer) === teamOf(ME) ? r.win : 1 - r.win;
    out.hints.push(win >= 0.65 ? `${v.level === 1 ? 'دبّل' : 'زيد'}، غالبًا تفوزون` : win >= 0.45 ? 'لا تزيد، اليد متقاربة' : 'لا تزيد، غالبًا هم يفوزون');
  }
  if (v.phase === 'play') {
    const t = T.length - 1, before = !T[t].plays.some(p => p.seat === ME);
    if (tool('mine')) out.hints.push(...myHints(v));
    if (tool('theirs') && t === 0 && before) for (const seat of [1, 3]) { const p = bestProjects(g.original[seat], v.record.mode); if (p.length) out.hints.push(`${WHO[seat]} عنده ${p.map(projectText).join(' و')}`); }
    if (mine && (tool('best') || tool('kaboot'))) { const a = adviseCard({ hands: g.hands, record: v.record, locked: v.locked, contract: v.contract }, ME); if (tool('best') || a.kaboot) out.best = a.card; if (a.kaboot && tool('kaboot')) out.hints.push('كبوت لكم، امش مع الورقة الذهبية'); }
    if (mine && tool('safe')) { out.risk = riskyCards(v, ME, v.hand); if (out.risk.length) out.hints.push('الورقة الحمراء تكشف قطعتك'); }
    if (tool('count') && t > 0) { const n = [0, 0]; T.forEach(x => { if (x.winner !== null) n[teamOf(x.winner)] += x.plays.reduce((q, p) => q + points(p.card, v.record.trump), 0); }); out.count = `أبناطنا ${n[0]}، أبناطهم ${n[1]}، والنص ${v.record.trump ? 81 : 65}`; }
  }
  tipKey = key; return (tipVal = out);
}
const caught = c => { const card = game.state.record.tricks[c.trick]?.plays.find(p => p.seat === c.accused)?.card; return `${WHO[c.accused]} ${CLAIM[c.category]}${card ? ` (${name(card)})` : ''}`; };
const tellServer = () => { if (online) online.net.send(cfg.cheat ? { t: 'cheat', pass: cfg.pass, luck: cfg.tools.luck || null, stack: cfg.stack } : { t: 'cheat' }); };
function setCheat(on, pass = '') { cfg.cheat = on; cfg.pass = pass; hidden = false; zoom = null; save(); tellServer(); closeSheet(); if (game) render(); }
function cheatSheet() {
  if (!cfg.cheat || !cfg.pass) return sheet('كلمة السر', s => {
    const i = el('input', { className: 'secret', type: 'text', autocomplete: 'off', spellcheck: false, dir: 'ltr' }), msg = el('p', { className: 'wrong' });
    i.setAttribute('aria-label', 'كلمة السر'); i.setAttribute('autocapitalize', 'characters'); i.setAttribute('autocorrect', 'off'); msg.setAttribute('role', 'alert');
    const go = async () => { if (await isSecret(i.value)) { setCheat(true, normalSecret(i.value)); toast('اشتغلت. ثلاث لمسات فوق في النص تفتح الخيارات، ولمسة وحدة تخفي كل شي', 12000); } else { msg.textContent = 'كلمة السر غلط'; i.select(); } };
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    s.append(i, msg, row(btn('رجوع', closeSheet), btn('ادخل', go, 'main'))); setTimeout(() => i.focus());
  });
  sheet('خيارات الطاولة', s => {
    const g = game?.state, live = g?.hands && !$('game').hidden, box = el('div', { className: 'tools' }), luck = el('div', { className: 'opts' });
    for (const [k, t, d] of TOOLS) box.append(el('label', { className: 'switch' }, el('span', { textContent: t }), el('input', { type: 'checkbox', checked: cfg.tools[k] ?? !!d, onchange: e => { cfg.tools[k] = e.target.checked; save(); } })));
    for (const [k, t] of Object.entries(LUCK)) { const b = el('button', { textContent: t, onclick: () => { cfg.tools.luck = k; for (const x of luck.children) x.setAttribute('aria-pressed', x === b); save(); tellServer(); } }); b.setAttribute('aria-pressed', (cfg.tools.luck ?? '') === k); luck.append(b); }
    s.append(el('h3', { textContent: 'المميزات' }), box, el('h3', { textContent: 'حظك في التوزيعة الجاية' }), luck, btn(cfg.stack.flat().length ? `الورق المرصوص: ${cfg.stack.flat().length}` : 'رصّ الورق للتوزيعة الجاية', stackSheet, 'wide'), para('فوق الطاولة في النص: لمسة تخفي كل شي ولمسة ترجعه، وثلاث لمسات تفتح هذي الشاشة.'));
    if (live) {
      for (const seat of [2, 1, 3]) if (g.hands[seat].length) s.append(el('h3', { textContent: WHO[seat] }), el('div', { className: 'peek' }, ...sorted(g.hands[seat]).map(c => el('img', { src: img(c), alt: name(c) }))));
      const hold = g.original[ME].length ? bestProjects(g.original[ME], g.record.mode) : [];
      if (hold.length) s.append(el('h3', { textContent: 'مشاريعك' }), ...hold.map(p => para(projectText(p))));
      const all = violations(g), done = new Set(g.claims.map(c => claimKey(c.claim)));
      s.append(el('h3', { textContent: 'المخالفات في هذي اليد' }));
      if (!all.length) s.append(para('ما أحد خالف للحين.'));
      for (const c of all) {
        const can = teamOf(c.accused) !== teamOf(ME) && !done.has(claimKey(c)) && ['play', 'last_window'].includes(g.phase);
        s.append(el('div', { className: 'foul' }, el('span', { textContent: caught(c) }), can ? btn('قيّد عليه', () => { closeQuiet(); showing = null; if (!send(ME, { type: 'claim', claim: c })) schedule(); }, 'main') : null));
      }
    }
    s.append(row(btn('وقّف الكل', () => setCheat(false)), btn('كمّل', closeSheet, 'main')));
  });
}
function helpSheet() {
  sheet('كيف ألعب؟', s => s.append(el('ul', {}, ...[
    'لعب الورقة: المسها مرتين، أو اسحبها لفوق. اسحبها يمين أو يسار ترتّب يدك.',
    'الطاولة ما تمنعك من الغلط وما تنبهك. إذا قطعت ومعك النوع، يقدر الخصم يقيّد عليك.',
    'إذا شفت مخالفة اضغط «قيد». ينكشف لك كل اللي انلعب، وتختار المخالفة وورقتها. بعد الكشف ما فيه تراجع، والقيد الغلط ينقلب عليكم.',
    'الترتيب في الصن من الأقوى: إكة، عشرة، شايب، بنت، ولد، تسعة، ثمانية، سبعة.',
    'الترتيب في نوع الحكم: ولد، تسعة، إكة، عشرة، شايب، بنت، ثمانية، سبعة. بقية الأنواع على ترتيب الصن، وأي ورقة حكم تاكلها.',
    'المشروع: أعلنه في الأكلة الأولى قبل ورقتك، وافرشه بنفسك في الثانية قبل ورقتك. ما ينحسب إذا نسيته.',
    'البلوت: اضغط «بلوت» ثم نزّل الورقة الثانية من الشايب والبنت.',
    'الإيكة: اضغط «إيكة» وأنت تفتح بأكبر ورقة باقية من نوعها، في الحكم فقط.',
    'السوا: من الأكلة الرابعة، إذا كان الدور عليك تفتح وكل ورقك ياكل، اضغط «سوا». ينكشف ورقك وتاخذ الباقي. وإذا كان غلط يقدر الخصم يقيّد عليك.',
    'التهريب: إذا خويك آكل وما عندك النوع، ارمِ عكس اللي تبيه بنفس اللون: هاص يعني أبي ديمن، وسبيت يعني أبي شريا. ونوع ترميه من صغير لكبير يعني تبيه. خويك يفهمها ويهرّب لك بعد.',
    'البرقية: خويك رمى لك إكة وأنت آكل في الصن؟ يعني كل ورقه ياكل، ارجع له بنفس النوع.',
    'أول فريق يوصل 152 ياخذ الصكة.'].map(t => el('li', { textContent: t }))), row(btn('فهمت', closeSheet, 'main'))));
}
/** رسالة فوق الطاولة: تبقى مدتها أو حتى يقفلها اللاعب، ولا تمسحها رسالة بعدها */
function toast(t, ms = 3500, cls = '') {
  const box = $('toast'); for (const e of [...box.children]) if (e.dataset.t === t) e.remove();
  const e = el('div', { className: `note ${cls}` }, el('span', { textContent: t })), x = el('button', { onclick: () => e.remove() });
  x.setAttribute('aria-label', 'إغلاق'); x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  e.dataset.t = t; e.append(x); box.append(e); setTimeout(() => e.remove(), ms);
  // الأقدم العادي يخرج أولًا، وتنبيه المخالفة يبقى
  while (box.children.length > 2) (box.querySelector('.note:not(.alert):not(:last-child)') ?? box.firstChild).remove();
}

// ───────── التشغيل
function reset() { for (const e of els.values()) e.remove(); els.clear(); $('cards').replaceChildren(); bubbles.clear(); order = []; sel.clear(); showing = revealing = bench = null; armed = { akka: false, baloot: false }; }
function home() { clearTimeout(timer); reset(); $('toast').replaceChildren(); $('game').hidden = $('lobby').hidden = true; $('friends').textContent = cfg.room ? 'ارجع لجلسة أخوياك' : 'العب مع أخوياك'; $('home').hidden = false; $('resume').hidden = !game; $('start').className = game ? 'btn' : 'btn main'; }
function table() { reset(); $('home').hidden = $('lobby').hidden = true; $('game').hidden = false; measure(); lastWindow = Date.now() + 8000; render(); schedule(400); }
function start() { game = new Session(randomDealer()); save(); table(); }
const THEME = { light: 'فاتح', dark: 'ليلي' };
function setTheme(t) { cfg.theme = t; save(); for (const i of document.querySelectorAll('[name=theme]')) i.checked = i.value === t; dress(); }
/** يلبّس الشاشة النمط: السجادة تُرسم من جديد والباقي متغيرات في style.css */
function dress() {
  document.documentElement.dataset.theme = cfg.theme; document.querySelector('meta[name=theme-color]').content = cfg.theme === 'light' ? '#f6efe3' : '#1f1a30';
  paintCarpet($('carpet'), innerWidth, innerHeight, devicePixelRatio, cfg.theme); glasses();
}
function resize() { measure(); dress(); const c = $('cards'); c.style.visibility = 'visible'; render(); }
function glasses() { $('scene').replaceChildren(...[[G.W - 54, G.cy - 190, 20], [-42, G.cy + 118, 200]].map(([x, y, r]) => { const i = el('img', { src: uri(tea(r, cfg.theme === 'light')), alt: '' }); i.style.left = `${x}px`; i.style.top = `${y}px`; return i; })); }

// ───────── الجلسة مع الأخوياء
const person = seat => online.data.seats[(online.data.you.seat + seat) % 4];
const link = () => `${location.origin}/?r=${online.code}`;
async function share() {
  const d = { title: 'بلوت', text: 'تعال نلعب بلوت', url: link() };
  if (navigator.share) { try { await navigator.share(d); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(d.url); toast('انتسخ الرابط، أرسله لأخوياك'); } catch { sheet('رابط الجلسة', s => { const i = el('input', { className: 'secret', value: d.url, readOnly: true, dir: 'ltr' }); s.append(i, row(btn('رجوع', closeSheet, 'main'))); i.select(); }); }
}
function nameSheet(next, cancel) {
  const who = me();
  sheet('وش اسمك؟', s => {
    const i = el('input', { className: 'secret name', type: 'text', value: who.name, maxLength: 12, autocomplete: 'nickname' }), msg = el('p', { className: 'wrong' }); i.setAttribute('aria-label', 'اسمك'); i.enterKeyHint = 'go'; msg.setAttribute('role', 'alert');
    const go = () => { who.name = i.value.trim(); if (!who.name) { msg.textContent = 'اكتب اسمك عشان يعرفونك'; return i.focus(); } saveMe(who); closeQuiet(); next(who); };
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    s.append(para('يطلع لأخوياك على الطاولة.'), i, msg, row(btn('رجوع', () => { closeQuiet(); cancel(); }), btn('كمّل', go, 'main'))); setTimeout(() => i.focus());
  }, { closable: false });
}
function newRoom() {
  if (cfg.room) return enter(cfg.room);
  nameSheet(async who => { try { join(await createRoom(), who); } catch { toast('ما قدرنا نفتح جلسة. تأكد من الإنترنت وجرب بعد شوي'); } }, home);
}
function enter(code) { const who = me(); if (who.name) join(code, who); else nameSheet(w => join(code, w), () => { history.replaceState(null, '', '/'); home(); }); }
function join(code, who) {
  if (!online) local = game;
  clearTimeout(timer); reset(); game = null; WHO = PLACE; $('home').hidden = $('game').hidden = true; $('lobby').hidden = false; $('lobby').replaceChildren(el('h1', { textContent: 'ندخلك الجلسة…' }), btn('رجوع', () => quitRoom(false)));
  history.replaceState(null, '', `/?r=${code}`);
  online = { code, data: null, busy: false, at: 0, clock: setInterval(countdown, 1000), net: connect(code, who, {
    onSync, onGone: () => { cfg.room = null; quitRoom(false); toast('هذي الجلسة انتهت. افتح جلسة جديدة', 7000); },
    onNo: c => { online.busy = false; if (c === 'full' && !online.data) { quitRoom(false); } toast(REJECT[c] ?? 'ما تقدر الحين'); if (game) render(); },
    onLink: ok => { if (!online) return; if (!ok) online.told = false; online.busy = false; if (!ok && !online.down) { online.down = true; if (online.data) toast('انقطع الاتصال، نحاول نرجعك', 15000, 'alert link'); } else if (ok && online.down) { online.down = false; document.querySelector('.note.link')?.remove(); } }
  }) };
  cfg.room = code; save();
}
/** forget: طلع برغبته فيستلم الكمبيوتر مقعده */
function quitRoom(forget) {
  if (!online) return; const o = online; if (forget) { o.net.send({ t: 'leave' }); cfg.room = null; setTimeout(o.net.stop, 300); } else o.net.stop();
  clearInterval(o.clock); closeQuiet(); online = null; game = local; local = null; WHO = PLACE; history.replaceState(null, '', '/'); save(); home();
}
function leaveRoom() { sheet('تطلع من الجلسة؟', s => s.append(para(game ? 'الكمبيوتر يكمل مكانك. وإذا بغيت ترجع افتح نفس الرابط.' : 'تقدر ترجع بنفس الرابط.'), row(btn('لا، كمّل', closeSheet), btn('اطلع', () => quitRoom(true), 'main')))); }
function onSync(m) {
  const old = online.data; if (m.event?.action.type === 'deal' && cfg.stack.flat().length) { cfg.stack = []; save(); } online.data = m; online.busy = false; online.at = Date.now();
  if (cfg.cheat && cfg.pass && !m.spy && !online.told) { online.told = true; tellServer(); }
  WHO = PLACE.map((p, i) => (i && m.you.seat !== null && person(i)?.name) || p);
  if (!m.view) { if (game) { closeQuiet(); reset(); game = null; } if (forced) closeQuiet(); $('game').hidden = true; $('lobby').hidden = false; return lobby(); }
  if (old?.view) for (const i of [1, 2, 3]) { const a = old.seats[(m.you.seat + i) % 4], b = person(i); if (a && b && a.name === b.name && a.online !== b.online) toast(b.online ? `${b.name} رجع` : `${b.name} انقطع`); else if (b && !a) toast(`${b.name} دخل`); else if (a && !b) toast(`${a.name} طلع، والكمبيوتر مكانه`); }
  if (m.you.away && !old?.you.away) toast('طولت، والكمبيوتر يلعب عنك. المس الشاشة ترجع', 15000, 'alert');
  const prev = game?.state, live = !!prev && !$('game').hidden; game = { state: { ...m.view, ...m.spy } };
  if (m.view.phase === 'last_window' || prev?.phase === 'last_window') lastWindow = Date.now() + (m.left ?? 0);
  // نافذة إلزامية فات وقتها
  if (sheetOpen && forced && (forced !== m.view.phase || (forced !== 'match_end' && forced !== 'round_end' && !m.view.waiting.includes(ME)))) closeQuiet();
  if (!live) { if (sheetOpen) closeQuiet(); return table(); }
  if (m.event && m.n === old.n + 1) {
    if (m.event.action.type === 'deal') { order = []; sel.clear(); showing = revealing = null; armed = { akka: false, baloot: false }; }
    if (m.event.seat !== 'system') announce(m.event.seat, m.event.action, prev);
    const keep = lastWindow; after(prev); if (m.view.phase === 'last_window') { lastWindow = keep; render(); }
  } else { if (m.n !== old.n) showing = null; render(); schedule(); }
}
/** العد يظهر آخر 15 ثانية فقط. يغيّر النص وحده حتى لا تضيع لمسة على زر */
function countdown() {
  if (!online?.data || !game || $('game').hidden || showing) return;
  const { left } = online.data, h = document.querySelector('#actions p span'); if (left === null || !h) return;
  const s = Math.max(0, Math.ceil((left - (Date.now() - online.at)) / 1000));
  if (game.state.phase === 'last_window') h.textContent = windowText(game.state, s); else if (s <= 15) h.textContent = `${h.textContent.split('، باقي')[0]}، باقي ${s}`;
}
function lobby() {
  const m = online.data, box = $('lobby'), y = m.you.seat, first = m.seats.findIndex(Boolean), base = y ?? (first < 0 ? 0 : first), net = online.net;
  const seat = i => {
    const p = m.seats[i];
    if (p && !(p.free && !p.you)) return el('div', { className: 'seat' + (p.you ? ' you' : '') }, el('span', {}, p.name, el('small', { textContent: p.you ? 'أنت' : p.online ? 'جاهز' : 'منقطع' })));
    const b = el('button', { className: 'seat open', onclick: () => net.send({ t: 'sit', seat: i }) }, el('span', {}, 'اجلس هنا', el('small', { textContent: 'أو يلعب الكمبيوتر' }))); return b;
  };
  const lead = m.seats[base]?.name, team = (a, b, title) => el('section', {}, el('h2', { textContent: title }), seat(a), seat(b));
  const titles = y !== null ? ['فريقك', 'الخصم'] : lead ? [`مع ${lead}`, `ضد ${lead}`] : ['فريق', 'فريق'];
  box.replaceChildren(el('h1', { textContent: 'الجلسة' }),
    el('p', { textContent: m.playing ? 'الصكة شغالة. اختر مقعد فاضي وادخل معهم.' : y === null ? 'اختر مكانك: معه أو ضده.' : 'أرسل الرابط لأخوياك. المقعد الفاضي يلعبه الكمبيوتر.' }),
    el('div', { className: 'teams' }, team(base, (base + 2) % 4, titles[0]), team((base + 1) % 4, (base + 3) % 4, titles[1])));
  if (m.waitingRoom.length && y !== null) box.append(el('p', { textContent: `يختارون مكانهم: ${m.waitingRoom.join('، ')}` }));
  if (y !== null) box.append(btn('أرسل الرابط', share, m.you.host ? '' : 'main'));
  if (m.you.host && !m.playing) {
    const f = el('fieldset', {}, el('legend', { textContent: 'مستوى الكمبيوتر' }));
    for (const [k, t] of Object.entries(LEVEL)) f.append(el('label', {}, el('input', { type: 'radio', name: 'roomLevel', value: k, checked: k === m.level, onchange: () => net.send({ t: 'cfg', level: k }) }), el('span', { textContent: t })));
    const slips = el('label', { className: 'switch' }, el('span', {}, 'الكمبيوتر يغلط أحيانًا', el('small', { textContent: 'عشان تصيده وتقيّد عليه' })), el('input', { type: 'checkbox', checked: m.slips, onchange: e => net.send({ t: 'cfg', slips: e.target.checked }) }));
    box.append(f, slips, btn('ابدأ الصكة', () => net.send({ t: 'start' }), 'main'));
  } else if (y !== null && !m.playing) box.append(el('p', { textContent: `ننتظر ${m.host ?? 'صاحب الجلسة'} يبدأ` }));
  box.append(el('button', { className: 'link', textContent: 'اطلع من الجلسة', onclick: leaveRoom }));
}
addEventListener('pointerdown', () => { if (online?.data?.you.away) { online.data.you.away = false; online.net.send({ t: 'here' }); document.querySelectorAll('.note.alert').forEach(e => e.remove()); } });

load();
for (const [k, t] of Object.entries(LEVEL)) { const i = el('input', { type: 'radio', name: 'level', value: k, checked: k === cfg.level, onchange: () => { cfg.level = k; save(); } }); $('levels').append(el('label', {}, i, el('span', { textContent: t }))); }
for (const [k, t] of Object.entries(THEME)) $('themes').append(el('label', {}, el('input', { type: 'radio', name: 'theme', value: k, checked: k === cfg.theme, onchange: () => setTheme(k) }), el('span', { textContent: t })));
$('slips').checked = cfg.slips; $('slips').onchange = e => { cfg.slips = e.target.checked; save(); };
['KS', 'JH', 'AS', 'QD', 'KC'].forEach((c, i) => { const e = el('img', { src: img(c), alt: '' }); e.style.transform = `rotate(${(i - 2) * 13}deg)`; $('homeFan').append(e); });
$('start').onclick = start; $('friends').onclick = newRoom; $('resume').onclick = table; $('help').onclick = helpSheet; $('score').onclick = scoreSheet; $('menu').onclick = menuSheet;
// مدخل مخفي بلا أثر في الشاشة: ثلاث لمسات على اسم اللعبة، أو على خانة الحكم أو عنوان الجلسة لمن فتحه من قبل
let knocks = []; const knocked = () => { const n = Date.now(); knocks = [...knocks.filter(x => n - x < 1200), n]; if (knocks.length < 3) return false; knocks = []; return true; };
document.querySelector('#home h1').addEventListener('click', () => { if (knocked()) cheatSheet(); });
$('lobby').addEventListener('click', e => { if (cfg.cheat && e.target.tagName === 'H1' && knocked()) cheatSheet(); });
$('deal').onclick = () => { if (!cfg.cheat || !game) return; zoom = null; if (knocked()) { hidden = false; render(); cheatSheet(); } else { hidden = !hidden; render(); } };
let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
resize(); home();
const invite = new URLSearchParams(location.search).get('r')?.toUpperCase(); if (/^[2-9A-HJKMNP-Z]{8}$/.test(invite ?? '')) enter(invite);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // نسخة جديدة وصلت: تُفتح فورًا إذا كان اللاعب في الرئيسية، وإلا في المرة التالية
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!$('home').hidden && !sheetOpen) location.reload(); }, { once: true });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
