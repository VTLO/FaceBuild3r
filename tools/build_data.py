#!/usr/bin/env python3
"""Pack the GNM Head v3 weights and samplers into web/data/head_data.js.

usage: build_data.py GNM_HEAD_NPZ GNM_REPO_DIR OUT_JS
"""
import base64, gzip, json, struct, sys
from pathlib import Path
import numpy as np

head_npz, repo, out = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
d = np.load(head_npz, allow_pickle=False)
blocks, chunks, offset = {}, [], 0

def add(name, arr):
    global offset
    arr = np.ascontiguousarray(arr)
    raw = arr.tobytes()
    blocks[name] = {'t': arr.dtype.name, 's': list(arr.shape), 'o': offset}
    pad = (-len(raw)) % 4
    chunks.append(raw + b'\0' * pad)
    offset += len(raw) + pad

def quantize(name, basis, bits):
    """One scale per component, so small expression shapes keep their precision."""
    flat = basis.reshape(len(basis), -1)
    peak = 127 if bits == 8 else 32767
    scale = np.abs(flat).max(axis=1) / peak
    scale[scale == 0] = 1
    q = np.round(flat / scale[:, None]).astype(np.int8 if bits == 8 else np.int16)
    add(name, q)
    add(name + '_scale', scale.astype(np.float32))

add('template', d['template_vertex_positions'].astype(np.float32))
quantize('identity', d['vertex_identity_basis'], 8)
quantize('expression', d['expression_basis'], 8)
quantize('pose', d['pose_correctives_regressor'], 16)
add('joints', d['template_joint_positions'].astype(np.float32))
add('joint_identity', d['joint_identity_basis'].astype(np.float32))
add('parents', d['joint_parent_indices'].astype(np.int32))
add('weights', d['skinning_weights'].astype(np.float32))

names = [str(n) for n in d['vertex_group_names']]
group = lambda n: d['vertex_groups'][names.index(n)] > 0.5
# Cornea shells are dropped so the irises stay visible.
tris = d['triangles']
tris = tris[~group('eye_exteriors')[tris].all(axis=1)]
add('triangles', tris.astype(np.uint16))

colors = np.zeros((len(d['template_vertex_positions']), 3), np.uint8)
colors[:] = (198, 156, 138)
for n, rgb in [('upper_lip', (170, 92, 94)), ('lower_lip', (176, 96, 96)), ('mouth_sock', (112, 46, 52)),
               ('gums', (178, 88, 96)), ('teeth', (226, 218, 200)), ('tongue', (168, 78, 88)),
               ('scleras', (228, 226, 222)), ('irises', (70, 112, 128)), ('pupils', (10, 10, 12))]:
    colors[group(n)] = rgb
add('colors', colors)
# Where hair may grow.
add('skin', (group('skin_exterior') & ~group('ears')).astype(np.uint8))

# Skin detail masks: lips, blush, soft shading (0-255) and the material (0 skin, 1 eye, 2 tooth, 3 mouth).
pos = d['template_vertex_positions']
edges = np.unique(np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), axis=1), axis=0)
def soften(m, n):
    for _ in range(n):
        total, count = m.copy(), np.ones_like(m)
        for i, j in (edges.T, edges.T[::-1]):
            np.add.at(total, i, m[j]); np.add.at(count, i, 1)
        m = total / count
    return m
def either(*ns):
    return np.any([group(n) for n in ns], axis=0).astype(float)
mask = np.zeros((len(pos), 4), np.uint8)
mask[:, 0] = np.clip(soften(either('upper_lip', 'lower_lip'), 1) * 255, 0, 255)
blush = either('left_cheek_region', 'right_cheek_region', 'left_zygomatic_region', 'right_zygomatic_region', 'left_infraorbital_region', 'right_infraorbital_region')
tip = np.exp(-(((pos - (0, .264, .146)) / .013) ** 2).sum(1))
mask[:, 1] = np.clip((soften(blush, 14) + .7 * tip) * 255, 0, 255) * group('skin_exterior')
lid = np.exp(-((pos[:, 1] - .3105) / .0055) ** 2 - ((np.abs(pos[:, 0]) - .032) / .017) ** 2) * (pos[:, 2] > .095)
mask[:, 2] = np.clip(lid * 255, 0, 255) * group('skin_exterior')
for kind, names_ in ((1, ('scleras', 'irises', 'pupils')), (2, ('teeth',)), (3, ('gums', 'tongue', 'mouth_sock'))):
    mask[either(*names_) > 0, 3] = kind
