// Private: simple 2D collision model of the R752 crash, to check which speeds fit the scene photo.
// Not a substitute for the Garda reconstruction or the cars' crash data (EDR).
//
// World frame: x along the road towards Glenealy, y across it, +y = bank side (your lane, the ditch).
// Heading 0 = facing Glenealy. Body frame: x forward, y to the left. Both cars are right-hand drive,
// so the driver's side is the body's -y side.
//
// Model:
//  - each car is a rigid rectangle with its real size, mass (kerb + people), centre of mass and yaw inertia
//  - crush: where the two rectangles overlap, a force pushes them apart, proportional to the overlap area
//    (per-car frontal stiffness, cars in series), plastic: on unloading only ~10% springs back
//  - friction between the cars where they touch (they scrape along each other)
//  - tyres: rolling wheels resist sideways sliding up to mu*N; a damaged (locked) wheel drags in any direction
//  - the bank: a wall beyond the road edge, with a ditch in front of it where wheels drag harder
//  - optional: the lorry the white car was overtaking, as a heavy rigid box on its own tyres, carrying on in its lane
//    (or braking after the driver reacts). The white car (or yours) can run into it after the impact.
export const G = 9.81;

export const CARS = {
  ioniq5: { name: 'Hyundai Ioniq 5, 77 kWh, rear-wheel drive', kerb: 1965, L: 4.635, W: 1.89, wb: 3.0, fOver: 0.845, track: 1.64, frontShare: 0.49, B: 1.2e6 },
  capturPetrol: { name: 'Renault Captur (2nd gen), petrol', kerb: 1230, L: 4.227, W: 1.797, wb: 2.639, fOver: 0.85, track: 1.56, frontShare: 0.60, B: 0.9e6 },
  capturHybrid: { name: 'Renault Captur (2nd gen), E-Tech hybrid', kerb: 1420, L: 4.227, W: 1.797, wb: 2.639, fOver: 0.85, track: 1.56, frontShare: 0.58, B: 0.95e6 },
  // size and load unknown: a mid-size rigid lorry. Its mass barely matters next to a car's (it hardly slows when touched).
  lorry: { name: 'Rigid lorry (size and load not known)', kerb: 12000, L: 7.5, W: 2.5, wb: 4.3, fOver: 1.4, track: 2.0, frontShare: 0.45 },
};

export const ROAD = { halfWidth: 3.3, bankY: 4.5 };   // road edge at 3.3 m from the centre line; the ditch, then the bank (wall) 1.2 m further, as in the animation

function makeBody(spec, people, damagedWheel) {
  const m = spec.kerb + people;
  const frontAxle = spec.L / 2 - spec.fOver, rearAxle = frontAxle - spec.wb;
  const xcg = rearAxle + spec.frontShare * spec.wb;          // centre of mass, from the middle of the car
  const k = 0.3 * spec.L;                                    // yaw radius of gyration (typical for cars)
  const nF = m * G * spec.frontShare / 2, nR = m * G * (1 - spec.frontShare) / 2;
  const t = spec.track / 2;
  const wheels = [
    { x: frontAxle - xcg, y: t, N: nF, name: 'front left' },
    { x: frontAxle - xcg, y: -t, N: nF, name: 'front right' },
    { x: rearAxle - xcg, y: t, N: nR, name: 'rear left' },
    { x: rearAxle - xcg, y: -t, N: nR, name: 'rear right' },
  ];
  if (damagedWheel != null) wheels[damagedWheel].damaged = true;
  return { spec, m, I: m * k * k, xf: spec.L / 2 - xcg, xr: -spec.L / 2 - xcg, hw: spec.W / 2, wheels,
    x: 0, y: 0, th: 0, vx: 0, vy: 0, w: 0, fx: 0, fy: 0, tq: 0 };
}

function corners(b) {
  const c = Math.cos(b.th), s = Math.sin(b.th);
  return [[b.xf, b.hw], [b.xr, b.hw], [b.xr, -b.hw], [b.xf, -b.hw]].map(([lx, ly]) => [b.x + c * lx - s * ly, b.y + s * lx + c * ly]);
}
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

