// ===== LAST EXIT — враги на реалистичном теле (Claude, 02.12) =====
// Та же анатомия MakeHuman (CC0), что у громилы (src/brute.js): тело перестраивается под вид, кожа и одежда — шейдером
// по координатам исходной модели, скелет считается в коде, вся толпа одного вида — один InstancedMesh (GPU-скининг).
// Виды: walker — налётчик (зомби в рваной одежде), fat — толстая баба со знаменем, drag — знаменосец поддержки
// (мужик в платье, парик, яркий макияж, боа), crawler — ползун без ног, screamer — крикун (худой, больничная рубаха).
const GhoulRig = (() => {
  const KINDS = { walker: 0, fat: 1, drag: 2, crawler: 3, screamer: 4 };
  function create(T, data, capacity, kindName) {
    const GK = KINDS[kindName], NB = data.bones.length;
    const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
    const bind = data.bones.map(([a, b]) => [V(...a), V(...b)]);
    // ---------- 1) форма тела ----------
    const thick = (b, t, oy, oz) => {
      const k = b >= 10 ? b - 6 : b;
      if (GK === 1) { // толстая: живот, бока, бёдра, пухлые руки
        if (k === 0) return [1.75, 1, 1.55]; if (k === 1) return [1.85, 1, 1.95]; if (k === 2) return [1.5, 1, 1.45];
        if (k === 3) return oy < 18.6 ? [1.55, 1, 1.4] : [1.14, 1, 1.08];
        if (k === 4) return 1.65; if (k === 5) return t < .5 ? 1.5 : 1.3; if (k === 6) return 1.12;
        if (k === 7) return t < .6 ? 1.85 : 1.55; if (k === 8) return t < .4 ? 1.5 : 1.3; return 1.12; }
      if (GK === 4) { // крикун: кожа да кости
        if (k <= 2) return [.86, 1, .82]; if (k === 3) return oy < 18.6 ? [.8, 1, .85] : [.94, 1, .97];
        if (k === 9) return 1; return k === 6 ? .9 : .76; }
      if (GK === 2) { if (k <= 2) return [1.04, 1, 1]; if (k === 3) return 1; if (k === 7 || k === 8) return .93; return 1; }
      if (k <= 2) return [.95, 1, .93]; if (k === 3) return 1; return k === 9 || k === 6 ? 1 : .92; // налётчик/ползун: исхудал
    };
    const P0 = data.positions, n0 = P0.length / 3, J0 = data.joints, W0 = data.weights;
    const P = new Float32Array(P0.length), O = Float32Array.from(P0);
    const a_ = V(), b_ = V(), p_ = V(), c_ = V(), o_ = V(), acc = V();
    for (let v = 0; v < n0; v++) {
      const ox = P0[v * 3], oy = P0[v * 3 + 1], oz = P0[v * 3 + 2]; acc.set(0, 0, 0); let ws = 0;
      for (let k = 0; k < 4; k++) { const w = W0[v * 4 + k]; if (w <= 0) continue; const b = J0[v * 4 + k];
        p_.set(ox, oy, oz); a_.copy(bind[b][0]); b_.copy(bind[b][1]);
        const ab = b_.clone().sub(a_), t = Math.max(0, Math.min(1, p_.clone().sub(a_).dot(ab) / ab.lengthSq()));
        c_.copy(a_).addScaledVector(ab, t); o_.subVectors(p_, c_); const f = thick(b, t, oy, oz);
        if (Array.isArray(f)) o_.set(o_.x * f[0], o_.y * f[1], o_.z * f[2]); else o_.multiplyScalar(f);
        acc.addScaledVector(c_.add(o_), w); ws += w; }
      acc.multiplyScalar(1 / Math.max(ws, 1e-4));
      const ax = Math.abs(ox), bump = (x, c, w) => Math.max(0, 1 - ((x - c) / w) ** 2);
      if (GK === 1) { // живот вперёд и вниз, грудь, зад, широкие бёдра, второй подбородок
        if (oz > .2) acc.z += 3.4 * bump(oy, 6.2, 4.6) * bump(ax, 0, 5.5) + 2.6 * bump(oy, 12, 2.6) * bump(ax, 2.7, 2.4);
        if (oz < .4) acc.z -= 2.2 * bump(oy, 1.2, 3.4) * bump(ax, 2.6, 3.2);
        if (oy > -4 && oy < 5) acc.x *= 1 + .14 * bump(oy, .5, 4.5);
        if (oz > 1.5) acc.z += .8 * bump(oy, 18.4, .9) * bump(ax, 0, 2.2); }
      if (GK === 2 && oz > .6) acc.z += 1.2 * bump(oy, 12.3, 1.9) * bump(ax, 2.6, 1.8); // накладная грудь
      if (GK === 4) { if (oy > 17.8 && oy < 19.7 && oz > 1.4 && ax < 2.4) acc.y -= 1.1 * (19.7 - oy) / 1.9; // челюсть отвисла — рот раскрыт
        if (oy > 19.8 && oy < 21.2 && ax > 1.2 && ax < 2.6 && oz > 1.5) acc.z -= .45; } // впалые щёки
      if (GK === 0 || GK === 3) { if (oz < .3) acc.z -= .6 * bump(oy, 15, 3) * bump(ax, 1.5, 4); } // сутулая спина
      P[v * 3] = acc.x; P[v * 3 + 1] = acc.y; P[v * 3 + 2] = acc.z;
    }
    // ---------- 2) сглаживание Loop: только у редких видов (у толпы налётчиков — без, ради телефона) ----------
    let NP = Array.from(P), NO = Array.from(O), I = Array.from(data.indices), Jn = Array.from(J0), Wn = Array.from(W0);
    if (GK === 1 || GK === 2 || GK === 4) {
      const n = NP.length / 3, E = new Map(), nb = Array.from({ length: n }, () => new Set()), key = (a, b) => a < b ? a * n + b : b * n + a;
      for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], c = I[t + (e + 2) % 3], k = key(a, b);
        nb[a].add(b); nb[b].add(a); const r = E.get(k); if (r) r.o.push(c); else E.set(k, { a, b, o: [c], i: -1 }); }
      const XP = [], XO = [], XJ = [], XW = [];
      for (let v = 0; v < n; v++) { const k = nb[v].size, be = k > 3 ? 3 / (8 * k) : 3 / 16;
        for (const [src, dst] of [[NP, XP], [NO, XO]]) { let x = src[v * 3] * (1 - k * be), y = src[v * 3 + 1] * (1 - k * be), z = src[v * 3 + 2] * (1 - k * be);
          for (const u of nb[v]) { x += src[u * 3] * be; y += src[u * 3 + 1] * be; z += src[u * 3 + 2] * be; } dst.push(x, y, z); }
        for (let j = 0; j < 4; j++) { XJ.push(Jn[v * 4 + j]); XW.push(Wn[v * 4 + j]); } }
      for (const e of E.values()) { e.i = XP.length / 3; const { a, b, o } = e;
        for (const [src, dst] of [[NP, XP], [NO, XO]]) for (let d = 0; d < 3; d++) dst.push(o.length === 2 ? (src[a * 3 + d] + src[b * 3 + d]) * .375 + (src[o[0] * 3 + d] + src[o[1] * 3 + d]) * .125 : (src[a * 3 + d] + src[b * 3 + d]) * .5);
        const m = new Map(); for (const v of [a, b]) for (let j = 0; j < 4; j++) { const w = Wn[v * 4 + j]; if (w > 0) m.set(Jn[v * 4 + j], (m.get(Jn[v * 4 + j]) || 0) + w * .5); }
        const top = [...m.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4), s = top.reduce((x, y) => x + y[1], 0);
        for (let j = 0; j < 4; j++) { XJ.push(top[j] ? top[j][0] : 0); XW.push(top[j] ? top[j][1] / s : 0); } }
      const XI = []; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ab = E.get(key(a, b)).i, bc = E.get(key(b, c)).i, ca = E.get(key(c, a)).i; XI.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      NP = XP; NO = XO; I = XI; Jn = XJ; Wn = XW;
    }
    const MAT = Array(NP.length / 3).fill(0);
    // ---------- 3) вещи на костях: парик, боа, серьги, волосы, кишки ----------
    const restFrame = (a, b, ref) => { const y = V().subVectors(b, a).normalize(), z = ref.clone().addScaledVector(y, -ref.dot(y)).normalize(), x = V().crossVectors(y, z); return new T.Matrix4().makeBasis(x, y, z).setPosition(a); };
    function add(geo, m, joint, mat) { const g = geo.clone(); g.applyMatrix4(m); const p = g.attributes.position, base = NP.length / 3;
      for (let i = 0; i < p.count; i++) { NP.push(p.getX(i), p.getY(i), p.getZ(i)); NO.push(p.getX(i), p.getY(i), p.getZ(i)); Jn.push(joint, 0, 0, 0); Wn.push(1, 0, 0, 0); MAT.push(mat); }
      if (g.index) for (let i = 0; i < g.index.count; i++) I.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) I.push(base + i); }
    // юбка по фигуре: на каждой высоте — эллипс вокруг тела (обе ноги внутри) с запасом и расклёшенным подолом
    const armW = v => { let w = 0; for (let j = 0; j < 4; j++) { const b = Jn[v * 4 + j]; if ((b >= 4 && b <= 6) || (b >= 10 && b <= 12)) w += Wn[v * 4 + j]; } return w; };
    function skirt(yTop, yBot, flare, mat) { const R = 7, S = 28, pos = [], idx = [], n = NP.length / 3;
      for (let k = 0; k <= R; k++) { const f = k / R, yy = yTop + (yBot - yTop) * f; let mx = 0, z0 = 1e9, z1 = -1e9;
        for (let v = 0; v < n; v++) { if (MAT[v] || Math.abs(NO[v * 3 + 1] - yy) > .9 || armW(v) > .3) continue; /* руки в обмер не берём */ mx = Math.max(mx, Math.abs(NP[v * 3])); z0 = Math.min(z0, NP[v * 3 + 2]); z1 = Math.max(z1, NP[v * 3 + 2]); }
        const m = .35 + flare * f * f, rx = mx + m, rz = (z1 - z0) / 2 + m + 1.1 * f, cz = (z0 + z1) / 2 + .5 * f;
        for (let i = 0; i < S; i++) { const a = i / S * Math.PI * 2, w = 1 + .05 * Math.sin(a * 6 + k) * f; pos.push(Math.sin(a) * rx * w, yy - f * f * .3, cz + Math.cos(a) * rz * w); } }
      for (let k = 0; k < R; k++) for (let i = 0; i < S; i++) { const a = k * S + i, b = k * S + (i + 1) % S, c = a + S, d = b + S; idx.push(a, b, c, b, d, c); }
      const base = NP.length / 3; // верх — к поясу, подол — к бёдрам (правое/левое по стороне), между ними плавно: юбка идёт за ногами
      for (let v = 0; v < pos.length / 3; v++) { const k = Math.floor(v / S), f = Math.min(1, k / R), xr = pos[v * 3] / Math.max(1, Math.abs(pos[v * 3]) + 2.5), wr = (.5 + .5 * xr) * f, wl = (.5 - .5 * xr) * f;
        NP.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); NO.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); Jn.push(1, NB, NB + 1, 0); Wn.push(1 - f, wr, wl, 0); MAT.push(mat); } /* NB, NB+1 — кости юбки: между поясом и бедром, у падающих — к поясу */
      for (const i of idx) I.push(base + i); }
    const L = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz));
    const FRONT = V(0, 0, 1), head = restFrame(bind[3][0], bind[3][1], FRONT), chestF = restFrame(bind[2][0], bind[2][1], FRONT), hipF = restFrame(bind[0][0], bind[0][1], FRONT);
    const H = (m) => head.clone().multiply(m);
    const hairShell = (cut) => { const g = new T.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, cut), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = Math.sin(i * 12.9898) * 43758.5; p.setY(i, p.getY(i) * (1 + .05 * (n - Math.floor(n)))); } return g; };
    if (GK === 2) { // парик: пышная шапка волос и длинные пряди до лопаток, серьги-кольца, розовое боа на шее
      add(hairShell(Math.PI * .6), H(L(0, 4.2, -.45, 3.95, 4.1, 4.15, -.3)), 3, 1);
      add(new T.CylinderGeometry(3.4, 4.2, 7.5, 16, 1, true, Math.PI * .62, Math.PI * 1.76), H(L(0, .9, -.5, 1, 1, .9)), 3, 1);
      for (const s of [-1, 1]) { add(new T.TorusGeometry(.75, .14, 6, 14), H(L(s * 3.2, 2.1, .8, 1, 1, 1, 0, Math.PI / 2)), 3, 2); add(new T.SphereGeometry(.45, 6, 5), H(L(s * 2.6, -.8, -1.5)), 3, 2); }
      const boa = new T.TorusGeometry(4.4, 1.35, 9, 22), bp = boa.attributes.position; for (let i = 0; i < bp.count; i++) { const n = Math.sin(i * 78.233) * 43758.5, f = 1 + .22 * (n - Math.floor(n)); bp.setXYZ(i, bp.getX(i) * (1 + (f - 1) * .3), bp.getY(i) * (1 + (f - 1) * .3), bp.getZ(i) * f); }
      add(boa, chestF.clone().multiply(L(0, 8.6, .4, 1, 1, .85, Math.PI / 2 + .15)), 2, 3);
      add(new T.CylinderGeometry(1.2, .8, 9, 9), chestF.clone().multiply(L(3.6, 3.2, 4, 1, 1, 1, .2, 0, .12)), 2, 3); }
    if (GK === 4) { // крикун: длинные спутанные чёрные волосы
      add(hairShell(Math.PI * .56), H(L(0, 4.1, -.5, 3.75, 3.85, 3.9, -.3)), 3, 4);
      for (let i = 0; i < 9; i++) { const a = -2.4 + i * .6; add(new T.CylinderGeometry(.55, .15, 8 + (i % 3) * 1.5, 5), H(L(Math.sin(a) * 3, -.2 - (i % 3) * .6, Math.cos(a) * 2.8 - .3, 1, 1, 1, Math.cos(a) * .18, 0, -Math.sin(a) * .2)), 3, 4); } }
    if (GK === 1) { add(new T.SphereGeometry(1, 12, 8), H(L(0, 6.1, -2.6, 1.7, 1.3, 1.5)), 3, 5); skirt(4.6, -9.6, 1.6, 7); } // пучок под платком, юбка до колен
    if (GK === 2) skirt(4.4, -2.8, .55, 7); if (GK === 4) skirt(4.4, -7.6, .9, 7);
    if (GK === 3) for (let i = 0; i < 9; i++) add(new T.SphereGeometry(1, 8, 6), L(Math.sin(i * 2.4) * 2.6, -1.2 + Math.cos(i * 1.7) * 1.1, .6 + Math.sin(i * 1.3) * 2.2, 1.1 + (i % 3) * .3, .8, 1.3 + (i % 2) * .4), 0, 6); // кишки и рваный край
    // ---------- 4) геометрия и шейдер ----------
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(NP, 3));
    geometry.setAttribute('orig', new T.Float32BufferAttribute(NO, 3));
    geometry.setAttribute('bmat', new T.Float32BufferAttribute(MAT, 1));
    geometry.setAttribute('jointIndices', new T.Uint8BufferAttribute(Jn, 4));
    geometry.setAttribute('jointWeights', new T.Float32BufferAttribute(Wn, 4));
    geometry.setIndex(I); geometry.computeVertexNormals();
    const toneArr = new Float32Array(capacity * 3), tone = new T.InstancedBufferAttribute(toneArr, 3); tone.setUsage(T.DynamicDrawUsage); geometry.setAttribute('aTone', tone);
    const clothArr = new Float32Array(capacity * 3), cloth = new T.InstancedBufferAttribute(clothArr, 3); cloth.setUsage(T.DynamicDrawUsage); geometry.setAttribute('aCloth', cloth);
    const hurtArr = new Float32Array(capacity), hurtA = new T.InstancedBufferAttribute(hurtArr, 1); hurtA.setUsage(T.DynamicDrawUsage); geometry.setAttribute('aHurt', hurtA);
    const NBX = NB + 2, palette = new Float32Array(capacity * NBX * 16), texture = new T.DataTexture(palette, NBX * 4, capacity, T.RGBAFormat, T.FloatType);
    texture.minFilter = texture.magFilter = T.NearestFilter; texture.generateMipmaps = false;
    const VS = `
      uniform highp sampler2D gBones; attribute vec4 jointIndices; attribute vec4 jointWeights; attribute vec3 orig; attribute float bmat; attribute vec3 aTone; attribute vec3 aCloth; attribute float aHurt;
      varying vec3 vO; varying float vM; varying vec3 vTone; varying vec3 vCloth; varying float vHurt;
      mat4 jm(int j) { int x = j * 4, y = gl_InstanceID; return mat4(texelFetch(gBones, ivec2(x, y), 0), texelFetch(gBones, ivec2(x + 1, y), 0), texelFetch(gBones, ivec2(x + 2, y), 0), texelFetch(gBones, ivec2(x + 3, y), 0)); }
      mat4 gskin() { mat4 r = jm(int(jointIndices.x)) * jointWeights.x; if (jointWeights.y > 0.) r += jm(int(jointIndices.y)) * jointWeights.y; if (jointWeights.z > 0.) r += jm(int(jointIndices.z)) * jointWeights.z; if (jointWeights.w > 0.) r += jm(int(jointIndices.w)) * jointWeights.w; return r; }
    `;
    // одежда по виду (p — исходные координаты: стопы y≈-24, пах ≈0, грудь ≈11, подбородок ≈18.6, глаза (±.92, 21.85, 3.7), макушка ≈25)
    const OUTFIT = [
      /* 0 налётчик */ `
        float shirt = step(4.2, p.y) * step(p.y, 18.) * (1. - step(9.9, ax) * step(p.y, 11.5));
        if (shirt > .5 && n4 > .1) { c = cl * (.78 + .25 * n1); spec = .08; bh = .3 * sin(p.y * 1.6 + p.x * .7) * step(p.y, 9.);
          c = mix(c, vec3(.32, .04, .03), smoothstep(.7, .9, n1) * .85); c *= 1. - .35 * smoothstep(.45, .7, n4) * step(.6, n2); if (n4 < .16) { c *= .5; bh = -.6; } }
        if (p.y < 4.2 && p.y > -21.4) { c = mix(vec3(.17, .22, .32), vec3(.25, .24, .2), step(.5, fract(cl.r * 7.))) * (.78 + .3 * n1); spec = .06; bh = .3 * sin(p.y * 2.9 + sin(p.x * 2.)) * smoothstep(3., 0., abs(p.y + 11.)) + .08 * n3;
          if (abs(p.y + 10.8) < 1.6 && p.z > .8 && n2 > .45) { c = skin * .8; bh = -.5; } c = mix(c, vec3(.25, .03, .02), smoothstep(.8, .95, n1) * .6); }
        if (p.y <= -21.4) { c = vec3(.12, .1, .08) * (.8 + .3 * n2); spec = .4; }
        if (p.y > 23. && !(p.z > 2.6 && p.y < 24.)) { c = vec3(.09, .07, .05) * (.7 + .5 * n3); bh = .3 * n3; spec = .1; }`,
      /* 1 толстая баба */ `
        float dress = max(step(6.5, vM), step(-9.5, p.y) * step(p.y, 17.2) * (1. - step(8.4, ax) * step(p.y, 13.)));
        float neckline = step(length(vec2(p.x * .85, (p.y - 17.6) * 1.1)), 2.3) * step(.8, p.z);
        if (dress > .5 && neckline < .5) { vec2 dot_ = fract(vec2(p.x * .55 + p.z * .3, p.y * .55)) - .5; c = cl * (.8 + .25 * n1); spec = .05;
          c = mix(c, vec3(.92, .88, .78), (1. - smoothstep(.12, .2, length(dot_))) * .85);
          bh = .35 * sin(p.x * 2.6 + p.z * 1.7) * step(p.y, 2.) + .1 * n3; c = mix(c, vec3(.32, .03, .02), smoothstep(.78, .95, n1) * .8);
          if (p.y < -8.6 || abs(p.y - 4.8) < .45) { c *= .7; bh = .5; } }
        if (p.y < -9.5 && p.y > -21.8) { c = vec3(.42, .3, .22) * (.85 + .2 * n1); spec = .25; } // плотные чулки
        if (p.y <= -21.8) { c = vec3(.25, .12, .14) * (.8 + .3 * n2); spec = .2; } // тапки
        if (p.y > 21.2 && !(p.z > 2.8 && p.y < 23.6 && ax < 3.2) || (p.y > 19. && p.z < -.6)) { c = cl2 * (.8 + .25 * n1); spec = .05; bh = .3 * sin((p.x + p.y) * 3.); // платок
          vec2 q = fract(vec2(p.x + p.z, p.y) * .7) - .5; c = mix(c, vec3(.9, .8, .3), step(abs(q.x) + abs(q.y), .18)); }
        if (vM > 4.5 && vM < 5.5) { c = cl2 * .85; spec = .05; }
        float lips = (1. - smoothstep(.1, .3, abs(p.y - 19.35))) * (1. - smoothstep(.75, 1.1, ax)) * step(3.1, p.z); c = mix(c, vec3(.45, .12, .14), lips * .8);`,
      /* 2 знаменосец в платье */ `
        float dress = max(step(6.5, vM), step(-2.6, p.y) * step(p.y, 15.2 + step(ax, 4.6) * step(4.2, ax) * 2.6) * (1. - step(6.4, ax) * step(p.y, 14.)));
        if (dress > .5) { float sq = step(.6, gh(floor(p * 4.5))); c = cl * (.78 + .18 * n1 + .25 * sq); spec = 1.8 * sq + .3; bh = .1 * sq;
          if (p.y < -2.) { c *= .6; bh = .4; } c = mix(c, vec3(.3, .03, .03), smoothstep(.8, .95, n2) * .8); }
        if (p.y < -2.6 && p.y > -21.4) { vec2 g = abs(fract(vec2(p.y * 1.3 + p.x * 1.1, p.y * 1.3 - p.x * 1.1 + p.z)) - .5); c = mix(skin, vec3(.03), (1. - smoothstep(.05, .12, min(g.x, g.y))) * .9); spec = .15; } // сетка-чулки
        if (p.y <= -21.4) { c = vec3(.75, .03, .08) * (.8 + .2 * n2); spec = 1.5; } // красные туфли на каблуке
        // макияж: синие тени, накрашенные ресницы, румяна, пухлые красные губы, синева щетины
        if (p.y > 17.8 && p.z > 1.6) {
          float jaw = step(p.y, 20.) * (1. - smoothstep(2., 2.6, ax)); c = mix(c, c * vec3(.72, .78, .86), jaw * .55);
          float lipD = length(vec2(p.x * .82, (p.y - 19.35) * 1.9)); c = mix(c, vec3(.85, .02, .12), (1. - smoothstep(.85, 1.05, lipD)) * step(3., p.z)); spec = mix(spec, 1.6, 1. - smoothstep(.85, 1.05, lipD));
          float eyeA = min(length((p.xy - vec2(.92, 22.15)) * vec2(1., 1.45)), length((p.xy - vec2(-.92, 22.15)) * vec2(1., 1.45)));
          c = mix(c, vec3(.1, .45, .95), (1. - smoothstep(.55, .95, eyeA)) * step(21.95, p.y) * step(2.9, p.z));
          c = mix(c, vec3(.02), (1. - smoothstep(.06, .16, abs(eyeA - .58))) * step(21.75, p.y) * step(3., p.z));
          float blush = length(vec2(ax - 1.95, (p.y - 20.7) * 1.3)); c = mix(c, vec3(.95, .35, .5), (1. - smoothstep(.2, .85, blush)) * .7); }
        if (vM > .5 && vM < 1.5) { c = mix(vec3(.98, .82, .32), vec3(1., .9, .55), n3) * (.75 + .35 * n1); spec = .9; bh = .5 * sin((p.x + p.z) * 9.); } // парик блонд
        if (vM > 1.5 && vM < 2.5) { c = vec3(1., .8, .3); spec = 2.2; }
        if (vM > 2.5 && vM < 3.5) { c = (cl.r > .8 && cl.b > .4 ? vec3(.7, .3, 1.) : vec3(1., .38, .72)) * (.65 + .5 * n3); spec = .05; bh = .8 * n3; } // боа`,
      /* 3 ползун */ `
        float shirt = step(-.5, p.y) * step(p.y, 18.) * (1. - step(9.9, ax) * step(p.y, 11.5));
        if (shirt > .5 && n4 > .22) { c = cl * (.72 + .28 * n1); spec = .08; bh = .3 * sin(p.y * 1.6 + p.x * .7); c = mix(c, vec3(.32, .04, .03), smoothstep(.55, .85, n1) * .85); }
        if (p.y < 2.2) { c = mix(vec3(.38, .04, .03), vec3(.75, .55, .45), step(.62, n3)) * (.7 + .4 * n1); spec = .9; bh = .6 * n3; } // рваный край
        if (p.y > 23. && !(p.z > 2.6 && p.y < 24.)) { c = vec3(.09, .07, .05) * (.7 + .5 * n3); spec = .1; }
        if (vM > 5.5) { c = mix(vec3(.55, .12, .14), vec3(.8, .45, .42), n3) * (.75 + .3 * n1); spec = 1.4; }`,
      /* 4 крикун */ `
        float gown = max(step(6.5, vM), step(-7.5, p.y) * step(p.y, 17.4) * (1. - step(9.4, ax) * step(p.y, 13.6)) * (1. - step(p.z, -1.4) * step(ax, 1.2) * step(4., p.y)));
        if (gown > .5) { c = vec3(.62, .74, .72) * (.82 + .2 * n1); spec = .05; bh = .3 * sin(p.x * 2.2 + p.y * .6) + .1 * n3;
          vec2 q = fract(p.xy * .45) - .5; c *= 1. - .12 * step(max(abs(q.x), abs(q.y)), .07); c = mix(c, vec3(.45, .38, .2), smoothstep(.7, .9, n4) * .4); c = mix(c, vec3(.3, .03, .02), smoothstep(.82, .97, n1) * .8); }
        // рот раскрыт: чёрная глотка, зубы
        float mouth = length(vec2(p.x * 1.05, (p.y - 18.9) * .72)); if (p.z > 2.2 && mouth < 1.15) { c = vec3(.05, .01, .01); spec = .3; if (abs(mouth - 1.) < .12 && step(.5, fract(p.x * 3.)) > .5) c = vec3(.75, .7, .55); }
        if (vM > 3.5 && vM < 4.5) { c = vec3(.05, .045, .04) * (.7 + .5 * n3); spec = .5; bh = .5 * sin(p.x * 14.); }`,
    ];
    const install = (sh, full) => { sh.uniforms.gBones = { value: texture };
      sh.vertexShader = VS + sh.vertexShader.replace(/void main\s*\(\s*\)\s*\{/, '$&\nmat4 skin = gskin();')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(skin) * objectNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = orig; vM = bmat; vTone = aTone; vCloth = aCloth; vHurt = aHurt; transformed = (skin * vec4(transformed, 1.)).xyz;');
      if (!full) return;
      sh.fragmentShader = `varying vec3 vO; varying float vM; varying vec3 vTone; varying vec3 vCloth; varying float vHurt;
        float gh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float gn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(gh(i), gh(i + vec3(1, 0, 0)), f.x), mix(gh(i + vec3(0, 1, 0)), gh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(gh(i + vec3(0, 0, 1)), gh(i + vec3(1, 0, 1)), f.x), mix(gh(i + vec3(0, 1, 1)), gh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 p = vO; float ax = abs(p.x); float spec = .2; float bh = 0.;
          vec3 pq = p + vCloth * 17.; // у каждого свои пятна
          float n1 = gn(pq * .32) * .62 + gn(pq * .95) * .38, n2 = gn(pq * 1.4 + 7.), n3 = gn(p * 4.5) * .7 + gn(p * 11.) * .3;
          float n4 = gn(pq * .55 + 3.) * .65 + gn(pq * 1.8) * .35;
          vec3 cl = vCloth, cl2 = vec3(cl.b, cl.r, cl.g) * .9 + .05;
          // кожа мертвеца: серо-зелёная, синяки, вены, кровь у рта и на руках, тёмные глазницы, мутные глаза
          vec3 skin = vTone * (.86 + .14 * n1); skin = mix(skin, skin * vec3(.78, .8, .95), smoothstep(.6, .95, n4) * .45);
          float vein = 1. - smoothstep(.03, .09, abs(sin(p.x * .7 + p.y * .45 + sin(p.z * 1.3) * .8))); skin = mix(skin, skin * vec3(.75, .78, .92), vein * .3 * step(p.y, 18.6));
          float eyeD = min(length((p - vec3(.92, 21.85, 3.5)) * vec3(1., 1.3, 1.)), length((p - vec3(-.92, 21.85, 3.5)) * vec3(1., 1.3, 1.)));
          skin = mix(skin, vec3(.1, .05, .06), (1. - smoothstep(.6, 1.25, eyeD)) * step(2.6, p.z) * .85);
          float mouthB = (1. - smoothstep(.0, 1.6, length(vec2(p.x, (p.y - 18.6) * .6)))) * step(2.8, p.z); skin = mix(skin, vec3(.3, .02, .02), mouthB * .9); skin = mix(skin, vec3(.04, .01, .01), (1. - smoothstep(.12, .26, abs(p.y - 19.3))) * (1. - smoothstep(.7, 1., ax)) * step(3., p.z));
          skin = mix(skin, vec3(.35, .03, .02), smoothstep(.75, .9, n1) * step(9., ax) * step(p.y, 9.) * .75);
          vec3 c = skin;
          ${OUTFIT[GK]}
          if (p.z > 3.3 && eyeD < .42 && p.y > 21.5) { c = ${GK === 4 ? 'vec3(.02)' : 'vec3(.78, .76, .62)'}; spec = 1.2; if (eyeD < .14) c = vec3(.1, .02, .02); }
          // раны: чем меньше здоровья, тем больше крови — растекается пятнами от груди и рук (вещи — без)
          float wnd = gn(pq * .8 + 11.) * .7 + gn(pq * 2.3) * .3 - smoothstep(4., 16., abs(p.y - 10.)) * .25;
          if (vM < .5 || vM > 6.5) { float bl = smoothstep(1. - vHurt * .62, 1.08 - vHurt * .62, wnd); c = mix(c, vec3(.28, .02, .015) * (.8 + .4 * n3), bl * .92); spec = mix(spec, 1.1, bl); }
          diffuseColor.rgb *= c;
          float gSpec = spec; float gH = bh;`)
        .replace('#include <specularmap_fragment>', 'float specularStrength = gSpec;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 sp = -vViewPosition, dpx = dFdx(sp), dpy = dFdy(sp); float dhx = dFdx(gH) * .11, dhy = dFdy(gH) * .11;
            vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); vec3 gr = sign(det) * (dhx * r1 + dhy * r2); normal = normalize(abs(det) * normal - gr); }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float rim = 1. - max(dot(normal, normalize(vViewPosition)), 0.); gl_FragColor.rgb += vec3(.18, .16, .14) * rim * rim * rim * .5;`);
    };
    const material = new T.MeshPhongMaterial({ color: 0xffffff, specular: 0x3a3632, shininess: 34 });
    material.customProgramCacheKey = () => 'ghoul' + GK; material.onBeforeCompile = sh => install(sh, true);
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.setColorAt(0, new T.Color(0xffffff)); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; // тень — общим пятном под ногами (zShadow)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    const cap = new T.InstancedMesh(new T.SphereGeometry(1, 8, 5), new T.MeshLambertMaterial({ color: 0x4a1612 }), capacity * 3); cap.frustumCulled = false; cap.count = 0;
    // ---------- 5) процедурная поза ----------
    const x = V(), y = V(), z = V(), ref = V(), front = V(0, 0, 1), down = V(0, -1, 0);
    function frame(a, b, reference, out, scale = 1) { y.subVectors(b, a).normalize(); z.copy(reference).addScaledVector(y, -reference.dot(y)).normalize(); x.crossVectors(y, z); return out.makeBasis(x, y.multiplyScalar(scale), z).setPosition(a); }
    const inverse = bind.map(([a, b], i) => frame(a, b, i === 9 || i === 15 ? down : front, new T.Matrix4()).invert());
    const length = bind.map(([a, b]) => a.distanceTo(b)), bones = bind.map(() => new T.Matrix4());
    const pelvis = V(), waist = V(), chest = V(), neck = V(), face = V(), anchor = V(), mid = V(), end = V(), tip = V(), axis = V(), pole = V();
    const world = new T.Object3D(), color = new T.Color(), white = new T.Color(0xd8d2cc), ice = new T.Color(0x86b4d0), char = new T.Color(0x2a221e), tmpC = new T.Color();
    const instance = new T.Matrix4(), capM = new T.Matrix4(), capQ = new T.Quaternion(), capS = V();
    const write = (bone, a, b, r = front) => frame(a, b, r, bones[bone], a.distanceTo(b) / length[bone]).multiply(inverse[bone]);
    function solve(a, b, upper, lower, dir) { axis.subVectors(b, a); const span = axis.length(); axis.multiplyScalar(1 / Math.max(span, .001)); const reach = Math.max(.001, Math.min(span, upper + lower - .03)); if (reach < span) b.copy(a).addScaledVector(axis, reach);
      const along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach); pole.copy(dir).addScaledVector(axis, -dir.dot(axis)).normalize(); mid.copy(a).addScaledVector(axis, along).addScaledVector(pole, Math.sqrt(Math.max(0, upper ** 2 - along ** 2))); }
    function stump(p, w) { capS.set(w, w * .7, w * .85); capM.compose(p, capQ, capS).premultiply(instance); cap.setMatrixAt(cap.count++, capM); }
    const ease = k => k * k * (3 - 2 * k), hipR = V(), refP = V(), refC = V(), refN = V(), sh = V(), tgt = V();
    // s: id, time, walk, yaw, x, z, scale, fall, atk (0..1 — фаза удара или крика; -1 — нет), wave, hit, kick, lost, burning, frozen, lift, skin, cloth; grip — сюда кладётся кисть со знаменем
    function pose(index, s) {
      const { id = 1, time: t = 0, walk = 0, yaw = 0, x: px = 0, z: pz = 0, scale = 1, fall = 0, atk = -1, wave = 0, hit = 0, kick = 0, lost: lost0 = 0, burning = false, frozen = false, lift = 0, skin = 0x8a9a80, cloth: clothHex = 0x6a5a4a, grip = null, back = false, hurt = 0 } = s;
      const stagK = 0, lost = GK === 3 ? lost0 | 4 : lost0, st = Math.sin(walk), A = atk >= 0 ? Math.sin(Math.min(1, atk) * Math.PI) : 0;
      const kneel = ease(Math.min(1, fall / .4)) * (back ? 0 : 1), topple = ease(back ? Math.min(1, fall) : Math.max(0, (fall - .4) / .6)), alive = 1 - Math.max(kneel, back ? topple : 0);
      const stag = Math.min(1, kick * 1.4 + hit * .5), burn = burning && fall < .01 ? 1 : 0, twT = (t + id * 1.37) % (3.6 + (id % 5) * .5), twitch = twT < .25 ? Math.sin(twT / .25 * Math.PI) : 0;
      const crawl = lost & 4;
      if (crawl) { // ---- ползком: тело на земле, тянется руками ----
        world.position.set(px, lift, pz); world.rotation.set(0, yaw, 0); world.scale.setScalar(scale); world.updateMatrix(); instance.copy(world.matrix); mesh.setMatrixAt(index, instance);
        const pull = Math.sin(walk * .8), heave = Math.abs(Math.cos(walk * .8)) * .8, dead = Math.max(kneel, topple);
        pelvis.set(0, 4.6, -15 + pull * .6); waist.set(0, 4.9 + heave * .3, -13.5 + pull * .6); chest.set(.3 * pull, 5.6 + heave, -8.5 + pull * .9);
        neck.set(.5 * pull + twitch * .4, 6.8 + heave - dead * 3, .8 + pull * .9); face.set(neck.x + twitch, neck.y + 5.2 + A * 1.2 - dead * 4, neck.z + 5.2);
        ref.set(0, -1, .15); write(0, pelvis, waist, ref); write(1, waist, chest, ref); write(2, chest, neck, ref); refN.set(0, -.4, 1).normalize();
        if (lost & 16) { bones[3].makeScale(0, 0, 0).setPosition(neck); stump(neck, 1.7); } else write(3, neck, face, refN);
        for (let si = 0; si < 2; si++) { const side = si ? -1 : 1;
          for (let leg = 0; leg < 2; leg++) { const i = 4 + si * 6 + leg * 3; anchor.copy(bind[i][0]).applyMatrix4(bones[leg ? 0 : 2]);
            if (leg || lost & (si ? 2 : 1)) { for (let k = i; k < i + 3; k++) bones[k].makeScale(0, 0, 0).setPosition(anchor); if (!leg || si === 0) stump(anchor, leg ? 2.6 : 1.9); continue; }
            const ph = pull * side, reach = A > 0 ? 1 : 0; end.set(side * (6.5 + reach * 2), 1.2 + Math.max(0, ph) * 2.2 * alive, anchor.z + 7 + ph * 6 * alive + reach * 6); tip.set(end.x + side * .3, .4, end.z + 3.4);
            ref.set(side, 1.2, -.3); solve(anchor, end, length[i] * 1.04, length[i + 1] * 1.04, ref); write(i, anchor, mid); write(i + 1, mid, end); write(i + 2, end, tip, down); } }
      } else { // ---- на ногах ----
        const fat = GK === 1, drag = GK === 2, scr = GK === 4, hunch = (GK === 0 ? .65 : fat ? .3 : drag ? -.25 : .55) * alive;
        const sway = fat ? 1.8 : drag ? 1.3 : .6, swayX = st * sway * alive, scream = scr ? A : 0;
        const root = 23.2 + (1 - Math.abs(st)) * (fat ? .5 : 1) - stag * 1.2 - kneel * (1 - topple) * 10.5 - (GK === 0 ? .8 : 0); /* упал — ноги выпрямились */
        world.position.set(px, lift + topple * 3.5 * scale, pz); world.rotation.set(topple * (back ? -1.42 : 1.38), yaw, burn * Math.sin(t * 9) * .05 + (fat ? st * .05 : 0), 'YXZ'); world.scale.setScalar(scale); world.updateMatrix(); instance.copy(world.matrix); mesh.setMatrixAt(index, instance);
        const tw = st * (drag ? -.28 : .16) * alive; refP.set(Math.sin(-tw * .6), 0, Math.cos(tw * .6)); refC.set(Math.sin(tw), 0, Math.cos(tw)); refN.set(Math.sin(tw * .5 + twitch * .4 * (id % 2 ? 1 : -1)), scream * .9, 1).normalize();
        const kn = kneel * (1 - topple); pelvis.set(-swayX, root + bind[0][0].y, -.4 - kn * 2); waist.set(-swayX * .6, root + bind[1][0].y, .2 * hunch + kn * 1.2);
        chest.set(swayX * .35, root + bind[2][0].y - stag * .6 + Math.sin(t * 2 + id) * .2, (1.6 + 1.6 * hunch - stag * 3 - scream * 2.6) + kn * 3.5);
        neck.set(swayX * .4 + twitch * .6, root + bind[3][0].y - .6 - hunch * 1.4 - stag * .8 + scream * .6, (3.4 + 3.6 * hunch - stag * 4 - scream * 3.2) + kn * 5);
        face.copy(neck).add(ref.set(twitch * (id % 2 ? 1.5 : -1.5) + burn * Math.sin(t * 7) * 1.2 + (GK === 0 ? Math.sin(id) * 1.2 : 0), 7.2 - stag * .6 - hunch * .3 + scream * .4, 1.8 + hunch * .35 - scream * 3.4 - stag * 1.6));
        write(0, pelvis, waist, refP); write(1, waist, chest, refC); write(2, chest, neck, refC);
        if (lost & 16) { bones[3].makeScale(0, 0, 0).setPosition(neck); stump(neck, 1.7); } else write(3, neck, face, refN);
        sh.copy(bind[4][0]).applyMatrix4(bones[2]); hipR.copy(bind[1][0]).applyMatrix4(bones[0]);
        for (let si = 0; si < 2; si++) { const side = si ? -1 : 1;
          for (let leg = 0; leg < 2; leg++) { const i = 4 + si * 6 + leg * 3; anchor.copy(bind[i][0]).applyMatrix4(bones[leg ? 0 : 2]);
            if (lost & (leg ? 4 : (si ? 2 : 1))) { for (let k = i; k < i + 3; k++) bones[k].makeScale(0, 0, 0).setPosition(anchor); stump(anchor, leg ? 2.2 : 1.9); continue; }
            if (leg) { const str = st * side * alive, lf = Math.max(0, str) * (fat ? 1.6 : drag ? 2.2 : 1.9) * alive, cross = drag ? -side * 2.2 * alive : 0, wide = fat ? 7.4 : 5.4;
              end.set(side * (wide + stag * .8) + cross, 3.2 + lf + kneel * 1.5 + (drag ? 1.2 : 0), str * (fat ? 4.2 : 5.4) - kneel * 2 - (GK === 0 && side < 0 ? 1.6 : 0));
              ref.set(side * .25, 0, 1); solve(anchor, end, length[i] * 1.03, length[i + 1] * 1.03, ref); write(i, anchor, mid); write(i + 1, mid, end);
              const toe = Math.max(0, -str) * .9 * alive; tip.set(end.x + side * .2 - (GK === 0 && side < 0 ? 1.2 : 0), end.y - (drag ? 2.6 : 1.7) + toe * .6 + kneel * 1.2, end.z + (drag ? 4.2 : 4.9) - toe * .4 - kneel * 1.6); write(i + 2, end, tip, down); continue; }
            const swing = -st * side * alive; let ext = fat ? 13.6 : 10.8;
            end.set(side * (ext + stag * 2.4), anchor.y - 12.6 + stag * 3.5, 1.6 + swing * 4 - stag * 2.5); tip.set(end.x + side * .4, end.y - 3, end.z + (si ? 1.2 : .4)); ref.set(side * .62, -.15, -1);
            const flagHand = grip && si === 0 && (fat || drag);
            if (GK === 0 || GK === 3) { const reachK = Math.max(A, (id + si) % 3 === 0 ? .55 : 0); if (reachK > 0) { tgt.set(side * (4.8 - A * 1.2), sh.y - 2 + Math.sin(t * 9 + si * 2) * A * 2.2, 12.5 + A * 2.5 - swing); end.lerp(tgt, reachK); tip.copy(end).add(axis.set(side * -.3, -.6 + A, 3)); ref.set(side, -.5, -.2); } }
            if (flagHand) { const wv = drag ? wave : wave * .4; end.set(7.4 + wv * 1.2, sh.y + (drag ? 7.5 : -5.5) + wv * 1.6, drag ? 2.5 + wv * 2.2 : 7.2); tip.copy(end).add(axis.set(.2, drag ? 2.2 : -.6, 2.2)); ref.set(1, drag ? -1 : -.3, -.5); }
            else if (drag && si === 1 && A < .1) { end.set(-8.6, hipR.y + 1.4, -1.6); tip.set(-7, hipR.y + .3, 1.2); ref.set(-1, .2, -.6); } // рука на бедре
            if (fat && si === 1 && A > 0) { end.lerp(tgt.set(-3, sh.y - 1, 14), A); tip.copy(end).add(axis.set(.6, 0, 3)); } // шлепок
            if (scr && A > 0) { end.lerp(tgt.set(side * 15.5, sh.y + 1.5, -5.5), A); tip.lerp(axis.set(side * 18.5, sh.y + 2.6, -6), A); ref.set(0, -1, -.4); } // крик: руки назад, грудь вперёд
            if (burn) { const f = t * 11 + side; end.set(side * (5 + Math.sin(f) * 1.6), sh.y + 2 + Math.sin(f * 1.3) * 2.6, 3 + Math.cos(f) * 2); tip.set(end.x - side * 1.4, end.y + 1.5, end.z + 1.5); }
            if (back && fall > 0) { const fb = Math.min(1, fall * 1.6); end.lerp(tgt.set(side * (12.5 + (id % 3)), anchor.y - 2.5 - (id + si) % 2 * 3, -3.5), fb); tip.lerp(axis.set(side * (15 + (id % 3)), anchor.y - 3.5, -4.5), fb); ref.set(0, 1, 0); } // на спину: руки раскинуты
            else if (kneel > 0) { end.lerp(tgt.set(side * 8, anchor.y - 10 + topple * 6, 8 + topple * 6), kneel); tip.copy(end).add(axis.set(0, -2.4, 2)); }
            solve(anchor, end, length[i] * 1.06, length[i + 1] * 1.06, ref); write(i, anchor, mid); write(i + 1, mid, end); write(i + 2, end, tip, front);
            if (flagHand) grip.copy(tip).lerp(end, .45); } }
      }
      for (let i = 0; i < NB; i++) bones[i].toArray(palette, (index * NBX + i) * 16);
      { const a = crawl ? 0 : .8 * (1 - Math.sin(Math.min(1, fall) * Math.PI) * .85) * (1 - stagK), e1 = bones[1].elements; // юбка: живой — наполовину за бедром, падает — только за поясом
        for (let q = 0; q < 2; q++) { const eL = bones[q ? 13 : 7].elements, o = (index * NBX + NB + q) * 16, legGone = lost & 4; for (let k = 0; k < 16; k++) palette[o + k] = legGone ? e1[k] : e1[k] * (1 - a) + eL[k] * a; } }
      color.setRGB(1, 1, 1); if (burning) color.copy(char); if (frozen) color.lerp(ice, .58); if (hit > 0) color.lerp(white, Math.min(.35, hit * .35)); mesh.setColorAt(index, color);
      tmpC.setHex(skin); toneArr.set([tmpC.r, tmpC.g, tmpC.b], index * 3); tmpC.setHex(clothHex); clothArr.set([tmpC.r, tmpC.g, tmpC.b], index * 3); hurtArr[index] = Math.max(0, Math.min(1, hurt));
    }
    return { mesh, cap, pose, begin() { cap.count = 0; },
      upload(n) { mesh.count = n; if (n) { mesh.instanceMatrix.updateRange.count = n * 16; mesh.instanceColor.updateRange.count = n * 3; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; texture.needsUpdate = true;
        tone.updateRange.count = n * 3; tone.needsUpdate = true; hurtA.updateRange.count = n; hurtA.needsUpdate = true; cloth.updateRange.count = n * 3; cloth.needsUpdate = true; }
        if (cap.count) cap.instanceMatrix.needsUpdate = true; } };
  }
  return { create };
})();
