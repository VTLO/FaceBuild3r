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
