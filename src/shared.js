// ===== LAST EXIT — общий код сервера и клиента (плоская карта) =====
const HALF = 2000; const NAVC = 20, NAVN = Math.ceil(HALF * 2 / NAVC); // сетка поиска пути врагов (server.js navField)          // карта 4000×4000, центр в (0,0), по краю вода
const TICK = 20, DT = 1 / TICK; // 20 обновлений в секунду
const SPEED = 175;          // скорость бега (ед/с)
const PR = 14;              // радиус персонажа
const MAXP = 10;            // игроков в матче
const VIEWD = 1150;         // кого присылать игроку (расстояние от камеры)
const HEAR = 520;           // на каком расстоянии слышно шаги за стеной
const WALLH = 64, WALLT = 6, DOOR = 44; // высота и толщина стен, ширина двери

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, s) => [a[0] * s, a[1] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = a => Math.hypot(a[0], a[1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const norm = a => { const l = Math.hypot(a[0], a[1]); return l > 1e-9 ? [a[0] / l, a[1] / l] : [1, 0]; };
const dirTo = (a, b) => norm(sub(b, a));
const perp = a => [-a[1], a[0]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const clampMap = (p, m = PR) => [Math.max(-HALF + m, Math.min(HALF - m, p[0])), Math.max(-HALF + m, Math.min(HALF - m, p[1]))];
function mkRng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const rndMap = (rnd, m = 60) => [(rnd() * 2 - 1) * (HALF - m), (rnd() * 2 - 1) * (HALF - m)];
function nearPt(rnd, c, r) { const a = rnd() * 6.2832, d = Math.sqrt(rnd()) * r; return [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]; }
const inMap = (p, m = 0) => Math.abs(p[0]) < HALF - m && Math.abs(p[1]) < HALF - m;

// ===== Оружие =====
// ammo: 0 лёгкие, 1 тяжёлые, 2 дробь, 3 снайперские
// bloom — на сколько растёт разброс за выстрел, maxB — предел, rec — как быстро сходится (в секунду)
// fall — сколько урона теряется к пределу дальности; zoom — насколько отдаляется камера с этим оружием
const WEAPONS = [
  null,
  { n: 'Пистолет', dmg: 22, rate: 3, mag: 12, rel: 1.1, range: 480, spread: .03, ammo: 0, pel: 1, bloom: .03, maxB: .12, rec: .5, fall: .3 },
  { n: 'Автомат', dmg: 16, rate: 8, mag: 30, rel: 2, range: 600, spread: .045, ammo: 1, pel: 1, bloom: .018, maxB: .14, rec: .35, fall: .25 },
  { n: 'Дробовик', dmg: 12, rate: 1.1, mag: 6, rel: 2.3, range: 280, spread: .30, ammo: 2, pel: 8, bloom: 0, maxB: 0, rec: 1, fall: .6 },
  { n: 'Снайперка', dmg: 95, rate: .7, mag: 5, rel: 2.6, range: 1300, spread: .003, ammo: 3, pel: 1, bloom: .06, maxB: .1, rec: .3, fall: 0, zoom: 1.45 },
  { n: 'ПП', dmg: 11, rate: 11, mag: 32, rel: 1.6, range: 420, spread: .085, ammo: 0, pel: 1, bloom: .012, maxB: .16, rec: .5, fall: .35 },
  { n: 'Винтовка', dmg: 38, rate: 2.2, mag: 10, rel: 2.2, range: 950, spread: .012, ammo: 1, pel: 1, bloom: .03, maxB: .1, rec: .4, fall: 0, zoom: 1.2 },
  { n: 'Пулемёт', dmg: 14, rate: 9, mag: 75, rel: 4, range: 650, spread: .07, ammo: 1, pel: 1, bloom: .01, maxB: .18, rec: .3, fall: .25 },
  { n: 'Револьвер', dmg: 45, rate: 1.4, mag: 6, rel: 2.2, range: 520, spread: .02, ammo: 0, pel: 1, bloom: .05, maxB: .12, rec: .4, fall: .3 },
  { n: 'Карабин', dmg: 13, rate: 9, mag: 30, rel: 1.8, range: 580, spread: .035, ammo: 0, pel: 1, bloom: .012, maxB: .1, rec: .45, fall: .25 },
];
// текущий разброс (радианы): базовый + отдача; на бегу хуже, на месте точнее
const curSpread = (W, bloom, moving) => (W.spread + (W.pel > 1 ? 0 : bloom)) * (moving && W.pel === 1 ? 1.7 : 1) + (moving && W.pel === 1 ? .015 : 0);
const RARITY = ['#b8bcc4', '#51cf66', '#4dabf7', '#cc5de8', '#ffc61a']; // серое → золотое
const RMULT = [1, 1.08, 1.16, 1.25, 1.35];
const AMMO_COL = ['#ffd43b', '#ff922b', '#ff6b6b', '#74c0fc'];
const AMMO_PACK = [24, 30, 10, 6];
const AMMO_MAX = [200, 200, 60, 40];

// ===== Высадка и огонь =====
const DROP_T = 18;   // секунд летит транспорт над картой
const SHIP_V = 240;  // скорость транспорта
const FALL_T = 2.6;  // секунд на парашюте
const ZONE_T0 = 75;  // через сколько секунд огонь начинает сжиматься (сначала — побегать, собрать лут)
const R0 = 2900;     // начальный круг накрывает всю карту
// этапы: радиус безопасного круга, скорость фронта огня (всегда медленнее игрока 175), пауза после этапа, урон/с
const ZR = [1800, 1250, 850, 540, 300, 140, 45, 0];
const ZV = [30, 34, 38, 44, 52, 60, 68, 76];
const ZP = [30, 24, 18, 14, 12, 10, 8, 0];
const ZDPS = [3, 4, 6, 8, 11, 15, 20, 30];
const ZONE = ZR.map((r, k) => [r, Math.max(6, ((k ? ZR[k - 1] : R0) - r) / ZV[k]), ZP[k]]);
// центры кругов: каждый следующий — случайно внутри прошлого
function makePlan(rnd) {
  let c = nearPt(rnd, [0, 0], 450), prev = R0; const cs = [];
  for (let k = 0; k < ZONE.length; k++) {
    const r = ZONE[k][0];
    if (k > 0 && r > 0) { const d = (prev - r) * (.25 + .45 * rnd()), a = rnd() * 6.2832; c = clampMap([c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d], 150); }
    cs.push(c); prev = r;
  }
  return cs;
}
function zoneAt(t, cs) {
  let c = [0, 0], rho = R0; t -= ZONE_T0;
  if (t < 0 || !cs) return { c, rho, k: 0, mv: 0, left: Math.max(0, -t), pre: 1 };
  for (let k = 0; k < ZONE.length; k++) {
    const [r, dur, pause] = ZONE[k];
    if (t < dur) { const f = t / dur; return { c: lerp(c, cs[k], f), rho: rho + (r - rho) * f, k, mv: 1, left: dur - t }; }
    t -= dur; c = cs[k]; rho = r;
    if (t < pause) return { c, rho, k: k + 1, mv: 0, left: pause - t };
    t -= pause;
  }
  return { c, rho: 0, k: ZONE.length, mv: 0, left: 0 };
}
// следующий круг (пунктир): показываем во время паузы и до начала
const nextZone = (z, cs) => (!z.mv && cs && z.k < ZONE.length) ? { c: cs[z.k], rho: ZONE[z.k][0] } : null;
const zoneDps = z => ZDPS[Math.min(ZDPS.length - 1, Math.max(0, z.mv ? z.k : z.k - 1))];
const outZone = (p, z) => !z.pre && dist(p, z.c) > z.rho;
const shipPos = (S, D, t) => add(S, D, SHIP_V * Math.max(0, Math.min(DROP_T, t)));

// ===== Мир (одинаковый у сервера и клиента) =====
const BIOMES = [
  { n: 'city', c: [-1060, -1040], r: 580, col: '#a3aab3' },
  { n: 'base', c: [1100, -1080], r: 500, col: '#ab9d68' },
  { n: 'farm', c: [-1120, 1060], r: 520, col: '#e2c35f' },
  { n: 'market', c: [40, -20], r: 400, col: '#868d96' },
  { n: 'snow', c: [1100, 1080], r: 540, col: '#eef3f8' },
  { n: 'desert', c: [0, 1440], r: 430, col: '#e6c88e' },
];
// shape: 0 круг, 1 прямоугольник; pass — пули пролетают; nc — не мешает ходить
const OT = {
  tree: { s: 0 }, pine: { s: 0 }, rock: { s: 0 }, hay: { s: 0 }, cactus: { s: 0 }, snowman: { s: 0 },
  house: { s: 0 }, car: { s: 1, hp: 160 }, truck: { s: 1, hp: 240 }, crate: { s: 0, hp: 45 }, wall: { s: 1 }, igloo: { s: 0 }, tent: { s: 1 },
  bw: { s: 1 }, furn: { s: 1, pass: 1 }, barrel: { s: 0, hp: 30 }, fence: { s: 1, pass: 1 }, bush: { s: 0, nc: 1, pass: 1 },
  grave: { s: 1, pass: 1 }, deadtree: { s: 0 }, ifence: { s: 1, pass: 1 }, antenna: { s: 0, pass: 1 }, billboard: { s: 1 }, dish: { s: 0, pass: 1 }, junk: { s: 0 }, shed: { s: 1 },
  shut: { s: 1 }, sandbag: { s: 1, pass: 1 }, jersey: { s: 1 }, bus: { s: 1, hp: 320 }, // bus — брошенные автобусы // баррикады: мешки (пули пролетают, ранние зомби не перелезают) и бетонные блоки
};
// здания: план из комнат (BSP-деление), двери между комнатами, окна (пули и взгляд проходят, человек — нет)
// style: стены/пол/крыша; hall — большой зал без деления; maxRoom — размер комнаты
const BKIND = {
  house: { w: 360, h: 280, maxRoom: 200, doors: 2, door: 48, window: 40, wallHeight: 88, yard: [640, 560], style: 'plaster', floor: 'wood', roof: 'gable', furn: 'home' },
  villa: { w: 220, h: 160, maxRoom: 90, doors: 3, style: 'brick', floor: 'wood', roof: 'gable', furn: 'home' },
  apart: { w: 320, h: 210, maxRoom: 95, doors: 4, style: 'plaster2', floor: 'tile', roof: 'flat', furn: 'home' },
  office: { w: 280, h: 200, maxRoom: 100, doors: 3, style: 'concrete', floor: 'tile', roof: 'flat', furn: 'office' },
  barracks: { w: 300, h: 130, maxRoom: 90, doors: 3, style: 'concrete', floor: 'concrete', roof: 'flat', furn: 'barracks' },
  hangar: { w: 320, h: 220, maxRoom: 90, doors: 3, style: 'metal', floor: 'concrete', roof: 'gable', furn: 'store', hall: .66, door: 70 },
  bunker: { w: 130, h: 96, maxRoom: 70, doors: 1, style: 'concrete', floor: 'concrete', roof: 'flat', furn: 'store', slit: 1 },
  barn: { w: 200, h: 130, maxRoom: 80, doors: 2, style: 'wood', floor: 'dirt', roof: 'gable', furn: 'barn', hall: .7, door: 64 },
  market: { w: 400, h: 270, maxRoom: 90, doors: 4, style: 'concrete', floor: 'tile', roof: 'flat', furn: 'store', hall: .68, door: 60 },
  lodge: { w: 230, h: 160, maxRoom: 90, doors: 2, style: 'wood', floor: 'wood', roof: 'gable', furn: 'home' },
  // церкви сект: один зал, алтарь в конце
  ch0: { door: 72, w: 360, h: 240, maxRoom: 600, wallHeight: 88, window: 40, doors: 2, style: 'hallplaster', floor: 'tile', roof: 'lowgable', furn: 'church', church: 0 },
  ch1: { door: 64, w: 300, h: 210, maxRoom: 600, wallHeight: 94, window: 28, doors: 2, style: 'orderstone', floor: 'concrete', roof: 'steep', furn: 'church', church: 1 },
  ch2: { door: 64, w: 320, h: 220, maxRoom: 600, wallHeight: 78, doors: 2, style: 'bunkercoat', floor: 'concrete', roof: 'foil', furn: 'church', church: 2, slit: 1 },
  ch3: { door: 72, w: 380, h: 260, maxRoom: 600, wallHeight: 96, window: 40, doors: 2, style: 'civic', floor: 'tile', roof: 'billboards', furn: 'church', church: 3 },
  adobe: { w: 200, h: 170, maxRoom: 85, doors: 2, style: 'adobe', floor: 'dirt', roof: 'flat', furn: 'home' },
};
const WIN = 30; // ширина окна
function genWorld() {
  const rnd = mkRng(424242), objs = [], blds = [];
  const hqApproaches = [], housePlots = [];
  // Коридор от входа: ширина 120, длина 260. Не занимаем его декором и случайными объектами.
  const blocksApproach = (p, m) => hqApproaches.some(([a, b]) => {
    const v = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), v) / dot(v, v)));
    return dist(p, add(a, v, t)) < 60 + m;
  });
  // ===== дорожная сеть (с 24.11): сначала дороги, потом дома фасадом к ним. Ширины под масштаб игрока (~34 ед. = 1 м):
  // main — трасса через посёлок, 2 полосы (~6 м + обочины); street — улица (~4.5 м); dirt — грунтовка (~3.5 м).
  const roads = [], RW = { main: 200, street: 150, dirt: 110 };
  const road = (k, pts) => roads.push({ k, w: RW[k], pts });
  road('main', [[-2000, -40], [-1300, -15], [-560, -45], [40, -20], [760, 15], [1400, -25], [2000, 0]]); // трасса запад—восток
  road('main', [[30, -2000], [10, -1300], [50, -560], [40, -20], [70, 640], [20, 1260], [40, 2000]]); // трасса север—юг
  // город (северо-запад): сетка кварталов ~720×720, улицы выходят на обе трассы
  road('street', [[-1900, -1450], [-1720, -1450], [-900, -1450], [13, -1450]]); road('street', [[-1900, -760], [-1720, -760], [-900, -760], [45, -760]]);
  road('street', [[-1720, -1900], [-1720, -1450], [-1720, -760], [-1720, -28]]); road('street', [[-900, -1900], [-900, -1450], [-900, -760], [-900, -40], [-900, 340]]);
  road('street', [[-900, 340], [56, 340], [620, 345]]); // южная улица от центра
  { const c = BIOMES[1].c; road('street', [[20, c[1]], [c[0] - 300, c[1] + 20], [c[0] + 300, c[1]]]); road('street', [[c[0], c[1] - 380], [c[0], c[1] + 360]]); } // военная база: подъезд от трассы и плац
  { const c = BIOMES[2].c; road('dirt', [[c[0] + 60, -40], [c[0], c[1] - 200], [c[0] - 20, c[1] + 420]]); road('dirt', [[c[0] - 420, c[1] + 60], [c[0] + 420, c[1] + 40], [30, c[1] + 90]]); } // ферма: грунтовки
  { const c = BIOMES[4].c; road('dirt', [[55, c[1] - 40], [c[0] - 200, c[1] - 10], [c[0] + 160, c[1] + 10]]); } // лес
  const rsegs = []; for (const r of roads) for (let i = 1; i < r.pts.length; i++) rsegs.push([r.pts[i - 1], r.pts[i], r.w, r.k]);
  const segD = (p, [a, b]) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(1e-6, dot(ab, ab)))); return dist(p, add(a, ab, t)); };
  const onRoad = (p, m) => rsegs.some(s => segD(p, s) < s[2] / 2 + m);
  // точка вдоль полилинии по длине s: [точка, направление]
  const alongR = (r, s) => { for (let i = 1; i < r.pts.length; i++) { const L = dist(r.pts[i - 1], r.pts[i]); if (s <= L || i === r.pts.length - 1) { const d = norm(sub(r.pts[i], r.pts[i - 1])); return [add(r.pts[i - 1], d, Math.min(s, L)), d]; } s -= L; } };
  const rLen = r => { let L = 0; for (let i = 1; i < r.pts.length; i++) L += dist(r.pts[i - 1], r.pts[i]); return L; };
  // место под здание у дороги: фасадом к улице, отступ от края дороги
  const roadSpot = (cen, R, depth, kinds = ['main', 'street', 'dirt']) => { const c = rsegs.filter(s => kinds.includes(s[3]) && (!cen || segD(cen, s) < R)); if (!c.length) return null;
    const s = c[Math.floor(rnd() * c.length)], q = lerp(s[0], s[1], .1 + rnd() * .8), d = norm(sub(s[1], s[0])), side = rnd() < .5 ? 1 : -1, n = perp(d);
    const p = add(q, n, side * (s[2] / 2 + 46 + depth / 2)), v = [-n[0] * side, -n[1] * side]; return [p, Math.atan2(-v[0], v[1])]; };
  // прямоугольник (здание с двором) не должен залезать на дорогу: проверяем точки по контуру и внутри
  const rectOnRoad = (p, a, W, H) => { const u = [Math.cos(a), Math.sin(a)], v = perp(u); for (let x = -W / 2; x <= W / 2 + 1; x += Math.max(30, W / 8)) for (let y = -H / 2; y <= H / 2 + 1; y += Math.max(30, H / 8)) if (onRoad(add(add(p, u, x), v, y), 14)) return true; return false; };
  const free = (p, m, rect) => { if (blocksApproach(p, m) || (rect ? rectOnRoad(p, rect[0], rect[1], rect[2]) : onRoad(p, Math.max(8, m * .8))) || housePlots.some(b => { const r = sub(p, b.p); return Math.hypot(Math.max(0, Math.abs(dot(r, b.u)) - b.yard[0] / 2), Math.max(0, Math.abs(dot(r, b.v)) - b.yard[1] / 2)) < m; })) return false; for (const o of objs) if (o.bid === undefined && !o.gone && dist(o.p, p) < m + o.rad) return false; for (const b of blds) if (dist(b.p, p) < m + (b.kind === 'ch0' ? 370 : b.kind === 'ch3' ? 330 : b.rad)) return false; return true; };
  function putA(type, p, w, h, a) {
    const u = [Math.cos(a), Math.sin(a)];
    const o = { id: objs.length, type, p, a, u, v: perp(u), w, h, rad: Math.hypot(w, h) / 2, sh: OT[type].s };
    if (OT[type].hp) o.hp = OT[type].hp; if (OT[type].nc) o.nc = 1; if (OT[type].pass) o.pass = 1; objs.push(o); return o;
  }
  const put = (type, p, w, h) => putA(type, p, w, h, rnd() * 6.2832);
  function many(type, cen, r, w, h, n, gap = 30, tries = 1) {
    for (let i = 0; i < n; i++) for (let k = 0; k < tries; k++) { const p = cen ? nearPt(rnd, cen, r) : rndMap(rnd, 80); if (inMap(p, 60) && free(p, Math.max(w, h) / 2 + gap)) { put(type, p, w, h); break; } }
  }
  function building(kind, p, ang) {
    const K = BKIND[kind], W2 = K.w / 2, H2 = K.h / 2, t = WALLT, D = DOOR, ED = K.door || DOOR;
    const randomAngle = Math.floor(rnd() * 4) * 1.5708 + (rnd() - .5) * .3;
    // Вход церкви находится на локальной стороне -X; сохраняем оба вызова rnd для угла.
    const a = K.church !== undefined ? Math.atan2(p[1], p[0]) + (K.church === 2 ? -.32 : .32) : ang !== undefined ? ang : randomAngle, u = [Math.cos(a), Math.sin(a)], v = perp(u);
    const b = { id: blds.length, kind, p, a, u, v, w: K.w, h: K.h, rad: Math.hypot(K.w, K.h) / 2, walls: [], furn: [], doors: [], rooms: [], idoors: [] };
    const L = (x, y) => add(add(p, u, x), v, y);
    const seg = (x0, y0, x1, y1, win) => { const ln = Math.hypot(x1 - x0, y1 - y0); if (ln < 3) return; const hor = Math.abs(y1 - y0) < 1e-6;
      const o = putA('bw', L((x0 + x1) / 2, (y0 + y1) / 2), hor ? ln : t, hor ? t : ln, a); o.bid = b.id; o.lx = (x0 + x1) / 2; o.ly = (y0 + y1) / 2; o.hor = hor; o.len = ln;
      if (win) { o.win = 1; o.pass = 1; } b.walls.push(o.id); };
    // стена от s0 до s1 вдоль оси (hor: по x на высоте c; иначе по y на x=c) с проёмами [центр, ширина, окно?]
    const wallLine = (hor, c, s0, s1, gaps) => { let s = s0; for (const [g, w, win] of gaps.sort((m, n) => m[0] - n[0])) { const g0 = g - w / 2, g1 = g + w / 2; if (g0 > s) hor ? seg(s, c, g0, c) : seg(c, s, c, g0); if (win) hor ? seg(g0, c, g1, c, 1) : seg(c, g0, c, g1, 1); s = g1; } if (s1 > s) hor ? seg(s, c, s1, c) : seg(c, s, c, s1); };
    // 1) комнаты: делим прямоугольник пополам, пока комнаты большие
    const inner = { x0: -W2 + t, x1: W2 - t, y0: -H2 + t, y1: H2 - t }, splits = [];
    function split(r, depth, hallOk) {
      const w = r.x1 - r.x0, h = r.y1 - r.y0, along = w >= h; // делим по длинной стороне
      if (r.hall || (w <= K.maxRoom * 1.25 && h <= K.maxRoom * 1.25) || depth > 6) { b.rooms.push(r); return; }
      let f = .38 + rnd() * .24; if (hallOk && K.hall) f = K.hall;
      if (along) { const x = r.x0 + w * f; splits.push({ hor: false, c: x, s0: r.y0, s1: r.y1 }); const A = { x0: r.x0, x1: x - t / 2, y0: r.y0, y1: r.y1 }, B = { x0: x + t / 2, x1: r.x1, y0: r.y0, y1: r.y1 }; if (hallOk && K.hall) A.hall = 1; split(A, depth + 1); split(B, depth + 1); }
      else { const y = r.y0 + h * f; splits.push({ hor: true, c: y, s0: r.x0, s1: r.x1 }); const A = { x0: r.x0, x1: r.x1, y0: r.y0, y1: y - t / 2 }, B = { x0: r.x0, x1: r.x1, y0: y + t / 2, y1: r.y1 }; if (hallOk && K.hall) A.hall = 1; split(A, depth + 1); split(B, depth + 1); }
    }
    if (kind === 'house') {
      // Фиксированный план: прихожая спереди, общая комната и спальня сзади.
      splits.push({ hor: true, c: 50, s0: inner.x0, s1: inner.x1 }, { hor: false, c: 30, s0: inner.y0, s1: 50 });
      b.rooms.push({ x0: inner.x0, x1: inner.x1, y0: 53, y1: inner.y1, use: 'entry' },
        { x0: inner.x0, x1: 27, y0: inner.y0, y1: 47, use: 'living' },
        { x0: 33, x1: inner.x1, y0: inner.y0, y1: 47, use: 'bedroom' });
    } else split(inner, 0, true);
    // внутренние стены с дверью (каждое деление — один проём → все комнаты связаны)
    for (const sp of splits) {
      // где к этой стене примыкают другие перегородки — дверь туда не ставим
      const bad = splits.filter(o => o !== sp && o.hor !== sp.hor && (Math.abs(o.s0 - sp.c) < 8 || Math.abs(o.s1 - sp.c) < 8) && o.c > sp.s0 && o.c < sp.s1).map(o => o.c);
      // место для двери: подальше от примыканий (хватает 14 ед., чтобы человек прошёл)
      let g = (sp.s0 + sp.s1) / 2, best = -1; const g0 = sp.s0 + D / 2 + 2, g1 = sp.s1 - D / 2 - 2;
      for (let k = 0; k < 24; k++) { const c = g0 + (g1 - g0) * ((k + rnd()) / 24), m = Math.min(40, ...bad.map(x => Math.abs(x - c)), 99) + rnd() * 8; if (m > best) { best = m; g = c; } }
      wallLine(sp.hor, sp.c, sp.s0, sp.s1, [[g, D, 0]]);
      b.idoors.push(sp.hor ? [g, sp.c] : [sp.c, g]);
    }
    // 2) наружные стены: двери и окна
    const sides = [[true, H2 - t / 2, -W2, W2, 1], [true, -H2 + t / 2, -W2, W2, -1], [false, -W2 + t / 2, -H2 + t, H2 - t, -1], [false, W2 - t / 2, -H2 + t, H2 - t, 1]];
    const doorsAt = sides.map(() => []);
    const sk = sides.map(sd => (sd[3] - sd[2]) + (rnd() - .5) * 40), order = [0, 1, 2, 3].sort((i, j) => sk[j] - sk[i] || i - j); // без рандома внутри sort — мир одинаковый везде
    if (K.church !== undefined) doorsAt[2].push(1); // церковь: вход в торце, напротив алтаря
    else if (kind === 'house') { doorsAt[0].push(1); doorsAt[1].push(1); }
    else for (let k = 0; k < K.doors; k++) doorsAt[order[k % 4]].push(1);
    sides.forEach(([hor, c, s0, s1, sg], si) => {
      const joins = splits.filter(o => o.hor !== hor && (Math.abs(o.s0 - (hor ? c - sg * t / 2 : c - sg * t / 2)) < 10 || Math.abs(o.s1 - (c - sg * t / 2)) < 10)).map(o => o.c);
      const gaps = [], clear = g => joins.every(j => Math.abs(j - g) > 24) && gaps.every(([x, w]) => Math.abs(x - g) > w / 2 + 20) && g - 26 > s0 + 10 && g + 26 < s1 - 10;
      for (const _ of doorsAt[si]) { for (let k = 0; k < 30; k++) { const randomG = s0 + ED / 2 + 14 + rnd() * (s1 - s0 - ED - 28), g = kind === 'house' ? 0 : randomG; if (clear(g)) { gaps.push([g, ED, 0]); const lp = hor ? [g, c] : [c, g], n = hor ? [0, sg] : [sg, 0]; b.doors.push({ i: L(lp[0] - n[0] * 28, lp[1] - n[1] * 28), o: L(lp[0] + n[0] * 30, lp[1] + n[1] * 30) }); break; } } }
      // окна через каждые ~70
      // окна: равномерно в свободных промежутках между дверями и перегородками
      const ww = K.slit ? 22 : K.window || WIN, blk = [[s0 - 1, s0 + 14], [s1 - 14, s1 + 1], ...gaps.map(([g, w]) => [g - w / 2 - 12, g + w / 2 + 12]), ...joins.map(j => [j - 19, j + 19])].sort((m, n) => m[0] - n[0]);
      let cur = blk[0][1]; for (const [x0, x1] of blk.slice(1)) { if (x0 > cur) { const lf = x0 - cur; if (lf >= ww + 6) { const n = Math.max(1, Math.floor(lf / 56)); for (let k = 0; k < n; k++) gaps.push([cur + (k + .5) * lf / n, ww, 1]); } } cur = Math.max(cur, x1); }
      wallLine(hor, c, s0, s1, gaps);
    });
    // 3) мебель по комнатам — у стен, не перекрывая двери
    const doorPts = b.idoors.concat(b.doors.map(d => { const r = sub(lerp(d.i, d.o, .5), p); return [dot(r, u), dot(r, v)]; }));
    const placed = [], fu = (fk, x, y, w, h, fs) => { const lp = [x, y]; if (doorPts.some(d => Math.abs(d[0] - x) < w / 2 + 18 && Math.abs(d[1] - y) < h / 2 + 18) || placed.some(q => Math.abs(q[0] - x) < (q[2] + w) / 2 + 3 && Math.abs(q[1] - y) < (q[3] + h) / 2 + 3)) return null; placed.push([x, y, w, h]); const o = putA(fk === 'crate' ? 'crate' : fk === 'hay' ? 'hay' : fk === 'barrel' ? 'barrel' : 'furn', L(x, y), w, h, a); o.fk = fk; o.lx = x; o.ly = y; if (fs !== undefined) o.fs = fs; o.bid = b.id; b.furn.push(o.id); return o; };
    // мебель у стены: side 0 — стена y0 (смотрит в +y), 1 — y1, 2 — x0, 3 — x1; t — место вдоль стены; W — вдоль стены, D — глубина
    // проход: глубины мебели у противоположных стен + ширина человека не больше комнаты
    const dep = new Map(), PASS = PR * 2 + 16;
    const atWall = (r, fk, W, D, side, t) => { const rw = r.x1 - r.x0, rh = r.y1 - r.y0, L_ = side < 2 ? rw : rh; if (W + 8 > L_) return null; const q = W / 2 + 4 + t * (L_ - W - 8);
      const dp = dep.get(r) || [0, 0, 0, 0]; if (D + 3 + dp[side ^ 1] + PASS > (side < 2 ? rh : rw)) return null;
      const o = side === 0 ? fu(fk, r.x0 + q, r.y0 + D / 2 + 3, W, D, 0) : side === 1 ? fu(fk, r.x0 + q, r.y1 - D / 2 - 3, W, D, 1) : side === 2 ? fu(fk, r.x0 + D / 2 + 3, r.y0 + q, D, W, 2) : fu(fk, r.x1 - D / 2 - 3, r.y0 + q, D, W, 3);
      if (o) { dp[side] = Math.max(dp[side], D + 3); dep.set(r, dp); } return o; };
    const wallTry = (r, fk, W, D) => { const s0 = Math.floor(rnd() * 4), t0 = rnd(); for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const o = atWall(r, fk, W, D, (s0 + i) % 4, (t0 + j * .25) % 1.0001); if (o) return o; } return null; }; // все стены по кругу, 5 мест на каждой
    const mid = (r, fk, W, D, fs = 0) => Math.min(r.x1 - r.x0 - W, r.y1 - r.y0 - D) < PASS * 2 + 30 ? null : fu(fk, (r.x0 + r.x1) / 2 + (rnd() - .5) * 10, (r.y0 + r.y1) / 2 + (rnd() - .5) * 10, W, D, fs);
    // наборы по назначению комнаты (размеры близки к настоящим: 34 ед. ≈ 1 м)
    const ROOM = {
      living: r => { wallTry(r, 'sofa', 62, 26); wallTry(r, 'tv', 36, 14); wallTry(r, 'bookcase', 34, 12); if (rnd() < .6) wallTry(r, 'armchair', 26, 26); mid(r, 'ctable', 30, 18); },
      kitchen: r => { const sd = Math.floor(rnd() * 4); atWall(r, 'counter', 56, 20, sd, rnd() * .5) || wallTry(r, 'counter', 44, 20); wallTry(r, 'stove', 20, 20); wallTry(r, 'fridge', 22, 22); const tb = mid(r, 'table', 30, 24); if (tb) for (const [dx, dy] of [[-23, 0], [23, 0]]) fu('chair', tb.lx + dx, tb.ly + dy, 12, 12, dx < 0 ? 2 : 3); },
      bedroom: r => { const sd = Math.floor(rnd() * 4); atWall(r, 'bed', 44, 62, sd, .2 + rnd() * .6) || wallTry(r, 'bed', 44, 62) || wallTry(r, 'bedL', 62, 40) || wallTry(r, 'bedL', 58, 30); /* в тесной комнате — боком к стене */ wallTry(r, 'wardrobe', 38, 18); if (rnd() < .6) wallTry(r, 'dresser', 28, 14); },
      bath: r => { wallTry(r, 'bath', 50, 22); wallTry(r, 'toilet', 14, 18); wallTry(r, 'sink', 18, 14); },
      office: r => { for (let i = 0; i < 2; i++) { const d = wallTry(r, 'desk', 40, 22); if (d) fu('chair', d.lx + (d.fs === 2 ? 22 : d.fs === 3 ? -22 : 0), d.ly + (d.fs === 0 ? 22 : d.fs === 1 ? -22 : 0), 12, 12, d.fs); } wallTry(r, 'filing', 18, 16); if (rnd() < .6) wallTry(r, 'filing', 18, 16); wallTry(r, 'bookcase', 34, 12); },
      barracks: r => { for (let i = 0; i < 3; i++) wallTry(r, 'bunk', 28, 60); for (let i = 0; i < 2; i++) wallTry(r, 'locker', 30, 14); if (rnd() < .5) wallTry(r, 'gunrack', 36, 10); },
      store: r => { for (let i = 0; i < 2; i++) wallTry(r, 'shelf', 50, 14); wallTry(r, 'crate', 30, 30); if (rnd() < .5) wallTry(r, 'barrel', 18, 18); },
      barn: r => { wallTry(r, 'hay', 30, 30); wallTry(r, 'crate', 30, 30); if (rnd() < .5) wallTry(r, 'hay', 30, 30); },
    };

    const SETS = { home: [['bed', 24, 40], ['table', 30, 20], ['sofa', 40, 16], ['shelf', 34, 10], ['desk', 28, 14]], office: [['desk', 30, 16], ['desk', 30, 16], ['shelf', 40, 10], ['table', 40, 22]], barracks: [['bunk', 20, 40], ['bunk', 20, 40], ['shelf', 30, 10], ['crate', 30, 30]], store: [['shelf', 50, 12], ['crate', 30, 30], ['barrel', 18, 18]], barn: [['hay', 30, 30], ['crate', 30, 30], ['hay', 30, 30]] };
    // жилые дома: самая большая комната — гостиная, дальше кухня, спальни; маленькая — ванная
    const homeUse = []; if (K.furn === 'home' && kind !== 'house') { const order = b.rooms.map((r, i) => [i, (r.x1 - r.x0) * (r.y1 - r.y0)]).sort((m, n) => n[1] - m[1] || m[0] - n[0]);
      order.forEach(([i, ar], k) => { homeUse[i] = k === 0 ? 'living' : k === 1 ? 'kitchen' : k === order.length - 1 && ar < 9500 && order.length > 2 ? 'bath' : k % 2 ? 'kitchen' : 'bedroom'; });
      if (order.length >= 3 && !homeUse.includes('bedroom')) homeUse[order[2][0]] = 'bedroom'; }
    for (const r of b.rooms) {
      const set = SETS[K.furn], rw = r.x1 - r.x0, rh = r.y1 - r.y0;
      if (kind === 'house') {
        if (r.use === 'entry') { fu('shelf', r.x0 + 36, r.y1 - 12, 54, 14); fu('bench', r.x1 - 38, r.y1 - 15, 56, 20); }
        if (r.use === 'living') { fu('sofa', r.x0 + 52, r.y0 + 20, 80, 28); fu('table', r.x0 + 68, r.y0 + 90, 64, 40); fu('shelf', r.x0 + 10, r.y0 + 90, 14, 64); }
        if (r.use === 'bedroom') { fu('bed', r.x1 - 40, r.y0 + 54, 46, 88); fu('shelf', r.x1 - 40, r.y1 - 12, 56, 14); }
        continue;
      }
      if (K.furn === 'church') { // церковь: алтарь у дальней стены, скамьи рядами, проход посередине
        const al = fu('altar' + K.church, r.x1 - 16, (r.y0 + r.y1) / 2, 20, 44); if (al) b.altar = al.id;
        const bx = fu('dbox', r.x1 - 14, r.y1 - 12, 14, 14) || fu('dbox', r.x1 - 14, r.y0 + 12, 14, 14); if (bx) b.box = bx.id; // ящик пожертвований у алтаря
        const bw = Math.max(20, rh / 2 - 34); for (let x = r.x0 + 48; x < r.x1 - 52; x += 30) { fu('bench', x, r.y0 + 8 + bw / 2, 12, bw); fu('bench', x, r.y1 - 8 - bw / 2, 12, bw); }
        continue; }
      if (r.hall) { // зал: ряды стеллажей
        const rowsY = Math.floor((rh - 60) / 56); for (let i = 0; i < rowsY; i++) { const y = r.y0 + 45 + i * 56; for (let x = r.x0 + 50; x < r.x1 - 50; x += 90) fu(K.furn === 'barn' ? 'hay' : rnd() < .7 ? 'shelf' : 'crate', x, y, K.furn === 'barn' ? 30 : 60, K.furn === 'barn' ? 30 : 12); } continue; }
      if (K.furn === 'home') { r.use = r.use || homeUse[b.rooms.indexOf(r)]; ROOM[r.use](r); continue; }
      ROOM[K.furn] ? ROOM[K.furn](r) : null;
    }
    // граф комнат: какие комнаты соединяет каждая дверь
    const rIn = (r, q, m) => q[0] > r.x0 - m && q[0] < r.x1 + m && q[1] > r.y0 - m && q[1] < r.y1 + m;
    b.adj = []; for (const dp of b.idoors) { const rs = b.rooms.map((r, i) => rIn(r, dp, t + 2) ? i : -1).filter(i => i >= 0); if (rs.length >= 2) b.adj.push({ a: rs[0], b: rs[1], p: dp }); }
    for (const d of b.doors) { const r_ = sub(d.i, p), lp = [dot(r_, u), dot(r_, v)]; d.room = Math.max(0, b.rooms.findIndex(r => rIn(r, lp, 4))); }
    // проверка: во все комнаты можно зайти; если мебель мешает — убираем её
    let wallGrid = null; // стены не меняются — их сетку считаем один раз на здание
    const allOk = () => { const S = 6, X = b.w / 2 + 30, Y = b.h / 2 + 30, nx = Math.ceil(2 * X / S), ny = Math.ceil(2 * Y / S);
      const stamp = (ok, ob) => { for (const o of ob) { const r_ = sub(o.p, p), lx = dot(r_, u), ly = dot(r_, v), e = o.rad + PR + 4; // каждое препятствие закрывает только клетки рядом с собой
        for (let j = Math.max(0, Math.floor((ly - e + Y) / S)); j <= Math.min(ny - 1, Math.ceil((ly + e + Y) / S)); j++) for (let i = Math.max(0, Math.floor((lx - e + X) / S)); i <= Math.min(nx - 1, Math.ceil((lx + e + X) / S)); i++) { const k = j * nx + i; if (!ok[k]) continue; const x = -X + i * S, y = -Y + j * S; if (Math.abs(x) > b.w / 2 + 2 || Math.abs(y) > b.h / 2 + 2) continue; if (objPush(o, L(x, y), PR + 3)) ok[k] = 0; } } };
      if (!wallGrid) { wallGrid = new Uint8Array(nx * ny).fill(1); stamp(wallGrid, b.walls.map(i => objs[i])); }
      const ok = wallGrid.slice(), seen = new Uint8Array(nx * ny); stamp(ok, b.furn.map(i => objs[i]).filter(o => !o.gone));
      const Q = [0]; seen[0] = 1; while (Q.length) { const k = Q.pop(), i = k % nx, j = (k / nx) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a2 = i + di, c = j + dj; if (a2 < 0 || c < 0 || a2 >= nx || c >= ny) continue; const q = c * nx + a2; if (!seen[q] && ok[q]) { seen[q] = 1; Q.push(q); } } }
      return b.rooms.every(r => { for (let j = Math.ceil((r.y0 + Y) / S); -Y + j * S < r.y1; j++) for (let i = Math.ceil((r.x0 + X) / S); -X + i * S < r.x1; i++) if (seen[j * nx + i]) return true; return false; }); };
    if (!allOk()) { const F = b.furn.map(i => objs[i]); F.forEach(o => o.gone = 1);
      if (!allOk()) F.forEach(o => delete o.gone); // комната недоступна и без мебели — дело не в мебели
      else for (const r of b.rooms) { const G_ = F.filter(o => o.lx > r.x0 && o.lx < r.x1 && o.ly > r.y0 && o.ly < r.y1); if (!G_.length) continue; G_.forEach(o => delete o.gone); // сначала всю комнату разом
        if (!allOk()) { G_.forEach(o => o.gone = 1); for (const o of G_) { delete o.gone; if (!allOk()) o.gone = 1; } } } } // не вышло — по одной вещи
    blds.push(b); if (K.yard) { b.yard = K.yard; housePlots.push(b);
      // За калитками тоже нужен свободный подход, иначе случайный объект запирает двор.
      for (const d of b.doors) hqApproaches.push([d.o, add(d.o, norm(sub(d.o, d.i)), Math.max(...K.yard) / 2 + 80 - dist(d.o, p))]);
    } return b;
  }
  function manyB(kinds, cen, r, n, tries = 70) { for (let i = 0; i < n; i++) { const kind = kinds[Math.floor(rnd() * kinds.length)], K = BKIND[kind], m = Math.hypot(...(K.yard || [K.w, K.h])) / 2 + 30;
    for (let k = 0; k < tries; k++) { const rs = k < tries * .8 ? roadSpot(cen, cen ? r + 200 : 0, (K.yard ? K.yard[1] : K.h) + (kind === 'bunker' ? 160 : 0), cen ? ['main', 'street', 'dirt'] : ['main', 'dirt']) : null, p = rs ? rs[0] : cen ? nearPt(rnd, cen, r) : rndMap(rnd, m);
      if (inMap(p, m) && free(p, rs ? m * .6 : m, rs ? [rs[1], ...(K.yard || [K.w + 40, K.h + 40])] : null) && blds.every(b => BKIND[b.kind].church === undefined || dist(p, b.p) >= 250 + m) && (!rs || blds.every(b => dist(p, b.p) > (b.yard ? Math.hypot(...b.yard) / 2 : b.rad) * .72 + m * .62))) { building(kind, p, rs ? rs[1] : undefined); break; } } } }
  const B = BIOMES;
  building('market', [380, -330], 0); // рынок — на углу центрального перекрёстка, фасадом к трассе
  // церкви сект (ставим первыми, чтобы нашлось место)
  const CHP = [[-1420, 300], [-1560, 1520], [1620, -470], [1560, 1560]], churches = []; // бывшие церкви — на окраинах, не в кварталах
  CHP.forEach((c, i) => { const K = BKIND['ch' + i], m = Math.hypot(K.w, K.h) / 2 + 40; for (let k = 0; k < 140; k++) { const p = k ? nearPt(rnd, c, 40 + k * 4) : c; if (inMap(p, m) && free(p, m)) { const b = building('ch' + i, p); b.sect = i; churches.push(b.id); break; } } });
  for (const id of churches) { const d = blds[id].doors[0]; hqApproaches.push([d.o, add(d.o, norm(sub(d.o, d.i)), 260)]); }
  // кладбище вокруг обители Ордена: могилы рядами, мёртвые деревья, ограда с проходами
  { const ob = blds[churches[1]], R = 290;
    for (let gx = -R + 30; gx <= R - 30; gx += 34) for (let gy = -R + 30; gy <= R - 30; gy += 30) { const p = add(ob.p, [gx + (rnd() - .5) * 8, gy + (rnd() - .5) * 6]); if (rnd() < .78 && free(p, 12)) putA('grave', p, 14, 7, (rnd() - .5) * .25); }
    for (let i = 0; i < 9; i++) { const p = nearPt(rnd, ob.p, R); if (free(p, 26)) put('deadtree', p, 34, 34); }
    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let t = -R; t < R; t += 100) { if (Math.abs(t + 50) < 70) continue; const c = sx ? [ob.p[0] + sx * R, ob.p[1] + t + 50] : [ob.p[0] + t + 50, ob.p[1] + sy * R]; if (free(c, 47)) putA('ifence', c, 92, 4, sx ? 1.5708 : 0); } }
  // у бункера Заговора: сломанные антенны, тарелки, хлам
  { const zb = blds[churches[2]]; for (let i = 0; i < 7; i++) { const p = nearPt(rnd, zb.p, zb.rad + 70); if (dist(p, zb.p) > zb.rad + 15 && free(p, 16)) put(i % 3 === 2 ? 'junk' : i % 3 ? 'dish' : 'antenna', p, 24, 24); } }
  // у собора Плаката: билборды вокруг
  { const pb = blds[churches[3]]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .3, p = add(pb.p, [Math.cos(a) * (pb.rad + 55), Math.sin(a) * (pb.rad + 55)]); if (free(p, 36)) putA('billboard', p, 70, 8, a + 1.5708); } }
  // Два жилых участка размещаем до случайной плотной застройки: образцы не должны исчезать.
  for (const [p, a] of [[[1070, 590], Math.PI], [[-700, 730], Math.PI]]) { const Y = BKIND.house.yard;
    if (inMap(p, Y[0] / 2) && free(p, 220, [a, Y[0], Y[1]])) building('house', p, a); }
  // застройка вдоль улиц: идём по каждой дороге и ставим дома подряд с обеих сторон, фасадом к дороге, с просветами и пустыми участками
  // пересечение двух прямоугольников (SAT): [центр, ось u, полуразмеры]
  const obbHit = (p, u, hw, hh, q, u2, hw2, hh2, pad) => { const v = perp(u), v2 = perp(u2), r = sub(q, p);
    for (const ax of [u, v, u2, v2]) { const ra = hw * Math.abs(dot(u, ax)) + hh * Math.abs(dot(v, ax)), rb = hw2 * Math.abs(dot(u2, ax)) + hh2 * Math.abs(dot(v2, ax)); if (Math.abs(dot(r, ax)) > ra + rb + pad) return false; } return true; };
  const footHit = (p, ang, W, H, pad) => { const u = [Math.cos(ang), Math.sin(ang)]; return blds.some(b => { const bw = (b.yard ? b.yard[0] : b.w + 20) / 2, bh = (b.yard ? b.yard[1] : b.h + 20) / 2; return obbHit(p, u, W / 2, H / 2, b.p, b.u, bw, bh, pad); }); };
  function lineB(kinds, filt, opt = {}) { const gap = opt.gap ?? 30, skip = opt.skip ?? .18, setback = opt.setback ?? 40;
    for (const sg of rsegs) { if (!filt(sg)) continue; const [a0, a1, w] = sg, L = dist(a0, a1), d = norm(sub(a1, a0)), n = perp(d);
      for (const side of [-1, 1]) { let s = opt.start ?? 40; while (s < L - 60) { const k0 = Math.floor(rnd() * kinds.length);
        if (rnd() < skip) { s += 160; continue; }
        let placed = 0; // пробуем все типы по кругу, начиная со случайного: в узкий просвет встанет дом поменьше
        for (let j = 0; j < kinds.length && !placed; j++) { const kind = kinds[(k0 + j) % kinds.length], K = BKIND[kind], fw = K.yard ? K.yard[0] : K.w + 20, fd = K.yard ? K.yard[1] : K.h + 20;
          if (s + fw > L + 40) continue; const q = add(a0, d, s + fw / 2), p = add(q, n, side * (w / 2 + setback + fd / 2)), v = [-n[0] * side, -n[1] * side], ang = Math.atan2(-v[0], v[1]), m = Math.hypot(fw, fd) / 2;
          if (inMap(p, m * .8) && free(p, m * .45, [ang, fw, fd]) && !footHit(p, ang, fw, fd, 12)) { building(kind, p, ang); s += fw + gap; placed = 1; } }
        if (!placed) s += 30; } } } }
  const near = (c, R) => sg => segD(c, sg) < R, cen = [40, -20];
  lineB(['apart', 'office', 'apart', 'villa', 'apart'], sg => sg[3] === 'street' && segD(B[0].c, sg) < 900 && Math.max(sg[0][1], sg[1][1]) < -100, { setback: 34, skip: .08, gap: 24 }); // город
  lineB(['office', 'apart', 'villa', 'house'], sg => (sg[3] === 'street' && near(B[3].c, 700)(sg)) || (sg[3] === 'main' && near(cen, 900)(sg)), { skip: .25 }); // центр у перекрёстка
  lineB(['barracks', 'hangar', 'barracks'], sg => sg[3] === 'street' && near(B[1].c, 520)(sg), { gap: 70 }); manyB(['bunker'], B[1].c, 460, 4);
  lineB(['house', 'barn', 'villa', 'house'], sg => sg[3] === 'dirt' && near(B[2].c, 760)(sg), { skip: .3, gap: 90 }); // ферма
  lineB(['lodge', 'lodge', 'villa'], sg => sg[3] === 'dirt' && near(B[4].c, 900)(sg), { skip: .3, gap: 120 }); // лесные домики
  lineB(['adobe', 'adobe', 'house'], sg => sg[3] === 'main' && near(B[5].c, 520)(sg), { skip: .25 }); // юг
  lineB(['house', 'villa', 'lodge'], sg => sg[3] === 'main' && !near(cen, 900)(sg) && !near(B[5].c, 520)(sg), { skip: .55, gap: 160 }); // хутора вдоль трасс
  // ===== машины по смыслу: брошенная пробка на выездах, припаркованные у обочин, авария на перекрёстке, автобусы на остановках =====
  { const rv = mkRng(9090), clearOf = (p, m) => inMap(p, 80) && !blds.some(b => dist(b.p, p) < b.rad + m) && !objs.some(o => !o.gone && o.bid === undefined && (o.type === 'car' || o.type === 'truck' || o.type === 'bus') && dist(o.p, p) < m + o.rad * .8);
    const veh = (type, p, d, jit = .1) => { const W = type === 'bus' ? [300, 86] : type === 'truck' ? [220, 80] : [150, 60], a = Math.atan2(d[1], d[0]) + (rv() - .5) * jit * 2;
      if (!clearOf(p, W[0] * .45) || blocksApproach(p, W[0] * .45)) return null; return putA(type, p, W[0], W[1], a); };
    const pick = () => { const r = rv(); return r < .08 ? 'bus' : r < .16 ? 'truck' : 'car'; };
    // пробка: обе полосы, люди бежали — машины вкривь, двери нараспашку, просветы для прохода
    for (const [ri, s0, s1, dirSign] of [[0, 350, 1150, 1], [1, 2650, 3350, -1], [0, 3000, 3500, -1], [1, 400, 900, 1]]) { const r = roads[ri];
      for (const lane of [-1, 1]) { let s = s0 + rv() * 120; while (s < s1) { const [q, d] = alongR(r, s), n = perp(d), ty = pick();
        if (rv() > .22) veh(ty, add(q, n, lane * r.w / 4 + (rv() - .5) * 18), lane * dirSign > 0 ? d : [-d[0], -d[1]], rv() < .12 ? .7 : .12);
        s += (ty === 'bus' ? 340 : ty === 'truck' ? 260 : 185) + rv() * 90; } } }
    // припаркованные у обочин улиц
    for (const r of roads) { if (r.k === 'main') continue; const L = rLen(r); for (let s = 120; s < L - 120; s += 230 + rv() * 120) { if (rv() > .42) continue; const [q, d] = alongR(r, s), side = rv() < .5 ? 1 : -1;
      veh(r.k === 'dirt' && rv() < .5 ? 'truck' : 'car', add(q, perp(d), side * (r.w / 2 - 34)), rv() < .5 ? d : [-d[0], -d[1]], .05); } }
    // авария на центральном перекрёстке и у въезда в город
    for (const [c, k] of [[[40, -20], 3], [[-840, -40], 2]]) for (let i = 0; i < k; i++) { const a = rv() * 6.28; veh('car', add(c, [Math.cos(a) * (70 + rv() * 60), Math.sin(a) * (70 + rv() * 60)]), [Math.cos(a + 1.2), Math.sin(a + 1.2)], .3); }
    // автобусы на остановках трассы
    for (const [ri, s] of [[0, 1500], [0, 2500], [1, 1600], [1, 2300]]) { const r = roads[ri], [q, d] = alongR(r, s); veh('bus', add(q, perp(d), r.w / 2 - 46), d, .03); }
    // армейские грузовики на подъезде к базе
    { const r = roads.find(x => x.k === 'street' && Math.abs(x.pts[0][1] - B[1].c[1]) < 60 && x.pts[0][0] < 100); if (r) for (let s = 500; s < 1100; s += 240) { const [q, d] = alongR(r, s); veh('truck', add(q, perp(d), r.w / 2 - 44), d, .04); } }
  }

  // улица: машины, бочки, заборы, кусты
  many('barrel', B[1].c, 520, 18, 18, 24, 12, 3); many('barrel', B[3].c, 380, 18, 18, 10);
  many('wall', B[1].c, 480, 90, 18, 12); many('tent', B[1].c, 480, 60, 50, 8);
  many('hay', B[2].c, 500, 30, 30, 26); many('fence', B[2].c, 500, 90, 6, 18);
  many('pine', B[4].c, 520, 40, 40, 80); many('snowman', B[4].c, 500, 24, 24, 14);
  many('cactus', B[5].c, 420, 26, 26, 50); many('rock', B[5].c, 420, 40, 40, 26);
  many('crate', null, 0, 34, 34, 90, 40);
  many('tree', null, 0, 44, 44, 420, 30, 3); many('rock', null, 0, 36, 36, 110); many('bush', null, 0, 34, 34, 260, 10);
  // У каждого участка два выхода и свободные дорожки от дверей к калиткам.
  for (const b of housePlots) {
    const local = (x, y) => add(add(b.p, b.u, x), b.v, y), [w, h] = b.yard;
    const rail = (x0, y0, x1, y1) => { const length = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(length / 80);
      for (let i = 0; i < n; i++) { const f = (i + .5) / n; putA('fence', local(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f), length / n, 6, b.a + Math.atan2(y1 - y0, x1 - x0)); } };
    for (const side of [-1, 1]) {
      rail(side * w / 2, -h / 2, side * w / 2, h / 2);
      rail(-w / 2, side * h / 2, -50, side * h / 2); rail(50, side * h / 2, w / 2, side * h / 2);
    }
    putA('tree', local(240, 175), 64, 64, b.a);
    putA('shed', local(-240, -210), 100, 80, b.a);
  }
  // постапокалипсис: реквизит не россыпью, а сценами со смыслом (свой генератор — остальной мир не меняется).
  // Случайные ящики и бочки на улицах убираем; вместо них блокпосты, лагеря выживших, склады у ангаров, бочки у гаражей, баррикады у домов.
  { const r2 = mkRng(31337), r3 = mkRng(5150), rot = (a, x, y) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];
    for (const o of objs) if ((o.type === 'crate' || o.type === 'barrel') && o.bid === undefined) o.gone = 1;
    const at = (p, a, x, y) => add(p, rot(a, x, y)), J = (k = 1) => (r3() - .5) * k;
    const P = (ty, p, a, x, y, w, h, da = 0, ex) => { const o = putA(ty, at(p, a, x, y), w, h, a + da); if (ex) Object.assign(o, ex); return o; };
    const spot = (cen, R, m, tries = 400) => { for (let t = 0; t < tries; t++) { const p = cen ? nearPt(r3, cen, R) : rndMap(r3, 200); if (inMap(p, 120) && free(p, m)) return p; } return null; };
    const beside = (b, m) => { const dirs = [b.u, b.v, [-b.u[0], -b.u[1]], [-b.v[0], -b.v[1]]]; const s0 = Math.floor(r3() * 4); for (let i = 0; i < 4; i++) { const d = dirs[(s0 + i) % 4], p = add(b.p, d, b.rad + m + 8); if (inMap(p, 100) && free(p, m)) return [p, Math.atan2(d[1], d[0])]; } return null; };
    // 1) блокпосты на дорогах: бетонные блоки поперёк проезжей части (с проходом), мешки буквой П на обочине, армейские ящики, бочка-костёр
    for (const [ri, f] of [[0, .3], [0, .72], [1, .3], [1, .72], [4, .45], [2, .55], [6, .3], [8, .5]]) { const r = roads[ri]; if (!r) continue; const [q, d] = alongR(r, rLen(r) * f), n = perp(d), a = Math.atan2(n[1], n[0]), sd = r3() < .5 ? 1 : -1;
      const nb = Math.ceil(r.w / 64), gap = Math.floor(r3() * nb); for (let i = 0; i < nb; i++) if (i !== gap) { const o = putA('jersey', add(add(q, n, (i - (nb - 1) / 2) * 64 + J(6)), d, J(10)), 58, 16, a + J(.25)); }
      const c = add(q, n, sd * (r.w / 2 + 62)), A = Math.atan2(-n[1] * sd, -n[0] * sd) + Math.PI / 2;
      if (free(c, 50)) { P('sandbag', c, A, 0, 36, 84, 14); for (const e of [-1, 1]) P('sandbag', c, A, e * 48, 4, 56, 14, 1.5708);
        P('crate', c, A, -22, -14, 30, 18, J(.6), { vk: 1 }); if (r3() < .6) P('crate', c, A, 24, -18, 30, 18, J(.6), { vk: 1 }); P('barrel', c, A, 4, 14, 18, 18, 0, { fire: 1 }); } }
    // 2) лагеря выживших: палатка, бочка-костёр в центре, ящики, мешки, пара бочек
    for (let k = 0; k < 8; k++) { const p = spot(k < 4 ? [B[0].c, B[2].c, B[3].c, B[4].c][k] : null, 760, 92); if (!p) continue; const a = r3() * 6.2832;
      P('tent', p, a, 0, -52, 60, 50); if (r3() < .5) P('tent', p, a, -64, -10, 60, 50, 1.2 + J(.3));
      P('barrel', p, a, 6, 18, 18, 18, 0, { fire: 1 });
      P('crate', p, a, 46, -10, 26, 26, J(.8), { vk: 0, lv: r3() < .4 ? 2 : 1 }); P('crate', p, a, 52, 26, 34, 34, J(.5), { vk: 2 }); P('crate', p, a, -40, 40, 30, 18, J(.8), { vk: 1 });
      P('sandbag', p, a, 0, 74, 70, 14, J(.2)); P('barrel', p, a, -46, 62, 18, 18, 0, { vk: 0 }); if (r3() < .6) P('barrel', p, a, -24, 70, 18, 18, 0, { vk: 4, tip: 1 }); }
    // 3) склады у ангаров, рынка, казарм, офисов, амбаров: штабеля ящиков на поддонах
    for (const b of blds) { if (!/^(hangar|market|barracks|office|barn)$/.test(b.kind) || r3() > .75) continue; const q = beside(b, 58); if (!q) continue; const [p, d] = q, a = d + 1.5708;
      const nx = 2 + Math.floor(r3() * 2), ny = 2; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { if (r3() < .15) continue; P('crate', p, a, (i - (nx - 1) / 2) * 42, (j - .5) * 42, 36, 36, J(.08), { vk: r3() < .6 ? 0 : 2, lv: 1 + Math.floor(r3() * 3), pal: 1 }); }
      if (r3() < .6) { P('barrel', p, a, nx * 21 + 16, -10, 18, 18, 0, { vk: 4 }); P('barrel', p, a, nx * 21 + 16, 12, 18, 18, 0, { vk: 4 }); } }
    // 4) бочки у гаражей и сараев: ряды, одна опрокинута, рядом канистры-бочки другого цвета — взрываются цепочкой
    const sheds = objs.filter(o => o.type === 'shed' && !o.gone);
    for (let k = 0; k < 14; k++) { let p = null, a = r3() * 6.2832;
      if (k < 8 && sheds.length) { const s = sheds[Math.floor(r3() * sheds.length)]; for (let t = 0; t < 8 && !p; t++) { const q = add(s.p, rot(r3() * 6.2832, 85, 0)); if (inMap(q, 100) && free(q, 40)) { p = q; a = s.a; } } }
      else p = spot(k % 2 ? B[1].c : null, 560, 50); if (!p) continue; const vk = [0, 1, 2, 3, 4][Math.floor(r3() * 5)], cols = 2 + Math.floor(r3() * 2);
      for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) if (r3() < .9) P('barrel', p, a, (i - (cols - 1) / 2) * 20 + J(2), (j - .5) * 20 + J(2), 18, 18, 0, { vk: r3() < .8 ? vk : 0 });
      if (r3() < .7) P('barrel', p, a, cols * 10 + 18, 8, 18, 18, J(1), { vk, tip: 1 }); }
    // 5) баррикады у домов: мешки вдоль стены, ящики рядом — тут кто-то держал оборону
    for (const b of blds) { if (!/^(apart|office|villa|lodge)$/.test(b.kind) || r3() > .3) continue; const q = beside(b, 30); if (!q) continue; const [p, d] = q, a = d + 1.5708;
      P('sandbag', p, a, J(20), 0, 70, 14, J(.15)); P('crate', p, a, 48, 6, 26, 26, J(.5), { vk: 0 }); if (r3() < .5) P('crate', p, a, -46, 4, 30, 18, J(.5), { vk: 1 }); }
    // автобусы теперь ставятся вместе с остальным транспортом на дорогах
  }
  // Убираем бункер №17 (мешал улицам) после расстановки карты — остальные здания и объекты сохраняют координаты.
  // Его стены и мебель помечаем gone: ниже они удаляются при перенумерации, как лишняя мебель.
  const bunkerId = -1, removedBunker = blds[bunkerId]?.kind === 'bunker' ? blds[bunkerId] : null;
  if (removedBunker) {
    for (const id of [...removedBunker.walls, ...removedBunker.furn]) objs[id].gone = 1;
    blds.splice(bunkerId, 1);
    for (let id = bunkerId; id < blds.length; id++) blds[id].id = id;
    for (const o of objs) if (o.bid > bunkerId) o.bid--;
    for (let i = 0; i < churches.length; i++) if (churches[i] > bunkerId) churches[i]--;
  }
  // убираем «лишнюю» мебель и перенумеровываем
  const keep = objs.filter(o => !o.gone), idm = new Map(); objs.length = 0; keep.forEach((o, i) => { idm.set(o.id, i); o.id = i; objs.push(o); });
  for (const b of blds) { b.walls = b.walls.map(i => idm.get(i)); b.furn = b.furn.filter(i => idm.has(i)).map(i => idm.get(i)); if (b.altar !== undefined) b.altar = idm.get(b.altar); if (b.box !== undefined) b.box = idm.get(b.box); }
  // дома заколочены (с 02.12): в двери — доски (`shut`), внутрь не зайти; интерьер остаётся для столкновений, но не рисуется (`ins`). Штабы-церкви открыты.
  for (const b of blds) { if (BKIND[b.kind].church !== undefined) continue; b.shut = 1; const ED = BKIND[b.kind].door || DOOR;
    for (const d of b.doors) { const n = norm(sub(d.o, d.i)), c = add(d.i, n, 28), w = perp(n); const o = putA('shut', c, ED + 8, WALLT + 6, Math.atan2(w[1], w[0])); o.bid = b.id; }
    for (const id of b.furn) objs[id].ins = 1; }
  objs.blds = blds; objs.churches = churches; objs.roads = roads.map(r => ({ k: r.k, w: r.w, pts: r.pts })); gridBuild(objs);
  return objs;
}
// сетка для быстрых проверок (какие объекты рядом)
const GC = 100;
function gridBuild(objs) {
  const g = new Map();
  for (const o of objs) { const r = o.rad; for (let cx = Math.floor((o.p[0] - r) / GC); cx <= Math.floor((o.p[0] + r) / GC); cx++) for (let cy = Math.floor((o.p[1] - r) / GC); cy <= Math.floor((o.p[1] + r) / GC); cy++) { const k = cx * 1000 + cy; let a = g.get(k); if (!a) g.set(k, a = []); a.push(o); } }
  objs.grid = g; objs.stamp = 0;
}
function nearObjs(objs, p, r) {
  const out = [], st = ++objs.stamp;
  for (let cx = Math.floor((p[0] - r) / GC); cx <= Math.floor((p[0] + r) / GC); cx++) for (let cy = Math.floor((p[1] - r) / GC); cy <= Math.floor((p[1] + r) / GC); cy++) { const a = objs.grid.get(cx * 1000 + cy); if (a) for (const o of a) if (o._s !== st) { o._s = st; out.push(o); } }
  return out;
}
// объекты вдоль луча (клетки сетки, через которые он проходит)
function rayObjs(objs, a, d, len) {
  const out = [], st = ++objs.stamp; let x = Math.floor(a[0] / GC), y = Math.floor(a[1] / GC);
  const sx = d[0] > 0 ? 1 : -1, sy = d[1] > 0 ? 1 : -1, tdx = Math.abs(GC / (d[0] || 1e-9)), tdy = Math.abs(GC / (d[1] || 1e-9));
  let tx = ((sx > 0 ? (x + 1) * GC : x * GC) - a[0]) / (d[0] || 1e-9), ty = ((sy > 0 ? (y + 1) * GC : y * GC) - a[1]) / (d[1] || 1e-9);
  for (let i = 0; i < 80; i++) { const c = objs.grid.get(x * 1000 + y); if (c) for (const o of c) if (o._s !== st) { o._s = st; out.push(o); }
    if (Math.min(tx, ty) > len) break; if (tx < ty) { tx += tdx; x += sx; } else { ty += tdy; y += sy; } }
  return out;
}
// в каком здании точка (индекс или -1)
function bldAt(blds, p) {
  if (!blds) return -1;
  for (const b of blds) { if (Math.abs(p[0] - b.p[0]) > b.rad || Math.abs(p[1] - b.p[1]) > b.rad) continue; const r = sub(p, b.p); if (Math.abs(dot(r, b.u)) < b.w / 2 && Math.abs(dot(r, b.v)) < b.h / 2) return b.id; }
  return -1;
}
// видно ли точку b из точки a: стены загораживают, окна — нет; внутрь чужого здания не видно (крыша)
function canSee(objs, a, b, ba, bb) {
  if (bb >= 0 && bb !== ba) return false;
  const d = dist(a, b); if (d < 1) return true; const dir = norm(sub(b, a));
  for (const o of rayObjs(objs, a, dir, d)) { if (o.type !== 'bw' || o.win || o.dead) continue; if (rayObj(a, dir, o) < d - 2) return false; }
  return true;
}
// столкновение точки p (радиус rr) с объектом; вектор выталкивания или null
function objPush(o, p, rr) {
  const rel = sub(p, o.p), lx = dot(rel, o.u), ly = dot(rel, o.v);
  if (o.sh === 0) { const d = Math.hypot(lx, ly), m = o.w / 2 + rr; if (d < m) { if (d < 1e-6) return mul(o.u, m); return mul(rel, (m - d) / d); } return null; }
  const hx = o.w / 2 + rr, hy = o.h / 2 + rr;
  if (Math.abs(lx) < hx && Math.abs(ly) < hy) { const px = hx - Math.abs(lx), py = hy - Math.abs(ly); return px < py ? mul(o.u, (Math.sign(lx) || 1) * px) : mul(o.v, (Math.sign(ly) || 1) * py); }
  return null;
}
function collide(objs, p) {
  for (const o of nearObjs(objs, p, PR + 4)) {
    if (o.dead || o.nc) continue; const lim = o.rad + PR + 2;
    if (Math.abs(o.p[0] - p[0]) > lim || Math.abs(o.p[1] - p[1]) > lim) continue;
    const pu = objPush(o, p, PR); if (pu) p = add(p, pu);
  }
  return clampMap(p);
}
// шаг движения (одинаковый на сервере и в предсказании клиента)
function stepMove(objs, p, mv, m = 1) {
  const k = Math.min(1, len(mv));
  if (k < .05) return p;
  return collide(objs, add(p, norm(mv), SPEED * m * k * DT));
}
// луч из o (единичное направление d): расстояние до круга / прямоугольника или Infinity
function rayCircle(o, d, c, r) { const f = sub(o, c), b = dot(f, d), cc = dot(f, f) - r * r; if (cc <= 0) return 0; const disc = b * b - cc; if (disc < 0 || b > 0) return Infinity; return -b - Math.sqrt(disc); }
function rayObj(o, d, ob) {
  if (ob.sh === 0) return rayCircle(o, d, ob.p, ob.w / 2 * .85);
  const rel = sub(o, ob.p); let t0 = -Infinity, t1 = Infinity;
  for (const [oo, dd, h] of [[dot(rel, ob.u), dot(d, ob.u), ob.w / 2], [dot(rel, ob.v), dot(d, ob.v), ob.h / 2]]) {
    if (Math.abs(dd) < 1e-9) { if (Math.abs(oo) > h) return Infinity; continue; }
    let a = (-h - oo) / dd, b = (h - oo) / dd; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b);
  }
  if (t0 > t1 || t1 < 0) return Infinity; return Math.max(0, t0);
}
const q16 = v => Math.max(-32767, Math.min(32767, Math.round(v * 10))); // координата → int16 (точность 0.1)
const i8 = v => Math.max(-127, Math.min(127, Math.round(v * 127)));