// convex polygon intersection (Sutherland–Hodgman); both polygons counter-clockwise
function clip(subject, clipPoly) {
  let out = subject;
  for (let i = 0; i < clipPoly.length && out.length; i++) {
    const [ax, ay] = clipPoly[i], [bx, by] = clipPoly[(i + 1) % clipPoly.length], inp = out; out = [];
    const inside = p => cross(bx - ax, by - ay, p[0] - ax, p[1] - ay) >= 0;
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length], pi = inside(P), qi = inside(Q);
      if (pi) out.push(P);
      if (pi !== qi) { const dx = Q[0] - P[0], dy = Q[1] - P[1], den = cross(bx - ax, by - ay, dx, dy); const u = cross(bx - ax, by - ay, ax - P[0], ay - P[1]) / den; out.push([P[0] + u * dx, P[1] + u * dy]); }
    }
  }
  return out;
}
function polyAreaCentroid(p) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
  A /= 2; if (Math.abs(A) < 1e-9) return { A: 0 };
  return { A: Math.abs(A), cx: cx / (6 * A), cy: cy / (6 * A) };
}
// separating axis with the least penetration: the direction the crush force acts in (from a to b)
function minAxis(ca, cb) {
  let best = null;
  for (const poly of [ca, cb]) for (let i = 0; i < 2; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[i + 1], len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    const pa = ca.map(p => p[0] * nx + p[1] * ny), pb = cb.map(p => p[0] * nx + p[1] * ny);
    const o1 = Math.max(...pa) - Math.min(...pb), o2 = Math.max(...pb) - Math.min(...pa), pen = Math.min(o1, o2);
    if (!best || pen < best.pen) best = { pen, nx: o1 < o2 ? nx : -nx, ny: o1 < o2 ? ny : -ny };
  }
  return best;
}
function applyForce(b, Fx, Fy, px, py) { b.fx += Fx; b.fy += Fy; b.tq += cross(px - b.x, py - b.y, Fx, Fy); }
function pointVel(b, px, py) { return [b.vx - b.w * (py - b.y), b.vy + b.w * (px - b.x)]; }

/**
 * Run one crash.
 * p: { youKmh, youY (your car's centre from the centre line, default mid-lane), whiteKmh (at impact), overlap (m, driver's side to driver's side), planeDeg (impact plane tilt: 0 = square-on,
 *      larger = more glancing), whiteAngleDeg (its heading vs the road,
 *      + = turning back towards its own lane), mu (road grip), muCars (car-to-car friction), whiteMass ('capturPetrol'|'capturHybrid'),
 *      youPeople, whitePeople, youBrakesAfter, whiteBrakesAfter, record (sample interval in s, or 0) }
 */
