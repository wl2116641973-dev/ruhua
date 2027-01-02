"""Bake periodic material fields and a twig coverage mask. No source images or network."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image

out = Path(__file__).resolve().parents[1] / 'public' / 'textures'
rand = np.random.default_rng(1899)
N = 512
y, x = np.mgrid[:N, :N] / N
tau = 2*np.pi


def noise(w, h=None, u=x, v=y):
    return map_coordinates(rand.normal(size=(h or w, w)), [v*(h or w), u*w], mode='grid-wrap')


def bake(name, height, tint, rough):
    # Tangent normal XY, local value, perceptual roughness. Linear data.
    dx, dy = [np.roll(height, 1, i)-np.roll(height, -1, i) for i in [1, 0]]
    scale = .5 / np.sqrt(1+dx*dx+dy*dy)
    data = np.stack([.5+dx*scale, .5-dy*scale, tint, rough], axis=-1)
    Image.fromarray(np.uint8(255*np.clip(data, 0, 1))).save(out / f'garden-{name}.png')


warp = .017*noise(3, 5)+.003*noise(9, 22)
for u, v, r in [(.15, .21, .035), (.73, .6, .052), (.48, .82, .029)]:
    radius = ((x-u)*.57)**2+(y-v)**2
    warp += .74*(v-y)*np.exp(-radius/r**2)
ring = y+warp
fibres = noise(9, 174, x, ring)+.48*noise(35, 301, x, ring)
growth = np.sin(tau*ring*28+.92*noise(3, 8))
cracks = np.maximum(0, noise(9, 167, x, ring)-1.38)
wet = noise(5, 12)*.17+noise(24, 46)*.05
bake('cedar', .15*fibres+.08*growth-.54*cracks, .52+.076*fibres+.08*growth-.21*cracks+wet*.34,
     .53+.09*fibres+.15*cracks+wet)
u = x+.038*noise(6, 3)+.009*noise(23, 7)
ridges = noise(32, 6, u)+.53*noise(80, 17, u)+.24*noise(167, 29, u)
fissures = np.maximum(.02, -ridges-.51)
flakes = noise(63, 47)+.66*noise(119, 98)+.28*noise(252)
bake('bark', .34*ridges+.12*flakes-.84*fissures, .55+.096*ridges+.054*flakes-.21*fissures,
     .72+.11*noise(13, 8)+.07*flakes)
plaster = noise(6)+.69*noise(13)+.41*noise(31)+.28*noise(72)
pits = np.maximum(0, flakes-1.65)
bake('mineral', .51*plaster+.14*flakes-.19*pits, .5+.095*plaster+.049*flakes-.1*pits,
     .68+.12*noise(9)+.051*flakes)

# Project a deterministic branched spray into local UV coordinates. Each
# lanceolate leaflet has a crease and picks up light on one half of its blade.
spray = np.zeros((N, N, 4))
def leaf(a, b, length, angle, width, value, stem=False):
    dx, dy = np.cos(angle), np.sin(angle)
    m, n = a+length*dx, b+length*dy
    y0, x0 = np.maximum(0, (np.array([min(b,n),min(a,m)])-2*width)*N).astype(int)
    y1, x1 = np.minimum(N, (np.array([max(b,n),max(a,m)])+2*width)*N+1).astype(int)
    if y1<=y0 or x1<=x0:
        return
    win = np.s_[y0:y1, x0:x1]
    u, v = x[win]-a, y[win]-b
    t, s = (u*dx+v*dy)/length, (v*dx-u*dy)/width
    profile = (1-t*.6 if stem else np.sin(np.pi*t.clip(0,1))**.72)
    inside = (abs(s)<profile) & (t>=0) & (t<=1)
    block = spray[win]
    block[inside, 0] = value
    block[inside, 1] = (.66+.22*t+.09*np.sign(s)+.2*(abs(s)<.073))[inside]
    block[inside, 2] = float(stem)
    block[inside, 3] = 1


def shoot(a, b, angle, length, level):
    leaf(a,b,length,angle,.0016+.0016*level,.29,True)
    for j in range(6 if level else 8):
        t = .12+(.146 if level else .109)*j
        u, v = a+np.cos(angle)*length*t, b+np.sin(angle)*length*t
        turn = angle+(-1)**j*rand.uniform(.36,1.23)
        if level:
            shoot(u,v,turn,length*(.31+.27*(1-t)),level-1)
        else:
            leaf(u,v,rand.uniform(.043,.084),turn,rand.uniform(.010,.022),rand.uniform(.38,.95))


for a in np.linspace(-2.63,-.51,5):
    shoot(.5,.66,a,rand.uniform(.23,.345),2)
for a in np.linspace(.1,3.,5):
    shoot(.5,.63,a,rand.uniform(.09,.16),1)
# Fill transparent RGB from the adjacent leaf for coverage-filtered mipmaps.
weights = gaussian_filter(spray[:,:,3], 4)
for i in range(3):
    shade = gaussian_filter(spray[:,:,i], 4) / np.maximum(.0001, weights)
    spray[:,:,i] = np.where(spray[:,:,3], spray[:,:,i], shade)
Image.fromarray(np.uint8(255*spray.clip(0,1))).save(out / 'garden-spray.png')