// ===== СЕКТЫ =====
// hi — приветствия своих
const SECTS = [
  { n: 'Свидетели Вечного Тапка', s: 'Тапок', col: '#ff7eb0', res: 'листовки', ri: '📄', rec: 1.4, hi: ['Мир твоим тапкам!', 'Тапок с тобой!', 'Брат, носи тапки!'] },
  { n: 'Тёмный Орден', s: 'Орден', col: '#a259ff', res: 'голуби', ri: '🕊', rec: 2.6, hi: ['Тьма с тобой…', 'Голубь сыт?', 'Во мраке встретимся'] },
  { n: 'Общество Великого Заговора', s: 'Заговор', col: '#3ccf5a', res: 'улики', ri: '🗂', rec: 2.0, hi: ['Они следят…', 'Шапку не снимай!', 'Земля плоская, брат'] },
  { n: 'Церковь Святого Плаката', s: 'Плакат', col: '#3d8bff', res: 'плакаты', ri: '🪧', rec: 1.8, hi: ['Слава Плакату!', 'Клей с тобой!', 'Читай вывески!'] },
];
// жители: вид (ch = 100 + kind) и склонность к сектам [Тапок, Орден, Заговор, Плакат]
const CIVK = [
  { n: 'бабушка', aff: [.85, .2, .45, .5], names: ['Нина', 'Валя', 'Зина', 'Галя', 'Люба', 'Тома', 'Клава', 'Рая'] },
  { n: 'студент', aff: [.3, .65, .5, .6], names: ['Вася', 'Дима', 'Саша', 'Костя', 'Лёша', 'Миша', 'Тёма', 'Влад'] },
  { n: 'параноик', aff: [.2, .45, .9, .25], names: ['Гена', 'Эдик', 'Жора', 'Стас', 'Боря', 'Феликс', 'Лёва', 'Аркадий'] },
  { n: 'бизнесмен', aff: [.3, .3, .2, .85], names: ['Олег', 'Игорь', 'Виктор', 'Артур', 'Роман', 'Эрик', 'Марк', 'Глеб'] },
  { n: 'дед', aff: [.6, .3, .6, .3], names: ['Пётр', 'Семён', 'Иваныч', 'Митрич', 'Захар', 'Кузьма', 'Фёдор', 'Степан'] },
  { n: 'девушка', aff: [.5, .6, .3, .6], names: ['Аня', 'Катя', 'Лиза', 'Даша', 'Оля', 'Маша', 'Вика', 'Света'] },
  { n: 'рабочий', aff: [.4, .3, .6, .5], names: ['Толик', 'Серёга', 'Колян', 'Вован', 'Юра', 'Паша', 'Гриша', 'Женя'] },
  { n: 'качок', aff: [.3, .55, .4, .6], names: ['Макс', 'Денис', 'Рустам', 'Артём', 'Тимур', 'Кирилл', 'Егор', 'Стас'] },
];
const NRES = 150;   // жителей в городе
const ID_H = 0, ID_A = 16, ID_R = 32; // номера: люди 0–15, агенты сект 16–31, жители 32+
// характеры жителей: как реагируют, если свой игрок стреляет по ним
const CHARS = [
  { n: 'обычный', i: '', w: 22 },
  { n: 'болтун', i: '🗣', w: 9 },     // бежит рассказать соседям — те уходят из веры (можно догнать)
  { n: 'мститель', i: '😠', w: 14 },  // переходит к врагу и нападает
  { n: 'равнодушный', i: '😐', w: 22 }, // просто уходит из секты
  { n: 'трус', i: '😰', w: 21 },      // убегает и прячется, от выстрелов паникует
  { n: 'фанатик', i: '🔥', w: 12 },   // не уходит из веры, защищает секту, переманить трудно
];
const pickW = (rnd, a) => { let x = rnd() * a.reduce((m, o) => m + o.w, 0); for (let i = 0; i < a.length; i++) { x -= a[i].w; if (x < 0) return i; } return 0; };
const PLAYABLE_HEROES = [
  { id: 0, name: 'Военный' },
  { id: 10, name: 'Женщина' },
  { id: 11, name: 'Батюшка' },
  { id: 12, name: 'Монахиня' },
  { id: 13, name: 'Бабушка' },
  { id: 14, name: 'Горожанин' },
  { id: 15, name: 'Фельдшер' },
  { id: 16, name: 'Механик' }
];
function playableSkin(id) {
  return (Number.isInteger(id) && id >= 0 && id <= 9) || PLAYABLE_HEROES.some(hero => hero.id === id) ? id : 0;
}
const CH_SECT = 120; // вид членов сект-агентов и игроков: 120 + секта
// штабы сект — конкретные здания (одинаково у сервера и клиента)
function sectHQ(objs) {
  if (objs.churches && objs.churches.length === 4) return objs.churches;
  const B = objs.blds, near = (kinds, c) => { let best = null, bd = 1e9; for (const b of B) if (kinds.includes(b.kind)) { const d = dist(b.p, c); if (d < bd) { bd = d; best = b; } } return best; };
  const hq = [near(['villa', 'house'], BIOMES[0].c), near(['barn', 'lodge'], BIOMES[2].c), near(['bunker', 'barracks'], BIOMES[1].c), near(['office', 'apart'], BIOMES[3].c)];
  return hq.map((b, i) => (b || B[i]).id);
}
// магазин в штабе
const SHOP = [
  { n: 'res', p: 10, i: '📄', noOrden: 1 }, { n: 'Аптечка', p: 25, i: '✚' }, { n: 'Патроны', p: 20, i: '🔸' }, { n: 'Бронежилет', p: 80, i: '🦺' },
  { n: 'Карабин', w: 9, p: 90, i: '🔫' }, { n: 'Дробовик', w: 3, p: 100, i: '💥' }, { n: 'Автомат', w: 2, p: 130, i: '🔫' }, { n: 'Винтовка', w: 6, p: 180, i: '🎯' }, { n: 'Пулемёт', w: 7, p: 240, i: '🔫' }, { n: 'Снайперка', w: 4, p: 300, i: '🎯' },
];
const lvlOf = xp => Math.floor(Math.sqrt(xp / 40));

