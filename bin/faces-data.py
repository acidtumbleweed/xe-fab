#!/usr/bin/env python3
"""Makes public/data/faces.bin: the head and neck the library's realistic heads are shaped from (library/face.js).

  python3 bin/faces-data.py <a checkout of github.com/makehumancommunity/makehuman>

The mesh and its adjustments ("targets") are MakeHuman's assets, released as CC0 (public domain); none of its program
code (AGPL) is used here. Only the head and neck go in, cut off above the shoulders and closed underneath.

The file: a 4-byte length, a JSON head, then its arrays (little endian): see `put` below and face.js `read`."""
import glob, json, os, re, struct, sys
import numpy as np

SRC = sys.argv[1].rstrip('/') + '/makehuman/data/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'public/data/faces.bin'

points, quads, groups, group = [], [], {}, ''
for line in open(SRC + '3dobjs/base.obj'):
    if line.startswith('v '): points.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): group = line.split()[1]
    elif line.startswith('f '):
        f = [int(x.split('/')[0]) - 1 for x in line.split()[1:]]
        groups.setdefault(group, set()).update(f)
        if group == 'body': quads.append(f)
points, quads = np.array(points), np.array(quads)

# The cut: a slanted plane through the neck, and its one edge.
quads = quads[(points[:, 1] + 0.3 * points[:, 2] > 6.2)[quads].all(1)]
next_, seen = {}, set()
for f in quads:
    for a, b in zip(f, np.roll(f, -1)): seen.add((int(a), int(b)))
for a, b in seen:
    if (b, a) not in seen: assert b not in next_, 'one clean edge'; next_[b] = a # the hole's own way round
loop = [next(iter(next_))]
while next_[loop[-1]] != loop[0]: loop.append(next_[loop[-1]])
assert len(loop) == len(next_) and len(loop) % 2 == 0, 'one clean edge'

# Every point kept is a mean of MakeHuman's: the head's own, two rings that close the neck, its middle, then the eyes.
ids = sorted(set(quads.ravel())); index = {int(v): i for i, v in enumerate(ids)}
means = [[(v, 1)] for v in ids]; down = [0.0] * len(ids); faces = [[index[int(v)] for v in f] for f in quads]
ring, L = [index[v] for v in loop], len(loop)
for share, lower in ((1, 0.12), (0.6, 0.2)):
    start = len(means)
    for v in loop: means.append([(v, share)] + [(u, (1 - share) / L) for u in loop]); down.append(lower)
    new = list(range(start, start + L)); faces += [[ring[i], ring[(i + 1) % L], new[(i + 1) % L], new[i]] for i in range(L)]; ring = new
middle = len(means); means.append([(u, 1 / L) for u in loop]); down.append(0.2)
faces += [[ring[i], ring[i + 1], ring[(i + 2) % L], middle] for i in range(0, L, 2)]
body, at = len(means), {}
def mean(name, vs): at[name] = len(means); means.append([(int(v), 1 / len(vs)) for v in vs]); down.append(0)
rig = json.load(open(SRC + 'rigs/default.mhskel'))
for s, g in (('left eye', 'helper-l-eye'), ('right eye', 'helper-r-eye')):
    vs = sorted(groups[g]); mean(s, vs); mean(s + ' front', [max(vs, key=lambda v: points[v][2])])
mean('neck', rig['joints'][rig['bones']['neck03']['head']])
front = [v for v in ids if abs(points[v][0]) < 0.02]
at['chin'] = index[int(max(front, key=lambda v: 0.6 * points[v][2] - points[v][1]))]
used_edges = {}
for f in faces:
    for a, b in zip(f, f[1:] + f[:1]): used_edges[(a, b)] = used_edges.get((a, b), 0) + 1
assert all(n == 1 and (b, a) in used_edges for (a, b), n in used_edges.items()), 'closed, all facing out'
M = np.zeros((len(means), len(points)), 'f4')
for i, m in enumerate(means):
    for v, w in m: M[i, v] += w
used_ = np.nonzero(M.any(0))[0]; M = M[:, used_] # (only the points of the head: quick)
baked = lambda d: M @ d[used_].astype('f4')

entries, blobs, end = [], [], 0
def put(a):
    global end
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4); start = end; blobs.append(raw); end += len(raw); return start
def target(path):
    d = np.zeros_like(points)
    for line in open(SRC + 'targets/' + path + '.target'):
        if line[0] != '#' and line.strip(): a = line.split(); d[int(a[0])] = [float(x) for x in a[1:4]]
    return d