add('mask', mask)

# Eyelash roots: where the lid meets the eyeball, seen from the front.
eye = either('scleras', 'irises', 'pupils') > 0
vi, wt, info = [], [], []
for sx in (1, -1):
    x0, x1, y0, y1, S = .012, .050, .292, .316, 16000
    W, H = int((x1 - x0) * S), int((y1 - y0) * S)
    depth = np.full((H, W), -1e9); tid = np.full((H, W), -1); bary = np.zeros((H, W, 3))
    P = pos.copy(); P[:, 0] *= sx
    near = np.where(((P[tris][:, :, 0] > x0 - .01) & (P[tris][:, :, 0] < x1 + .01) & (P[tris][:, :, 1] > y0 - .01) &
                     (P[tris][:, :, 1] < y1 + .01) & (P[tris][:, :, 2] > .08)).all(1))[0]
    gx, gy = np.meshgrid(x0 + (np.arange(W) + .5) / S, y0 + (np.arange(H) + .5) / S)
    for t in near:
        a_, b_, c_ = P[tris[t]]
        den = (b_[1] - c_[1]) * (a_[0] - c_[0]) + (c_[0] - b_[0]) * (a_[1] - c_[1])
        if abs(den) < 1e-12: continue
        l0 = ((b_[1] - c_[1]) * (gx - c_[0]) + (c_[0] - b_[0]) * (gy - c_[1])) / den
        l1 = ((c_[1] - a_[1]) * (gx - c_[0]) + (a_[0] - c_[0]) * (gy - c_[1])) / den
        l2 = 1 - l0 - l1
        z = l0 * a_[2] + l1 * b_[2] + l2 * c_[2]
        hit = (l0 >= -1e-6) & (l1 >= -1e-6) & (l2 >= -1e-6) & (z > depth)
        depth[hit] = z[hit]; tid[hit] = t; bary[hit] = np.stack([l0, l1, l2], -1)[hit]
    ball = (tid >= 0) & eye[tris[np.maximum(tid, 0)]].all(-1)
    cols = np.where(ball.sum(0) > 8)[0]
    for upper, count in ((1, 46), (-1, 24)):
        for u in np.linspace(.04, .96, count):
            col = cols[int(u * (len(cols) - 1))]
            rows = np.where(ball[:, col])[0]
            row = rows.max() + 3 if upper > 0 else rows.min() - 3
            t = tid[row, col]
            if t < 0: continue
            vi.append(tris[t]); wt.append(bary[row, col]); info.append((upper, u))
add('lash_vi', np.array(vi, np.uint16))
add('lash_w', np.array(wt, np.float32))
add('lash_info', np.array(info, np.float32))
print('eyelash roots', len(vi))

samplers = {}
for kind in ('identity', 'expression'):
    m = np.load(repo / f'gnm/shape/data/semantic_sampler/{kind}_decoder_model.npz', allow_pickle=False)
    acts = [str(a.decode() if isinstance(a, bytes) else a) for a in m['activations']]
    for i in range(len(acts)):
        add(f'{kind}_k{i}', m[f'kernel_{i}'].astype(np.float32))
        add(f'{kind}_b{i}', m[f'bias_{i}'].astype(np.float32))
    samplers[kind] = {'latent': int(m['latent_dim']), 'cond': int(m['condition_dim']), 'activations': acts}

header = json.dumps({'blocks': blocks, 'samplers': samplers,
                     'expressionNames': [str(n) for n in d['expression_names']]}).encode()
header += b' ' * ((-len(header)) % 4)
payload = struct.pack('<I', len(header)) + header + b''.join(chunks)
packed = gzip.compress(payload, 9, mtime=0)
out.write_text('window.HEAD_DATA_GZ="' + base64.b64encode(packed).decode() + '";\n')
print(f'raw {len(payload)/1e6:.1f} MB, gzip {len(packed)/1e6:.1f} MB, js {out.stat().st_size/1e6:.1f} MB')
