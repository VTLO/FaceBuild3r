#!/usr/bin/env python3
"""Check the JavaScript engine against a NumPy reference on random parameters.

usage: verify.py GNM_HEAD_NPZ   (run from the repository root; needs node)
"""
import json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np

d = np.load(sys.argv[1], allow_pickle=False)
rng = np.random.default_rng(3)
ident = np.zeros(253); ident[:60] = rng.normal(size=60)
expr = np.zeros(383); expr[rng.choice(383, 60, replace=False)] = rng.normal(size=60) * .6
rot = rng.uniform(-.35, .35, (4, 3))

def rodrigues(v):
    a = np.linalg.norm(v); x, y, z = v / a
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K

R = np.stack([rodrigues(r) for r in rot])
verts = d['template_vertex_positions'] + np.einsum('i,ivc->vc', ident, d['vertex_identity_basis']) \
    + np.einsum('e,evc->vc', expr, d['expression_basis'])
joints = d['template_joint_positions'] + np.einsum('i,ijc->jc', ident, d['joint_identity_basis'])
verts = verts + ((R - np.eye(3)).reshape(36) @ d['pose_correctives_regressor']).reshape(-1, 3)
par, world_r, world_t = d['joint_parent_indices'], [], []
for j in range(4):
    if j == 0:
        world_r.append(R[0]); world_t.append(joints[0])
    else:
        p = par[j]
        world_r.append(world_r[p] @ R[j]); world_t.append(world_r[p] @ (joints[j] - joints[p]) + world_t[p])
ref = sum(d['skinning_weights'][j][:, None] * (verts @ world_r[j].T + world_t[j] - world_r[j] @ joints[j]) for j in range(4))

js = """
const fs=require('fs'),zlib=require('zlib'),E=require(process.cwd()+'/web/engine.js');
const src=fs.readFileSync('web/data/h3ad3r_data.js','utf8');
const b=zlib.gunzipSync(Buffer.from(src.slice(src.indexOf('"')+1,src.lastIndexOf('"')),'base64'));
const h=new E.Head(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
const p=JSON.parse(fs.readFileSync(process.argv[1]));
h.identity.set(p.identity);h.expression.set(p.expression);h.rotations.set(p.rotations);
fs.writeFileSync(process.argv[2],Buffer.from(h.evaluate().buffer));
"""
with tempfile.TemporaryDirectory() as tmp:
    p, o = Path(tmp, 'p.json'), Path(tmp, 'o.bin')
    p.write_text(json.dumps({'identity': ident.tolist(), 'expression': expr.tolist(), 'rotations': rot.ravel().tolist()}))
    subprocess.run(['node', '-e', js, str(p), str(o)], check=True)
    got = np.fromfile(o, np.float32).reshape(-1, 3)
err = np.linalg.norm(got - ref, axis=1) * 1000
print(f'vertex error vs NumPy: mean {err.mean():.4f} mm, max {err.max():.4f} mm')
sys.exit(0 if err.max() < 0.5 else 1)