def add(name, d):
    d = baked(d); used = np.nonzero(np.abs(d).max(1) > 4e-4)[0]
    if not len(used): return
    scale = float(np.abs(d).max() / 32767); e = {'name': name, 'scale': scale, 'n': len(used)}
    if len(used) < 0.8 * len(d): e['ids'] = put(used.astype('<u2'))
    else: used = np.arange(len(d)); e['n'] = len(d)
    e['at'] = put(np.round(d[used] / scale).astype('<i2')); entries.append(e)

base = baked(points); base[:, 1] -= down
head = {'license': 'CC0 1.0: MakeHuman base mesh and targets (makehumancommunity.org)', 'body': body, 'points': len(base), 'quads': len(faces), 'at': at}
# The linings (of the mouth, the nostrils, behind the eyes): points that look at another part of the surface close by.
tris = np.array([t for f in faces for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))])
near = [set() for _ in range(body)]
for f in faces:
    for a, b in zip(f, f[1:] + f[:1]): near[a].add(b); near[b].add(a)
teeth = points[sorted(groups['helper-upper-teeth'] | groups['helper-lower-teeth'])].mean(0)
close = [i for i in range(len(ids)) if np.abs(base[i] - teeth).max() < 0.8]
def seeing(P, far): # (Möller and Trumbore)
    A, B, C = (P[tris[:, i]] for i in range(3)); N = np.zeros((body, 3)); fn = np.cross(B - A, C - A); out = set()
    for i in range(3): np.add.at(N, tris[:, i], fn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; e1, e2 = B - A, C - A
    for i in close:
        o, d = P[i] + N[i] * 1e-3, N[i]; h = np.cross(d, e2); a = (e1 * h).sum(1); ok = np.abs(a) > 1e-12; f = np.where(ok, 1 / np.where(ok, a, 1), 0)
        q = o - A; u = f * (q * h).sum(1); g = np.cross(q, e1); v = f * (g @ d); t = f * (e2 * g).sum(1)
        if (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-3) & (t < far)).any(): out.add(i)
    return out
opened = base + 0.6 * baked(target('expression/units/caucasian/mouth-open'))
def together(some, start):
    out, todo = {start}, [start]
    while todo:
        for n in near[todo.pop()]:
            if n in some and n not in out: out.add(n); todo.append(n)
    return out
seen_ = seeing(base, 0.7) | seeing(opened, 1.3); lining = together(seen_, min(seen_, key=lambda i: np.linalg.norm(base[i] - teeth)))
lining |= set(range(body)) - lining - together(set(range(body)) - lining, at['chin']) # and what it closes off
depth = np.zeros(body, 'u1'); ring_ = {i for i in lining if near[i] - lining}; left, d_ = set(lining), 1
while ring_: # how many points in from the lips
    for i in ring_: depth[i] = d_
    left -= ring_; ring_ = {i for i in left if any(depth[n] == d_ for n in near[i])}; d_ += 1
print('the mouth\'s lining:', len(lining), 'points,', d_ - 1, 'deep; x to', np.abs(base[sorted(lining), 0]).max().round(2))
head['base'] = put(base.astype('<f4')); head['faces'] = put(np.array(faces).astype('<u2')); head['lining'] = put(depth)
for sex in ('female', 'male'):
    for age in ('child', 'young', 'old'):
        for origin in ('african', 'asian', 'caucasian'): add(f'{origin}-{sex}-{age}', target(f'macrodetails/{origin}-{sex}-{age}'))
        for w in ('min', 'average', 'max'): add(f'{sex}-{age}-{w}', target(f'macrodetails/universal-{sex}-{age}-averagemuscle-{w}weight'))
def folder(path, only=None, prefix=''):
    names = sorted(os.path.basename(p)[:-7] for p in glob.glob(SRC + 'targets/' + path + '/*.target'))
    for n in names:
        if (n.startswith('r-') and 'l-' + n[2:] in names) or (only and not re.search(only, n)): continue
        d = target(path + '/' + n)
        if n.startswith('l-') and 'r-' + n[2:] in names: d = d + target(path + '/r-' + n[2:]); n = n[2:]
        add(prefix + n, d)
for f in ('head', 'forehead', 'eyebrows', 'eyes', 'nose', 'mouth', 'ears', 'chin', 'cheek'): folder(f, '^(?!.*-trans-(in|out)$)|eye')
folder('neck', 'double')
folder('expression/units/caucasian', None, 'x-')

head['targets'] = entries
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-(len(text) + 4) % 4)
with open(OUT, 'wb') as f: f.write(struct.pack('<I', len(text)) + text + b''.join(blobs))
print(OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB,', len(entries), 'adjustments,', len(faces), 'faces; chin at', base[at['chin']].round(2), 'neck', base[at['neck']].round(2))