export function simulate(p) {
  const P = { youKmh: 45, youY: 1.65, whiteKmh: 50, overlap: 1.1, whiteAngleDeg: 0, planeDeg: 0, mu: 0.7, muCars: 0.6, whiteMass: 'capturPetrol',
    youPeople: 150, whitePeople: 80, youBrakesAfter: false, whiteBrakesAfter: false, restitution: 0.1, record: 0,
    lorry: false, lorryKmh: 65, lorryAlongside: 3, lorryY: -1.65, lorryBrakes: false, lorryReact: 0.8, lorryLen: 7.5, lorryMass: 12000, ...p };
  const you = makeBody(CARS.ioniq5, P.youPeople, 1), white = makeBody(CARS[P.whiteMass], P.whitePeople, 1);
  // positions at first contact: your car in the middle of your lane (youY = 1.65) unless moved, fronts touching at x = 0
  you.th = 0; you.y = P.youY; you.x = -you.xf;
  const yourRightEdge = you.y - you.hw;                         // driver's side edge of your car
  const wa = P.whiteAngleDeg * Math.PI / 180;
  white.th = Math.PI + wa; white.y = yourRightEdge + P.overlap - white.hw;   // its driver's side (+y in the world) overlaps yours by `overlap`
  white.x = white.xf * Math.cos(wa);
  you.vx = P.youKmh / 3.6;
  white.vx = -P.whiteKmh / 3.6 * Math.cos(wa); white.vy = -P.whiteKmh / 3.6 * Math.sin(wa);
  // the lorry: in its own lane (centre at lorryY), going towards Rathdrum. lorryAlongside = how far the white car's front
  // had got past the lorry's back at the moment of impact (negative: still behind it).
  let lorry = null, lorryStartsOverlapping = false;
  if (P.lorry) {
    lorry = makeBody({ ...CARS.lorry, L: P.lorryLen, kerb: P.lorryMass }, 0, null); lorry.isLorry = true;
    lorry.th = Math.PI; lorry.y = P.lorryY; lorry.x = P.lorryAlongside + lorry.xr; lorry.vx = -P.lorryKmh / 3.6;
    lorryStartsOverlapping = !!(deepestContact(white, lorry) || deepestContact(you, lorry));
  }
  const start = { you: { x: you.x, y: you.y, th: you.th }, white: { x: white.x, y: white.y, th: white.th } };
  const bodies = lorry ? [you, white, lorry] : [you, white];
  const KE = () => [you, white].reduce((e, b) => e + 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.I * b.w * b.w, 0);

  // ---- 1. the impact: one momentum exchange at the centre of the overlap (planar impact model, as used in
  //         accident reconstruction): low restitution, and the cars either lock together at the contact point
  //         or, if that would need more grip than muCars, slide along each other.
  const Px = 0, Py = yourRightEdge + P.overlap / 2;
  // contact normal: along the cars for a square-on hit; tilted by planeDeg for a glancing hit, where the crushed corners
  // form an angled face that deflects the white car towards its own side of the road and yours towards the bank
  const pl = wa - P.planeDeg * Math.PI / 180, n = [Math.cos(pl), Math.sin(pl)], tg = [-n[1], n[0]];
  const r1 = [Px - you.x, Py - you.y], r2 = [Px - white.x, Py - white.y];
  const [v1x, v1y] = pointVel(you, Px, Py), [v2x, v2y] = pointVel(white, Px, Py);
  const vr = [v2x - v1x, v2y - v1y], vrn = vr[0] * n[0] + vr[1] * n[1], vrt = vr[0] * tg[0] + vr[1] * tg[1];
  const K = (b) => {   // relative velocity change at the contact point per unit impulse
    const im = 1 / you.m + 1 / white.m, p1 = [-r1[1], r1[0]], p2 = [-r2[1], r2[0]];
    const d1 = (p1[0] * b[0] + p1[1] * b[1]) / you.I, d2 = (p2[0] * b[0] + p2[1] * b[1]) / white.I;
    return [im * b[0] + d1 * p1[0] + d2 * p2[0], im * b[1] + d1 * p1[1] + d2 * p2[1]];
  };
  // solve K·J = target for J (2x2)
  const kx = K([1, 0]), ky = K([0, 1]);
  const target = [-(1 + P.restitution) * vrn * n[0] - vrt * tg[0], -(1 + P.restitution) * vrn * n[1] - vrt * tg[1]];
  const det = kx[0] * ky[1] - ky[0] * kx[1];
  let J = [(target[0] * ky[1] - ky[0] * target[1]) / det, (kx[0] * target[1] - target[0] * kx[1]) / det];
  let Jn = J[0] * n[0] + J[1] * n[1], Jt = J[0] * tg[0] + J[1] * tg[1], sliding = false;
  if (Math.abs(Jt) > P.muCars * Jn) {          // not enough grip between the cars: they slide along each other
    sliding = true; const sg = -Math.sign(vrt), dir = [n[0] + P.muCars * sg * tg[0], n[1] + P.muCars * sg * tg[1]];
    const kd = K(dir); Jn = -(1 + P.restitution) * vrn / (kd[0] * n[0] + kd[1] * n[1]); J = [dir[0] * Jn, dir[1] * Jn];
  }
  const ke0 = KE(), v0 = { you: [you.vx, you.vy], white: [white.vx, white.vy] };
  const impulse = (b, jx, jy, px, py) => { b.vx += jx / b.m; b.vy += jy / b.m; b.w += cross(px - b.x, py - b.y, jx, jy) / b.I; };
  impulse(white, J[0], J[1], Px, Py); impulse(you, -J[0], -J[1], Px, Py);
  const ke1 = KE(), Eloss = ke0 - ke1;
  const dvKmh = { you: Math.hypot(you.vx - v0.you[0], you.vy - v0.you[1]) * 3.6, white: Math.hypot(white.vx - v0.white[0], white.vy - v0.white[1]) * 3.6 };
  // crush depth of each front from the energy it absorbed (same force on both: softer car crushes more): E = B·w·d²/2
  const B1 = CARS.ioniq5.B, B2 = CARS[P.whiteMass].B, e1 = Eloss * (1 / B1) / (1 / B1 + 1 / B2), e2 = Eloss - e1;
  const crush = { you: Math.min(1.3, Math.sqrt(2 * e1 / (B1 * P.overlap))), white: Math.min(1.3, Math.sqrt(2 * e2 / (B2 * P.overlap))) };
  // the crushed fronts are shorter from now on (the cars sit nose-in to each other where they hit)
  you.xf -= crush.you; white.xf -= crush.white;

  // ---- 2. after the impact: sliding and spinning on the tyres, scraping past each other, the ditch and the bank
  const track = []; let t = 0, lastRec = -1, secondary = 0;
  const rec = () => track.push([t, you.x, you.y, you.th, white.x, white.y, white.th, ...(lorry ? [lorry.x, lorry.y, lorry.th] : [])]);
  // contacts with the lorry: impulse, closing speed and (for the white car) which part of it touched
  const lorryHit = { white: { kNs: 0, maxKmh: 0, firstT: null, parts: { front: 0, rear: 0, 'passenger side': 0, "driver's side": 0 } }, you: { kNs: 0, maxKmh: 0 } };
  if (P.record) rec();
  while (t < 12) {
    const dt = 0.001;
    for (const b of bodies) { b.fx = 0; b.fy = 0; b.tq = 0; }
    for (const b of bodies) {
      const c = Math.cos(b.th), s = Math.sin(b.th), braking = b === you ? P.youBrakesAfter : b === white ? P.whiteBrakesAfter : false;
      const lorryBraking = b.isLorry && P.lorryBrakes && t > P.lorryReact;
      for (const wh of b.wheels) {
        const px = b.x + c * wh.x - s * wh.y, py = b.y + s * wh.x + c * wh.y;
        const [vx, vy] = pointVel(b, px, py), u = vx * c + vy * s, v = -vx * s + vy * c;
        const inDitch = py > ROAD.halfWidth, mu = inDitch ? Math.max(P.mu, 0.9) : P.mu, N = wh.N;
        let Fl, Fs;
        if (b.isLorry) {                                       // the lorry rolls on (ABS braking at about 0.45 g once its driver reacts)
          Fl = -(lorryBraking ? 0.45 : 0.01) * N * Math.tanh(u / 0.1); Fs = -mu * N * Math.tanh(v / 0.15);
          const mag = Math.hypot(Fl, Fs); if (mag > mu * N) { Fl *= mu * N / mag; Fs *= mu * N / mag; }
        } else if (wh.damaged || braking || inDitch) {                // sliding: drags against its motion
          const sp = Math.sqrt(u * u + v * v + 0.0025); Fl = -mu * N * u / sp; Fs = -mu * N * v / sp;
        } else {                                               // rolling: rolling resistance, grips sideways up to mu*N
          Fl = -0.02 * N * Math.tanh(u / 0.1); Fs = -mu * N * Math.tanh(v / 0.15);
          const mag = Math.hypot(Fl, Fs); if (mag > mu * N) { Fl *= mu * N / mag; Fs *= mu * N / mag; }
        }
        applyForce(b, c * Fl - s * Fs, s * Fl + c * Fs, px, py);
      }
      for (const [px, py] of corners(b)) {                     // the bank
        const pen = py - ROAD.bankY; if (pen <= 0) continue;
        const [vx, vy] = pointVel(b, px, py), Fn = Math.max(0, 4e5 * pen + 3e4 * vy);
        applyForce(b, -0.6 * Fn * Math.tanh(vx / 0.2), -Fn, px, py);
      }
    }
    for (const b of bodies) {
      b.vx += b.fx / b.m * dt; b.vy += b.fy / b.m * dt; b.w += b.tq / b.I * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.th += b.w * dt;
    }
    // secondary contacts (scraping along each other's sides, or running into the lorry): rigid contact with friction
    for (const [A, B] of lorry ? [[you, white], [white, lorry], [you, lorry]] : [[you, white]]) {
      const hit = deepestContact(A, B); if (!hit) continue;
      const { nx, ny, px, py, pen } = hit;                         // normal from A towards B
      const [ax, ay] = pointVel(A, px, py), [bx, by] = pointVel(B, px, py), rvx = bx - ax, rvy = by - ay;
      const vn = rvx * nx + rvy * ny;
      const ra = [px - A.x, py - A.y], rb = [px - B.x, py - B.y];
      const kn = 1 / A.m + 1 / B.m + cross(ra[0], ra[1], nx, ny) ** 2 / A.I + cross(rb[0], rb[1], nx, ny) ** 2 / B.I;
      if (vn < 0) {
        const jn = -(1 + 0.1) * vn / kn;
        const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
        const kt = 1 / A.m + 1 / B.m + cross(ra[0], ra[1], tx, ty) ** 2 / A.I + cross(rb[0], rb[1], tx, ty) ** 2 / B.I;
        const jt = Math.max(-0.5 * jn, Math.min(0.5 * jn, -vt / kt));
        const jx = nx * jn + tx * jt, jy = ny * jn + ty * jt;
        impulse(B, jx, jy, px, py); impulse(A, -jx, -jy, px, py);
        if (B !== lorry) secondary += jn;
        else {
          const h = A === white ? lorryHit.white : lorryHit.you; h.kNs += jn / 1000; h.maxKmh = Math.max(h.maxKmh, -vn * 3.6);
          if (A === white) {
            if (h.firstT == null) h.firstT = t;
            const c = Math.cos(white.th), s = Math.sin(white.th), lx = (px - white.x) * c + (py - white.y) * s, ly = -(px - white.x) * s + (py - white.y) * c;
            h.parts[lx > white.xf - 0.5 ? 'front' : lx < white.xr + 0.5 ? 'rear' : ly > 0 ? 'passenger side' : "driver's side"] += jn / 1000;
            // and where on the lorry: distance from its back (m), and which side (right = the side towards the centre line)
            const cl = Math.cos(lorry.th), sl = Math.sin(lorry.th), lxl = (px - lorry.x) * cl + (py - lorry.y) * sl, lyl = -(px - lorry.x) * sl + (py - lorry.y) * cl;
            h.onLorry ??= { fromBack: 0, w: 0, right: 0 }; h.onLorry.fromBack += (lxl - lorry.xr) * jn; h.onLorry.w += jn; if (lyl < 0) h.onLorry.right += jn;
          }
        }
      }
      const corr = Math.max(0, pen - 0.01) * 0.5, wa_ = 1 / A.m, wb_ = 1 / B.m, sum = wa_ + wb_;   // separate them
      A.x -= nx * corr * wa_ / sum; A.y -= ny * corr * wa_ / sum; B.x += nx * corr * wb_ / sum; B.y += ny * corr * wb_ / sum;
    }
    t += dt;
    if (P.record && t - lastRec >= P.record) { lastRec = t; rec(); }
    const still = b => Math.hypot(b.vx, b.vy) < 0.03 && Math.abs(b.w) < 0.03;
    if (t > 0.5 && still(you) && still(white)) break;
  }
  if (P.record) rec();
  const pose = b => ({ x: b.x, y: b.y, th: b.th, maxY: Math.max(...corners(b).map(q => q[1])) });
  return { params: P, t, start, you: pose(you), white: pose(white), track, dvKmh, crush, sliding,
    energyKJ: { before: ke0 / 1000, absorbed: Eloss / 1000 }, secondaryKNs: secondary / 1000,
    masses: { you: you.m, white: white.m, ...(lorry ? { lorry: lorry.m } : {}) },
    ...(lorry ? { lorry: pose(lorry), lorryHit, lorryStartsOverlapping } : {}),
    geom: { you: { xf: you.xf, xr: you.xr, hw: you.hw }, white: { xf: white.xf, xr: white.xr, hw: white.hw },
      ...(lorry ? { lorry: { xf: lorry.xf, xr: lorry.xr, hw: lorry.hw } } : {}) } };
}