// ===================== LAST EXIT: зомби-кооп (до 4 игроков в комнате) =====================
const ZMAXP = 4, ZWAVES = 30, ZBREAK = 12, ZDOWN = 15, ZREV = 1.6, ZPR = PR;
const ZSPAWN = [40, -20]; // старт команды — площадь рынка в центре карты
// оружие команды: открывается по волнам. m — модель в руках (render3d gunMesh)
const ZW = [ // bv/bl/bw/bc — вид пули: скорость, длина, толщина, цвет (как в Crimsonland: пули видно в полёте); kick — тряска камеры
  { n: 'Пистолет', dmg: 26, rate: 4, mag: 12, rel: 1.0, spread: .035, pel: 1, range: 520, wave: 1, m: 1, gore: 1, oneh: 1, bv: 2600, bl: 34, bw: 2.4, bc: 0xffe27a, kick: .8, kb: 9 },
  { n: 'Узи', dmg: 13, rate: 12, mag: 32, rel: 1.2, spread: .11, pel: 1, range: 420, wave: 2, m: 5, gore: 1, bv: 2400, bl: 26, bw: 2, bc: 0xffd45a, kick: .5, kb: 5 },
  { n: 'Дробовик', dmg: 15, rate: 1.4, mag: 8, rel: 2.0, spread: .3, pel: 9, range: 300, wave: 3, m: 3, gore: 3, bv: 2000, bl: 18, bw: 2.2, bc: 0xffb84a, kick: 3.2, kb: 6 },
  { n: 'Автомат', dmg: 22, rate: 9, mag: 30, rel: 1.8, spread: .05, pel: 1, range: 620, wave: 5, m: 2, gore: 2, bv: 2900, bl: 44, bw: 2.4, bc: 0xffe066, kick: .9, kb: 8 },
  { n: 'Револьвер', dmg: 70, rate: 2, mag: 6, rel: 1.6, spread: .02, pel: 1, range: 560, wave: 6, m: 8, gore: 3, oneh: 1, pierce: 2, bv: 3000, bl: 52, bw: 3.4, bc: 0xfff0a0, kick: 2.4, kb: 20 },
  { n: 'Обрез', dmg: 19, rate: 2.6, mag: 2, rel: 1.1, spread: .45, pel: 12, range: 220, wave: 7, m: 15, gore: 4, bv: 1800, bl: 16, bw: 2.4, bc: 0xffa040, kick: 4, kb: 7 },
  { n: 'Арбалет', dmg: 120, rate: 1.5, mag: 5, rel: 1.6, spread: .006, pel: 1, range: 760, wave: 8, m: 14, gore: 3, pierce: 4, bv: 1700, bl: 26, bw: 1.8, bc: 0xe8dcc0, kick: 1, kb: 16, proj: 2 },
  { n: 'Пулемёт', dmg: 20, rate: 13, mag: 100, rel: 3.2, spread: .09, pel: 1, range: 640, wave: 9, m: 7, gore: 2, bv: 2900, bl: 46, bw: 2.6, bc: 0xffcf50, kick: 1, kb: 7 },
  { n: 'Снайперка', dmg: 170, rate: 1.3, mag: 6, rel: 2.0, spread: .004, pel: 1, range: 1300, wave: 11, m: 4, gore: 4, pierce: 6, bv: 5200, bl: 150, bw: 2.8, bc: 0xffffff, kick: 3.5, kb: 30, trail: 1 },
  { n: 'Гранатомёт', dmg: 150, rate: 1.2, mag: 6, rel: 2.4, spread: .02, pel: 1, range: 700, wave: 13, m: 10, gore: 5, boom: 95, bv: 1100, bl: 14, bw: 5, bc: 0xffa040, kick: 2.5, kb: 0, trail: 2 },
  { n: 'Огнемёт', dmg: 7, rate: 20, mag: 150, rel: 2.4, spread: .22, pel: 1, range: 210, wave: 15, m: 11, gore: 1, fire: 1, pierce: 3, kick: .3, kb: 1 },
  { n: 'Базука', dmg: 280, rate: .7, mag: 1, rel: 2.0, spread: .01, pel: 1, range: 820, wave: 16, m: 12, gore: 6, boom: 150, bv: 950, bl: 18, bw: 5, bc: 0xffb050, kick: 5, kb: 0, trail: 4, proj: 1 },
  { n: 'Миниган', dmg: 19, rate: 26, mag: 300, rel: 4.5, spread: .12, pel: 1, range: 620, wave: 18, m: 13, gore: 3, bv: 3000, bl: 40, bw: 2.4, bc: 0xffd860, kick: .7, kb: 6 },
  { n: 'Авто-дробовик', dmg: 14, rate: 5, mag: 20, rel: 2.6, spread: .32, pel: 8, range: 300, wave: 21, m: 16, gore: 4, bv: 2000, bl: 18, bw: 2.2, bc: 0xffa040, kick: 2.2, kb: 6 },
  { n: 'Плазмаган', dmg: 55, rate: 6, mag: 40, rel: 2.0, spread: .03, pel: 1, range: 720, wave: 24, m: 17, gore: 4, pierce: 4, bv: 1900, bl: 30, bw: 6, bc: 0x5ff0ff, kick: 1.2, kb: 14, plasma: 1 },
  { n: 'Рельсотрон', dmg: 420, rate: .8, mag: 4, rel: 2.6, spread: 0, pel: 1, range: 1600, wave: 27, m: 18, gore: 6, pierce: 99, bv: 9000, bl: 400, bw: 4, bc: 0x8fd0ff, kick: 5, kb: 40, trail: 3 },
  { n: 'Ракетница', dmg: 90, rate: 3.5, mag: 12, rel: 2.6, spread: .07, pel: 1, range: 760, wave: 29, m: 19, gore: 5, boom: 75, bv: 1250, bl: 14, bw: 3.6, bc: 0xffb050, kick: 1.8, kb: 0, trail: 4, proj: 3 },
];
// зомби. ab — умения: 1 перепрыгивает заборы, 2 лезет в окна, 4 ломает стены/окна/заборы/машины
const ZT = [
  { n: 'налётчик', hp: 42, sp: 44, r: 13, dmg: 10, sc: 1, wave: 1, xp: 1, ab: 0 },
  { n: 'бегун', hp: 30, sp: 98, r: 12, dmg: 8, sc: 1.02, wave: 1, xp: 1, ab: 1 },
  { n: 'знаменосица', hp: 200, sp: 30, r: 16, dmg: 22, sc: 1.45, wave: 1, xp: 4, ab: 0 },
  { n: 'знаменосец поддержки', hp: 52, sp: 50, r: 13, dmg: 0, sc: 1.2, wave: 1, xp: 2, ab: 0 },
  { n: 'громила', hp: 650, sp: 50, r: 20, dmg: 30, sc: 1.9, wave: 1, xp: 12, ab: 4 },
  { n: 'босс', hp: 3500, sp: 42, r: 30, dmg: 40, sc: 2.8, wave: 99, xp: 60, ab: 5, boss: 1 },
  { n: 'ползун', hp: 36, sp: 36, r: 12, dmg: 9, sc: 1, wave: 3, xp: 2, ab: 0, low: 1 }, // без ног, пролезает под машинами
  { n: 'крикун', hp: 75, sp: 54, r: 13, dmg: 6, sc: 1.05, wave: 4, xp: 5, ab: 0, scream: 1 }, // визгом будит и подгоняет всех вокруг
];
const zAbil = (ty, w) => ZT[ty].ab & (w >= 5 ? 7 : 4) | (w >= 12 && ty === 0 ? 1 : 0); // бегуны прыгают через заборы с 5-й волны; ходоки — с 12-й
const ZPERK = [
  { n: 'Урон +15%', d: 'всё оружие бьёт сильнее', k: 'dmg' },
  { n: 'Скорострельность +12%', d: 'стреляешь чаще', k: 'rate' },
  { n: 'Быстрая перезарядка', d: 'перезарядка на 25% быстрее', k: 'rel' },
  { n: 'Здоровье +25', d: 'и сразу лечит', k: 'hp' },
  { n: 'Быстрые ноги', d: 'скорость бега +8%', k: 'spd' },
  { n: 'Прокачать оружие', d: 'текущее: урон +25%, ★', k: 'wlvl' },
  { n: 'Регенерация', d: '+1 здоровья в секунду', k: 'regen' },
  { n: 'Пробивание', d: 'пули прошивают ещё одного', k: 'pierce' },
  { n: 'Вампир', d: 'убийство лечит на 1', k: 'vamp' },
  { n: 'Большой магазин', d: 'патронов в магазине +30%', k: 'mag' },
];
const zXpNeed = lv => Math.round(12 * Math.pow(lv, 1.45));
const zWaveCount = (w, n, cyc = 0) => Math.round((6 + w * 4 + w * w * .22) * (1 + .6 * (n - 1)) * (1 + cyc * .5));
const zHpMul = (w, n, cyc = 0) => (1 + (w - 1) * .06 + .15 * (n - 1)) * (1 + cyc * .8);
const raiderBackKick = id => id % 2 === 0;
const RAIDER_SUPPORT = 3, SUPPORT_RADIUS = 145, SUPPORT_HEALTH = 1.35;
const streetWalksBackward = id => id % 3 === 1;
const FIRST_WAVE_TYPES = [0, 1, RAIDER_SUPPORT, 2, 0, 4, 0];
function zPickType(w, rnd, index) {
  const r = rnd();
  if (w === 1 && index < FIRST_WAVE_TYPES.length) return FIRST_WAVE_TYPES[index];
  if (w >= 4 && r > .96) return 7;
  if (w >= 3 && r > .88) return 6;
  if (r < (w < 5 ? .045 : .08)) return 4;
  if (r < .115) return RAIDER_SUPPORT;
  if (r < .22) return 2;
  if (r < .43) return 1;
  return 0;
}
function raiderHealth(type, wave) {
  const hp = ZT[type].hp;
  if (type === 2) return Math.min(hp, 65 + (wave - 1) * 34);
  if (type === 4) return Math.min(hp, 105 + (wave - 1) * 61);
  return hp;
}
const zUnlocked = w => ZW.map((x, i) => x.wave <= w ? i : -1).filter(i => i >= 0);
const ZSN_P = 12, ZSN_Z = 9;
// бонусы с зомби (как в Crimsonland): k — вид, T — сколько секунд действует
const ZB = [
  { n: 'Аптечка', i: '✚', c: '#ff6b6b', w: 34 },
  { n: 'Ярость', i: '🔥', c: '#ff922b', d: 'стрельба ×2', T: 10, w: 16 },
  { n: 'Скорость', i: '⚡', c: '#ffd43b', d: 'бег быстрее', T: 10, w: 13 },
  { n: 'Ядерка', i: '☢', c: '#94d82d', d: 'взрыв вокруг', w: 7 },
  { n: 'Заморозка', i: '❄', c: '#74c0fc', d: 'все зомби замерли', T: 6, w: 10 },
  { n: 'Щит', i: '🛡', c: '#b197fc', d: 'неуязвимость', T: 8, w: 12 },
  { n: 'Патроны', i: '∞', c: '#e9ecef', d: 'без перезарядки', T: 10, w: 8 },
  { n: 'Гранаты', i: '💣', c: '#ffa94d', d: '+2 броска', w: 14 },
];
// ===== гранаты (с 04.12): бросок по дуге, сервер считает всё сам =====
// граната — взрыв через fuse после падения; молотов — огонь T с, урон dmg каждые .4 с; пищалка — пищит T с, враги в lure идут к ней, потом взрыв; мина — взводится и ждёт врага
const ZG = [
  { n: 'Граната', i: '💣', r: 150, dmg: 170, fuse: 1.2 },
  { n: 'Молотов', i: '🔥', r: 95, dmg: 24, T: 6 },
  { n: 'Пищалка', i: '📢', r: 190, dmg: 220, T: 4.5, lure: 950 },
  { n: 'Мина', i: '⚙', r: 140, dmg: 260, arm: .8, T: 120 },
];
const ZG_START = [2, 1, 1, 1], ZG_MAX = 6, ZG_RANGE = 460;
function zPickBonus(rnd) { let s = 0; for (const b of ZB) s += b.w; let r = rnd() * s; for (let i = 0; i < ZB.length; i++) { r -= ZB[i].w; if (r < 0) return i; } return 0; }
// прочность препятствий для громил
const zObjHp = o => o.type === 'bw' ? (o.win ? 140 : 520) : o.type === 'fence' ? 90 : o.type === 'ifence' ? 150 : o.type === 'furn' ? 60 : o.type === 'shed' ? 300 : o.type === 'sandbag' ? 160 : o.type === 'jersey' ? 600 : 0;

