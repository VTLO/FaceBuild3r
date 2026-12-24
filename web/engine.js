/* FaceBuild3r engine: GNM Head v3 evaluation in plain JavaScript (no dependencies).
   Same formula as Google's gnm_numpy: bases -> pose correctives -> linear blend skinning. */
(function (g) {
  'use strict';
  const TYPES = { float32: Float32Array, int32: Int32Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array, int16: Int16Array };

  function parse(buffer) {
    const n = new DataView(buffer).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
    const arrays = {};
    for (const [name, b] of Object.entries(header.blocks)) {
      arrays[name] = new TYPES[b.t](buffer, 4 + n + b.o, b.s.reduce((a, c) => a * c, 1));
    }
    return { header, a: arrays };
  }

  async function inflate(b64) {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }

  class Head {
    constructor(buffer) {
      const { header, a } = parse(buffer);
      this.header = header; this.a = a;
      this.V = a.template.length / 3;
      this.J = a.parents.length;
      this.I = a.identity_scale.length;
      this.E = a.expression_scale.length;
      this.triangles = a.triangles;
      this.colors = a.colors;
      this.identity = new Float32Array(this.I);
      this.expression = new Float32Array(this.E);
      this.rotations = new Float32Array(this.J * 3);
      // Cached bind-pose shape, updated only for the coefficients that changed.
      this.bind = Float32Array.from(a.template);
      this.appliedI = new Float32Array(this.I);
      this.appliedE = new Float32Array(this.E);
      this.out = new Float32Array(this.V * 3);
      this.work = new Float32Array(this.V * 3);
    }

    _updateBind() {
      const n = this.V * 3, bind = this.bind;
      for (const [coef, applied, basis, scale] of [
        [this.identity, this.appliedI, this.a.identity, this.a.identity_scale],
        [this.expression, this.appliedE, this.a.expression, this.a.expression_scale]]) {
        for (let c = 0; c < coef.length; c++) {
          const delta = coef[c] - applied[c];
          if (delta === 0) continue;
          const w = delta * scale[c], off = c * n;
          for (let i = 0; i < n; i++) bind[i] += w * basis[off + i];
          applied[c] = coef[c];
        }
      }
    }

    /* Drops accumulated float drift. */
    rebuild() {
      this.bind.set(this.a.template);
      this.appliedI.fill(0); this.appliedE.fill(0);
    }

    jointPositions() {
      const out = Float32Array.from(this.a.joints), b = this.a.joint_identity;
      for (let c = 0; c < this.I; c++) {
        const w = this.identity[c];
        if (w) for (let k = 0; k < this.J * 3; k++) out[k] += w * b[c * this.J * 3 + k];
      }
      return out;
    }

    /* Vertex offsets of one expression vector, for cheap animation blending. */
    expressionDelta(expr) {
      const n = this.V * 3, out = new Float32Array(n);
      for (let c = 0; c < this.E; c++) {
        if (!expr[c]) continue;
        const w = expr[c] * this.a.expression_scale[c], off = c * n;
        for (let i = 0; i < n; i++) out[i] += w * this.a.expression[off + i];
      }
      return out;
    }

    /* layers: optional [[vertexOffsets, weight], ...] added before posing. */
    evaluate(layers) {
      this._updateBind();
      const { V, J, out, work, rotations } = this, n = V * 3;
      const R = [];
      for (let j = 0; j < J; j++) R.push(rodrigues(rotations[3 * j], rotations[3 * j + 1], rotations[3 * j + 2]));

      work.set(this.bind);
      if (layers) for (const [delta, w] of layers) if (w) for (let i = 0; i < n; i++) work[i] += w * delta[i];
      const pose = this.a.pose, ps = this.a.pose_scale;
      for (let j = 0; j < J; j++) for (let k = 0; k < 9; k++) {
        const f = R[j][k] - (k % 4 === 0 ? 1 : 0);
        if (Math.abs(f) < 1e-7) continue;
        const row = j * 9 + k, w = f * ps[row], off = row * n;
        for (let i = 0; i < n; i++) work[i] += w * pose[off + i];
      }

      // Forward kinematics, world-aligned joint rotations.
      const joints = this.jointPositions(), world = [], shift = [];
      for (let j = 0; j < J; j++) {
        const p = this.a.parents[j];
        let rot, pos;
        if (p < 0 || j === 0) { rot = R[j]; pos = [joints[0], joints[1], joints[2]]; }
        else {
          const local = [joints[3*j] - joints[3*p], joints[3*j+1] - joints[3*p+1], joints[3*j+2] - joints[3*p+2]];
          rot = mul(world[p].rot, R[j]);
          const t = apply(world[p].rot, local);
          pos = [t[0] + world[p].pos[0], t[1] + world[p].pos[1], t[2] + world[p].pos[2]];
        }
        world.push({ rot, pos });
        const d = apply(rot, [joints[3*j], joints[3*j+1], joints[3*j+2]]);
        shift.push([pos[0] - d[0], pos[1] - d[1], pos[2] - d[2]]);
      }

      this.headRot = world[1].rot;            // row-major; hair turns with the skull

      const W = this.a.weights;
      for (let v = 0; v < V; v++) {
        const x = work[3*v], y = work[3*v+1], z = work[3*v+2];
        let ox = 0, oy = 0, oz = 0;
        for (let j = 0; j < J; j++) {
          const w = W[j * V + v];
          if (!w) continue;
          const m = world[j].rot, t = shift[j];
          ox += w * (m[0]*x + m[1]*y + m[2]*z + t[0]);
          oy += w * (m[3]*x + m[4]*y + m[5]*z + t[1]);
          oz += w * (m[6]*x + m[7]*y + m[8]*z + t[2]);
        }
        out[3*v] = ox; out[3*v+1] = oy; out[3*v+2] = oz;
      }
      return out;
    }

    normals(verts) {
      const n = new Float32Array(this.V * 3), t = this.triangles;
      for (let i = 0; i < t.length; i += 3) {
        const a = 3*t[i], b = 3*t[i+1], c = 3*t[i+2];
        const ux = verts[b]-verts[a], uy = verts[b+1]-verts[a+1], uz = verts[b+2]-verts[a+2];
        const vx = verts[c]-verts[a], vy = verts[c+1]-verts[a+1], vz = verts[c+2]-verts[a+2];
        const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
        for (const k of [a, b, c]) { n[k] += nx; n[k+1] += ny; n[k+2] += nz; }
      }
      for (let i = 0; i < n.length; i += 3) {
        const l = Math.hypot(n[i], n[i+1], n[i+2]) || 1;
        n[i] /= l; n[i+1] /= l; n[i+2] /= l;
      }
      return n;
    }

    /* Conditional VAE decoder: latent + class weights -> coefficients. */
    decode(kind, latent, condition) {
      const s = this.header.samplers[kind];
      let x = Float32Array.from([...latent, ...condition]);
      for (let l = 0; l < s.activations.length; l++) {
        const k = this.a[`${kind}_k${l}`], b = this.a[`${kind}_b${l}`];
        const y = Float32Array.from(b), cols = b.length;
        for (let i = 0; i < x.length; i++) {
          if (!x[i]) continue;
          for (let j = 0; j < cols; j++) y[j] += x[i] * k[i * cols + j];
        }
        if (s.activations[l] === 'relu') for (let j = 0; j < cols; j++) if (y[j] < 0) y[j] = 0;
        x = y;
      }
      return x;
    }
  }

  function rodrigues(x, y, z) {
    const a = Math.hypot(x, y, z);
    if (a < 1e-8) return [1,0,0, 0,1,0, 0,0,1];
    x /= a; y /= a; z /= a;
    const s = Math.sin(a), c = Math.cos(a), t = 1 - c;
    return [t*x*x+c, t*x*y-s*z, t*x*z+s*y, t*x*y+s*z, t*y*y+c, t*y*z-s*x, t*x*z-s*y, t*y*z+s*x, t*z*z+c];
  }
  const mul = (a, b) => [0,1,2,3,4,5,6,7,8].map(i => { const r = (i/3)|0, c = i%3; return a[3*r]*b[c] + a[3*r+1]*b[3+c] + a[3*r+2]*b[6+c]; });
  const apply = (m, v) => [m[0]*v[0]+m[1]*v[1]+m[2]*v[2], m[3]*v[0]+m[4]*v[1]+m[5]*v[2], m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];

  g.FaceBuild3rEngine = { Head, inflate };
  if (typeof module !== 'undefined') module.exports = g.FaceBuild3rEngine;
})(typeof window !== 'undefined' ? window : globalThis);