// deepest corner of one car inside the other (rigid boxes); normal points from `a` towards `b`
function deepestContact(a, b) {
  let best = null;
  for (const [A, B, sign] of [[a, b, 1], [b, a, -1]]) {
    const c = Math.cos(B.th), s = Math.sin(B.th);
    for (const [px, py] of corners(A)) {
      const lx = (px - B.x) * c + (py - B.y) * s, ly = -(px - B.x) * s + (py - B.y) * c;
      if (lx > B.xf || lx < B.xr || ly > B.hw || ly < -B.hw) continue;
      const d = [[B.xf - lx, 1, 0], [lx - B.xr, -1, 0], [B.hw - ly, 0, 1], [ly + B.hw, 0, -1]].reduce((m, q) => q[0] < m[0] ? q : m);
      const nx = c * d[1] - s * d[2], ny = s * d[1] + c * d[2];          // outward normal of B's nearest side (world)
      if (!best || d[0] > best.pen) best = { pen: d[0], px, py, nx: sign === 1 ? -nx : nx, ny: sign === 1 ? -ny : ny };
    }
  }
  return best;
}

// ---- how well a run matches the scene photo -------------------------------------------------------------------
// From the photo (approximate, no measurements): both cars face Glenealy; your car is a good bit into the ditch, up against
// the bank, nose turned slightly towards the road; the white car is just behind yours (towards Rathdrum), a metre or two
// between them, angled across the continuous centre line: its front over the line, its back still on your side of it;
// your car didn't move far from the impact.
export const TARGET = {
  youHeadingDeg: { want: -7, tol: 15 },
  whiteHeadingDeg: { want: -10, tol: 15 },       // spun round to face Glenealy, nose turned out across the centre line
  whiteBehind: { want: 5.8, tol: 2.0 },          // centre to centre, along your car (m)
  whiteY: { want: 0.7, tol: 0.5 },               // white car's centre from the centre line (m, + = your side): front over the line, back behind it
  youInDitch: { want: ROAD.halfWidth + 0.7, tol: 0.4 },   // your car's left side past the road edge (m): well into the ditch
  youMoved: { want: -2, tol: 3.5 },              // how far your car ended from where it was hit (along the road)
};
const wrapDeg = a => { a = a * 180 / Math.PI; a = ((a + 180) % 360 + 360) % 360 - 180; return a; };
export function score(r) {
  const c = Math.cos(r.you.th), s = Math.sin(r.you.th), dx = r.white.x - r.you.x, dy = r.white.y - r.you.y;
  const m = {
    youHeadingDeg: wrapDeg(r.you.th),
    whiteHeadingDeg: wrapDeg(r.white.th),
    whiteBehind: -(dx * c + dy * s),
    whiteY: r.white.y,
    youInDitch: r.you.maxY,
    youMoved: r.you.x - r.start.you.x,
  };
  const parts = {}; let sum = 0;
  for (const k of Object.keys(TARGET)) {
    let e = (m[k] - TARGET[k].want) / TARGET[k].tol;
    if (k === 'youInDitch' && m[k] > TARGET[k].want) e = 0;   // further into the ditch is fine
    parts[k] = e; sum += e * e;
  }
  return { score: Math.sqrt(sum / Object.keys(TARGET).length), measured: m, parts };
}
