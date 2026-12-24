#!/usr/bin/env python3
"""Design the showcase face: reshape an average adult female sample and solve for identity coefficients.

usage: sculpt_muse.py GNM_HEAD_NPZ AVERAGE_JSON OUT_JS
An original face — it is not modelled on any person.
"""
import json, sys
import numpy as np

d = np.load(sys.argv[1], allow_pickle=False)
base = np.array(json.load(open(sys.argv[2])))
T = d['template_vertex_positions'].astype(np.float64)
names = [str(n) for n in d['identity_names']] if 'identity_names' in d else None
B = d['vertex_identity_basis'].reshape(len(base), -1).astype(np.float64)
P = T + (base @ B).reshape(T.shape)
x, y, z = T.T
g = lambda v, c, s: np.exp(-((v - c) / s) ** 2)
Q = P.copy()
front = 1 / (1 + np.exp(-(z - .04) / .012))
# jaw and chin: a defined V, with the flat cheek of an adult face
Q[:, 0] -= P[:, 0] * .17 * g(y, .212, .032) * front
Q[:, 0] -= P[:, 0] * .11 * g(y, .184, .024) * front
hollow = g(y, .238, .020) * g(np.abs(x), .045, .016) * (z > .07)
Q[:, 2] -= .0028 * hollow
Q[:, 0] -= np.sign(x) * .0018 * hollow
# whole face a touch narrower, forehead lower
Q[:, 0] -= P[:, 0] * .035 * g(y, .28, .075) * front
Q[:, 1] -= .0045 * g(y, .385, .04) * (z > .02)
# slimmer neck
Q[:, 0] -= P[:, 0] * .14 * g(y, .148, .042)
Q[:, 2] -= (P[:, 2] - .01) * .08 * g(y, .152, .032)
# smaller, slightly lifted nose
nose = g(x, 0, .018) * g(y, .266, .018) * (z > .1)
Q[:, 0] -= P[:, 0] * .17 * nose
Q[:, 2] -= .0024 * g(x, 0, .014) * g(y, .266, .013) * (z > .12)
Q[:, 1] += .0016 * g(x, 0, .014) * g(y, .262, .011) * (z > .12)
# a little larger eyes
for sx in (1, -1):
    c = np.array([sx * .0309, .3035, .099])
    w = np.exp(-(np.linalg.norm(T - c, axis=1) / .021) ** 4)
    centre = P[w > .9].mean(0)
    Q += (P - centre) * (.055 * w)[:, None]
# fuller lips, shorter lower face
lips = g(x, 0, .024) * g(y, .232, .013) * (z > .09)
Q[:, 1] += (P[:, 1] - .2325) * .14 * lips
Q[:, 2] += .0011 * lips
Q[:, 1] += .0028 * g(y, .19, .028) * front
# cheekbones and brows
Q[:, 0] += np.sign(x) * .0012 * g(y, .283, .016) * g(np.abs(x), .055, .018) * front
Q[:, 1] += .0012 * g(y, .322, .009) * g(np.abs(x), .034, .022) * (z > .09)

target = (Q - T).ravel()
weight = np.repeat(np.where((z > .06) & (y > .17) & (y < .36), 3.0, 1.0), 3)
A = (B * weight).T
prior = 2e-5
coef = np.linalg.solve(A.T @ A + prior * np.eye(len(base)), A.T @ (target * weight) + prior * base)
fit = T + (coef @ B).reshape(T.shape)
print('fit error mm', round(float(np.linalg.norm(fit - Q, axis=1).mean() * 1000), 3), 'largest coefficient', round(float(np.abs(coef).max()), 2))
open(sys.argv[3], 'w').write('/* The showcase face, made by tools/sculpt_muse.py. An original face, not a real person. */\n'
                             'window.MUSE_IDENTITY = ' + json.dumps([round(float(v), 4) for v in coef]) + ';\n')