// ===== характер оружия у клиента (с 03.12, только звук и эффекты): по модели ZW.m =====
// snd — звук; fl — вспышка (0 — нет), fc — её цвет; sh — гильза (0 нет, 1 латунь, 2 красный патрон, 3 крупная); rk — отдача рук; smk — дымок из ствола; ec — эхо
const GUNFX = {
  1: { snd: 'pistol', fl: 1, fc: 0xffd890, sh: 1, rk: .7, smk: 0, ec: .25 }, 5: { snd: 'smg', fl: .8, fc: 0xffd080, sh: 1, rk: .45, smk: 0, ec: .15 },
  3: { snd: 'shotgun', fl: 1.7, fc: 0xffc070, sh: 2, rk: 1.7, smk: 2, ec: .45, pump: .32 }, 2: { snd: 'rifle', fl: 1.2, fc: 0xffd080, sh: 1, rk: .8, smk: 0, ec: .35 },
  8: { las: 1, snd: 'magnum', fl: 1.5, fc: 0xffc870, sh: 0, rk: 1.6, smk: 1, ec: .5 }, 15: { snd: 'sawn', fl: 2.3, fc: 0xffb060, sh: 0, rk: 2.2, smk: 3, ec: .5 },
  14: { las: 1, snd: 'xbow', fl: 0, fc: 0, sh: 0, rk: .9, smk: 0, ec: 0 }, 7: { snd: 'mg', fl: 1.3, fc: 0xffd080, sh: 1, rk: .7, smk: 0, ec: .35 },
  4: { las: 1, snd: 'sniper', fl: 1.9, fc: 0xffe0a0, sh: 3, rk: 2, smk: 2, ec: .8, bolt: .55 }, 10: { snd: 'gl', fl: 1.2, fc: 0xffb060, sh: 3, rk: 1.4, smk: 2, ec: .3 },
  11: { snd: 'flame', fl: 0, fc: 0, sh: 0, rk: .2, smk: 0, ec: 0 }, 12: { snd: 'rocket', fl: 2.4, fc: 0xffa040, sh: 0, rk: 1.8, smk: 4, ec: .6 },
  13: { snd: 'minigun', fl: 1.1, fc: 0xffd080, sh: 1, rk: .35, smk: 0, ec: .2 }, 16: { snd: 'ashotgun', fl: 1.6, fc: 0xffc070, sh: 2, rk: 1.3, smk: 1, ec: .4 },
  17: { snd: 'plasma', fl: 1.3, fc: 0x60b8ff, sh: 0, rk: .6, smk: 0, ec: .2 }, 18: { las: 1, snd: 'rail', fl: 2.2, fc: 0xa0f4ff, sh: 0, rk: 2.2, smk: 0, ec: .7 },
  19: { snd: 'rocket2', fl: 1.6, fc: 0xffa040, sh: 0, rk: 1, smk: 2, ec: .4 },
};
const gunFx = w => GUNFX[(ZW[w] || ZW[0]).m] || GUNFX[1];

