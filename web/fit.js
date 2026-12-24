/* Fits the head model to face landmarks from one or more photos, and takes colours from them. */
(function (g) {
  'use strict';
  const NB = 150;                       // identity components solved
  const PER_REGION = 6;                 // expression components per region (nuisance, discarded)
  const OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
  const NOSE_TIP = 1;

  function solve(A, b, n) { // Cholesky, A symmetric positive definite (modified in place)
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < j; k++) for (let i = j; i < n; i++) A[i*n+j] -= A[i*n+k] * A[j*n+k];
      const d = Math.sqrt(Math.max(A[j*n+j], 1e-12));
      for (let i = j; i < n; i++) A[i*n+j] /= d;
    }
    const x = Float64Array.from(b);
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= A[i*n+k] * x[k]; x[i] /= A[i*n+i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= A[k*n+i] * x[k]; x[i] /= A[i*n+i]; }
    return x;
  }
  function rodrigues(x, y, z) {
    const a = Math.hypot(x, y, z);
    if (a < 1e-12) return [1,0,0, 0,1,0, 0,0,1];
    x /= a; y /= a; z /= a;
    const s = Math.sin(a), c = Math.cos(a), t = 1 - c;
    return [t*x*x+c, t*x*y-s*z, t*x*z+s*y, t*x*y+s*z, t*y*y+c, t*y*z-s*x, t*x*z-s*y, t*y*z+s*x, t*z*z+c];
  }
  const mul = (a, b) => [0,1,2,3,4,5,6,7,8].map(i => { const r = (i/3)|0, c = i%3; return a[3*r]*b[c] + a[3*r+1]*b[3+c] + a[3*r+2]*b[6+c]; });
  const toCam = (p, x, y, z) => [p.R[0]*x + p.R[1]*y + p.R[2]*z + p.t[0], p.R[3]*x + p.R[4]*y + p.R[5]*z + p.t[1], p.R[6]*x + p.R[7]*y + p.R[8]*z + p.t[2]];

  /* Levenberg-Marquardt on the 6 pose parameters. */
  function refinePose(pose, pts, obs, w, view, rounds) {
    const n = obs.length;
    const residuals = p => {
      const r = new Float64Array(n * 2);
      for (let i = 0; i < n; i++) {
        const c = toCam(p, pts[3*i], pts[3*i+1], pts[3*i+2]);
        r[2*i] = w[i] * (view.f * c[0] / c[2] + view.cx - obs[i][0]);
        r[2*i+1] = w[i] * (view.f * c[1] / c[2] + view.cy - obs[i][1]);
      }
      return r;
    };
    const nudge = (p, d) => ({ R: mul(rodrigues(d[0], d[1], d[2]), p.R), t: [p.t[0] + d[3], p.t[1] + d[4], p.t[2] + d[5]] });
    const cost = r => r.reduce((s, v) => s + v * v, 0);
    let damp = 1e-3, r = residuals(pose), e = cost(r);
    for (let it = 0; it < rounds; it++) {
      const J = [];
      for (let k = 0; k < 6; k++) {
        const d = [0,0,0,0,0,0]; d[k] = 1e-5;
        const q = residuals(nudge(pose, d));
        J.push(q.map((v, i) => (v - r[i]) / 1e-5));
      }
      const A = new Float64Array(36), b = new Float64Array(6);
      for (let a = 0; a < 6; a++) {
        for (let c = 0; c < 6; c++) { let s = 0; for (let i = 0; i < r.length; i++) s += J[a][i] * J[c][i]; A[a*6+c] = s; }
        let s = 0; for (let i = 0; i < r.length; i++) s -= J[a][i] * r[i]; b[a] = s;
        A[a*6+a] *= 1 + damp;
      }
      const next = nudge(pose, solve(A, b, 6)), rn = residuals(next), en = cost(rn);
      if (en < e) { pose = next; r = rn; e = en; damp *= 0.3; } else damp *= 8;
    }
    return pose;
  }

  /* views: [{width, height, landmarks:[{x,y}] normalised, image?:{data,width,height}}] */
  function fit(head, map, views) {
    const names = head.header.expressionNames, seen = {}, ex = [];
    names.forEach((n, i) => {
      const region = n.replace(/_\d+$/, '');
      if (!/tongue|pupil/.test(region) && (seen[region] = (seen[region] || 0) + 1) <= PER_REGION) ex.push(i);
    });
    const ids = [], baseWeight = [];
    const oval = new Set(OVAL);
    map.v.forEach((v, i) => {
      if (v < 0) return;
      ids.push(i);
      // Jaw outline is a silhouette, not a fixed point on the skin: trust it less.
      baseWeight.push((oval.has(i) ? 0.35 : 1) / (1 + map.spread[i] / 8));
    });
    const M = ids.length, V = head.V, a = head.a;
    const X0 = new Float64Array(M * 3);
    const basis = (name, comps) => comps.map(c => {
      const out = new Float64Array(M * 3), s = a[name + '_scale'][c], off = c * V * 3;
      ids.forEach((id, k) => { for (let d = 0; d < 3; d++) out[3*k+d] = s * a[name][off + 3*map.v[id] + d]; });
      return out;
    });
    ids.forEach((id, k) => { for (let d = 0; d < 3; d++) X0[3*k+d] = a.template[3*map.v[id]+d] + map.offset[3*id+d]; });
    const B = basis('identity', [...Array(NB).keys()]), E = basis('expression', ex), NE = E.length;
    // The tracker only follows part of a real shape change: model that for identity.
    for (const column of B) ids.forEach((id, k) => { for (let d = 0; d < 3; d++) column[3*k+d] *= map.gain[id]; });

    const list = views.map(view => {
      const obs = ids.map(i => [view.landmarks[i].x * view.width, view.landmarks[i].y * view.height]);
      const xs = obs.map(o => o[0]), ys = obs.map(o => o[1]);
      const size = Math.max(...xs) - Math.min(...xs);
      const cam = { f: 1.2 * Math.max(view.width, view.height), cx: view.width / 2, cy: view.height / 2 };
      const z = cam.f * 0.15 / size;
      const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
      // Head y is up and z is forward; the camera has y down and z away.
      const tip = view.landmarks[NOSE_TIP].x * view.width;
      const yaw = Math.max(-0.7, Math.min(0.7, (tip - mx) / size * 1.6));
      const R = mul(rodrigues(0, -yaw, 0), [1,0,0, 0,-1,0, 0,0,-1]);
      const centre = [0, 0.245, 0.06];
      const pose = { R, t: [(mx - cam.cx) * z / cam.f, (my - cam.cy) * z / cam.f, z] };
      const c = toCam({ R, t: [0,0,0] }, ...centre);
      pose.t = [pose.t[0] - c[0], pose.t[1] - c[1], pose.t[2] - c[2]];
      return { cam, obs, size, pose, expr: new Float64Array(NE), w: Float64Array.from(baseWeight) };
    });

    const beta = new Float64Array(NB), N = NB + NE * list.length;
    const shape = view => {
      const p = Float64Array.from(X0);
      for (let c = 0; c < NB; c++) if (beta[c]) for (let i = 0; i < p.length; i++) p[i] += beta[c] * B[c][i];
      for (let c = 0; c < NE; c++) if (view.expr[c]) for (let i = 0; i < p.length; i++) p[i] += view.expr[c] * E[c][i];
      return p;
    };
    const SIGMA = 0.012; // expected landmark noise, as a fraction of face width
    for (let round = 0; round < 8; round++) {
      for (const view of list) view.pose = refinePose(view.pose, shape(view), view.obs, view.w, view.cam, round ? 6 : 25);
      const A = new Float64Array(N * N), b = new Float64Array(N);
      list.forEach((view, vi) => {
        const { R, t } = view.pose, { f, cx, cy } = view.cam, pts = shape(view);
        const cols = [...Array(NB).keys(), ...Array.from({ length: NE }, (_, e) => NB + vi * NE + e)];
        const row = new Float64Array(NB + NE);
        for (let i = 0; i < M; i++) {
          const Z = toCam(view.pose, pts[3*i], pts[3*i+1], pts[3*i+2])[2];
          for (let axis = 0; axis < 2; axis++) {
            const du = view.obs[i][axis] - (axis ? cy : cx);
            const k = view.w[i] / (Z * view.size * SIGMA);
            const g0 = (f * R[3*axis] - du * R[6]) * k, g1 = (f * R[3*axis+1] - du * R[7]) * k, g2 = (f * R[3*axis+2] - du * R[8]) * k;
            for (let c = 0; c < NB; c++) row[c] = g0*B[c][3*i] + g1*B[c][3*i+1] + g2*B[c][3*i+2];
            for (let c = 0; c < NE; c++) row[NB+c] = g0*E[c][3*i] + g1*E[c][3*i+1] + g2*E[c][3*i+2];
            const rhs = -(g0*X0[3*i] + g1*X0[3*i+1] + g2*X0[3*i+2] + (f * t[axis] - du * t[2]) * k);
            for (let p = 0; p < row.length; p++) {
              const rp = row[p]; if (!rp) continue;
              const cp = cols[p];
              b[cp] += rp * rhs;
              for (let q = 0; q <= p; q++) A[cp*N + cols[q]] += rp * row[q];
            }
          }
        }
      });
      // Priors: identity is unit normal, expressions should stay close to neutral.
      for (let c = 0; c < N; c++) A[c*N+c] += c < NB ? 1.5 : 6;
      const x = solve(A, b, N);
      beta.set(x.subarray(0, NB));
      list.forEach((view, vi) => view.expr.set(x.subarray(NB + vi * NE, NB + (vi + 1) * NE)));
      // Down-weight outliers.
      for (const view of list) {
        const pts = shape(view);
        for (let i = 0; i < M; i++) {
          const c = toCam(view.pose, pts[3*i], pts[3*i+1], pts[3*i+2]);
          const d = Math.hypot(view.cam.f * c[0] / c[2] + view.cam.cx - view.obs[i][0],
            view.cam.f * c[1] / c[2] + view.cam.cy - view.obs[i][1]) / view.size;
          view.w[i] = baseWeight[i] * Math.min(1, 0.025 / Math.max(d, 1e-6));
        }
      }
    }
    let err = 0;
    for (const view of list) {
      const pts = shape(view);
      for (let i = 0; i < M; i++) {
        const c = toCam(view.pose, pts[3*i], pts[3*i+1], pts[3*i+2]);
        err += Math.hypot(view.cam.f * c[0] / c[2] + view.cam.cx - view.obs[i][0],
          view.cam.f * c[1] / c[2] + view.cam.cy - view.obs[i][1]) / view.size;
      }
    }
    const identity = new Float32Array(head.I);
    identity.set(beta);
    return { identity, views: list.map(v => ({ pose: v.pose, cam: v.cam,
      expression: (() => { const e = new Float32Array(head.E); ex.forEach((c, k) => e[c] = v.expr[k]); return e; })() })),
      error: err / (M * list.length) };
  }

  /* ---------- colours from the photos ---------- */
  function insidePolygon(x, y, poly) {
    let inside = false, near = 1e9;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
      const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      near = Math.min(near, Math.hypot(x - ax - k * dx, y - ay - k * dy));
    }
    return inside ? near : -near;
  }
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* Returns vertex colours, plus texture coordinates and blend weights for the first (front) view.
     `crop` is the square of the front photo that becomes the texture, in pixels. */
  function paint(head, result, views) {
    const V = head.V, base = head.colors;
    const sum = new Float32Array(V * 3), total = new Float32Array(V);
    const uv = new Float32Array(V * 2), sharp = new Float32Array(V);
    let crop = null;
    // Teeth, gums, tongue and mouth keep the model's colours.
    const keep = i => { const r = base[3*i], g_ = base[3*i+1], b = base[3*i+2];
      return (r === 112 && g_ === 46) || (r === 178 && g_ === 88) || (r === 226 && g_ === 218) || (r === 168 && g_ === 78); };
    views.forEach((view, vi) => {
      const { pose, cam, expression } = result.views[vi];
      head.identity.set(result.identity); head.expression.set(expression); head.rotations.fill(0);
      const verts = head.evaluate(), normals = head.normals(verts);
      const img = view.image, P = new Float32Array(V * 3), near = new Map(), CELL = 4;
      for (let i = 0; i < V; i++) {
        const c = toCam(pose, verts[3*i], verts[3*i+1], verts[3*i+2]);
        P[3*i] = cam.f * c[0] / c[2] + cam.cx; P[3*i+1] = cam.f * c[1] / c[2] + cam.cy; P[3*i+2] = c[2];
        const key = ((P[3*i] / CELL) | 0) * 100000 + ((P[3*i+1] / CELL) | 0);
        if (!(near.get(key) <= c[2])) near.set(key, c[2]);
      }
      const poly = OVAL.map(i => [view.landmarks[i].x * view.width, view.landmarks[i].y * view.height]);
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      const width = Math.max(...xs) - Math.min(...xs);
      if (vi === 0) {
        const side = Math.max(width, Math.max(...ys) - Math.min(...ys)) * 1.25;
        crop = { x: (Math.max(...xs) + Math.min(...xs) - side) / 2, y: (Math.max(...ys) + Math.min(...ys) - side) / 2, side };
      }
      for (let i = 0; i < V; i++) {
        const x = P[3*i], y = P[3*i+1];
        if (vi === 0) { uv[2*i] = (x - crop.x) / crop.side; uv[2*i+1] = (y - crop.y) / crop.side; }
        if (keep(i) || x < 0 || y < 0 || x >= img.width - 1 || y >= img.height - 1) continue;
        const c = toCam(pose, verts[3*i], verts[3*i+1], verts[3*i+2]);
        const n = toCam({ R: pose.R, t: [0,0,0] }, normals[3*i], normals[3*i+1], normals[3*i+2]);
        const facing = -(n[0]*c[0] + n[1]*c[1] + n[2]*c[2]) / Math.hypot(...c);
        if (facing < 0.15) continue;
        if (c[2] > near.get(((x / CELL) | 0) * 100000 + ((y / CELL) | 0)) + 0.012) continue;
        const inside = smooth(-0.01, 0.07, insidePolygon(x, y, poly) / width);
        if (!inside) continue;
        const w = inside * facing ** 4;
        const o = 4 * (Math.round(y) * img.width + Math.round(x));
        for (let d = 0; d < 3; d++) sum[3*i+d] += w * img.data[o+d];
        total[i] += w;
        if (vi === 0) sharp[i] = inside * smooth(0.45, 0.8, facing);
      }
    });
    // Average skin colour, from well-seen skin-coloured vertices.
    const skin = [0, 0, 0]; let n = 0;
    const isSkin = i => base[3*i] === 198 && base[3*i+1] === 156;
    for (const channel of [0, 1, 2]) {
      const vals = [];
      for (let i = 0; i < V; i++) if (isSkin(i) && total[i] > 0.3) vals.push(sum[3*i+channel] / total[i]);
      vals.sort((p, q) => p - q);
      skin[channel] = vals.length ? vals[vals.length >> 1] : base[channel];
      n = vals.length;
    }
    const colors = new Uint8Array(V * 3), lips = i => base[3*i] === 170 || base[3*i] === 176;
    for (let i = 0; i < V; i++) {
      const k = smooth(0.02, 0.4, total[i]);
      for (let d = 0; d < 3; d++) {
        const rest = keep(i) || !(isSkin(i) || lips(i)) ? base[3*i+d] : skin[d] * (lips(i) ? [0.95, 0.72, 0.75][d] : 1);
        colors[3*i+d] = total[i] ? k * sum[3*i+d] / total[i] + (1 - k) * rest : rest;
      }
    }
    head.expression.fill(0);
    return { colors, uv, sharp, crop, skinSamples: n };
  }

  g.FaceFit = { fit, paint };
})(window);
