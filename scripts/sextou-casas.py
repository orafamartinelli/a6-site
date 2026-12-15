# Detecta os telhados das casas do condomínio na foto de satélite (z17) e grava mapas-fonte/sextou-bb/assets/casas.json
# Cada casa: [cx, cz, largura, profundidade, angulo_rad, altura, r, g, b, tipo]  (metros; x = leste, z = sul)
#   tipo 0 = laje com platibanda (casa moderna branca, a maioria) · 1 = telhado com caimento
# v2 (15/12/2026): todas as casas alinhadas à rua (direção medida nas bordas da própria foto), sem caixa torta/sobreposta.
# Uso: python scripts/sextou-casas.py [debug.png]
import cv2, numpy as np, json, sys, os
BASE = os.path.join(os.path.dirname(__file__), '..', 'mapas-fonte', 'sextou-bb', 'assets')
lv = json.load(open(os.path.join(BASE, 'levels.json')))['17']
im = cv2.imread(os.path.join(BASE, '..', '..', '..', 'referencia', 'sextou-sat', 'sat_z17.jpg'))
s = lv['size'] / im.shape[1]
L, T = lv['left'], lv['top']
X0, X1, Z0, Z1 = -560, 800, -560, 600
px = lambda x: int((x - L) / s); pz = lambda z: int((z - T) / s)
ox, oz = px(X0), pz(Z0)
cr = im[pz(Z0):pz(Z1), px(X0):px(X1)]
hsv = cv2.cvtColor(cr, cv2.COLOR_BGR2HSV)
S, V = hsv[..., 1].astype(int), hsv[..., 2].astype(int)
b, r = cr[..., 0].astype(int), cr[..., 2].astype(int)
claro = (V > 128) & (S < 52) & ~(b > r + 12)   # telhado claro, sem piscina
m = claro.astype(np.uint8) * 255
m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
# contorno do condomínio (o mesmo do app.js) + bairro vizinho ao norte
outlinePx = [[305,585],[330,558],[400,520],[480,478],[560,430],[640,385],[700,348],[760,310],[800,298],[830,312],[848,345],[855,400],[848,460],[830,515],[900,505],[980,480],[1050,466],[1110,475],[1160,510],[1190,575],[1202,650],[1190,740],[1155,800],[1100,840],[1000,880],[870,925],[750,965],[640,1000],[530,1035],[470,1045],[420,1025],[385,980],[368,900],[372,830],[395,775],[380,735],[345,690],[318,640]]
poly = np.array([[px((x - 663) / 0.737) - ox, pz((y - 663) / 0.737) - oz] for x, y in outlinePx], np.int32)
zona = np.zeros_like(m); cv2.fillPoly(zona, [poly], 255)
zona[:max(0, pz(-330) - oz), px(-140) - ox:] = 255
# área do clube (piscina) e quadras não são casa
cv2.circle(zona, (435, 560), 92, 0, -1)
m = cv2.bitwise_and(m, zona)

# direção das ruas/telhados em cada ponto: histograma das bordas da foto (módulo 90°)
gray = cv2.GaussianBlur(cv2.cvtColor(cr, cv2.COLOR_BGR2GRAY), (3, 3), 0).astype(np.float32)
gx, gy = cv2.Sobel(gray, cv2.CV_32F, 1, 0), cv2.Sobel(gray, cv2.CV_32F, 0, 1)
mag = np.hypot(gx, gy); dire = np.degrees(np.arctan2(gy, gx)) % 90
mag[zona == 0] = 0
PASSO, RAIO = 30, 75
cache = {}
def direcao(cx, cy):
    k = (int(cx // PASSO), int(cy // PASSO))
    if k not in cache:
        x, y = int((k[0] + .5) * PASSO), int((k[1] + .5) * PASSO)
        fy, fx = slice(max(0, y - RAIO), y + RAIO), slice(max(0, x - RAIO), x + RAIO)
        h, _ = np.histogram(dire[fy, fx], bins=90, range=(0, 90), weights=mag[fy, fx])
        g = np.exp(-.5 * (np.arange(-9, 10) / 3.0) ** 2)
        hs = np.convolve(np.concatenate([h[-9:], h, h[:9]]), g, 'valid')
        cache[k] = np.radians(float(np.argmax(hs)) + .5)
    return cache[k]

EV = (-265.33, 558.28)
FRENTE, FUNDO = 13.0, 18.0   # tamanho típico de uma casa no lote (m)
cand = []
def poe(xs, ys, t, k):
    a = len(xs) * s * s
    if a < 42: return
    ux, uy = np.cos(t), np.sin(t)
    u, v = xs * ux + ys * uy, -xs * uy + ys * ux
    u0, u1 = np.percentile(u, [3, 97]); v0, v1 = np.percentile(v, [3, 97])
    w, h = (u1 - u0 + 1) * s, (v1 - v0 + 1) * s
    if min(w, h) < 4.8 or max(w, h) / min(w, h) > 3.4 or a / (w * h) < .45: return
    cu, cv_ = (u0 + u1) / 2, (v0 + v1) / 2
    cx, cy = cu * ux - cv_ * uy, cu * uy + cv_ * ux
    wx, wz = L + (cx + ox + .5) * s, T + (cy + oz + .5) * s
    if np.hypot(wx - EV[0], wz - EV[1]) < 70: return
    col = cr[ys, xs].mean(0)
    seed = (k * 2654435761) % 1000 / 1000
    w, h = w * .95, h * .95
    alt = 6.3 + seed * .9 if w * h > 120 and seed > .42 else 3.3 + seed * .7
    tipo = 1 if (col[2] - col[0] > 24 or seed < .12) and alt < 5 else 0
    cand.append([round(float(wx), 1), round(float(wz), 1), round(float(w), 1), round(float(h), 1), round(float(t), 3), round(float(alt), 1),
                 int(col[2]), int(col[1]), int(col[0]), tipo])
n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
k = 0
for i in range(1, n):
    a = st[i, cv2.CC_STAT_AREA] * s * s
    if a < 42: continue
    ys, xs = np.where(lab == i)
    # fatia o bloco em casas, na direção da rua daquele trecho
    t = direcao(cen[i][0], cen[i][1]); ux, uy = np.cos(t), np.sin(t)
    u, v = (xs * ux + ys * uy) * s, (-xs * uy + ys * ux) * s
    lu, lv_ = np.ptp(u) + s, np.ptp(v) + s
    du, dv = (FUNDO, FRENTE) if lv_ > lu else (FRENTE, FUNDO)
    nu, nv = max(1, round(lu / du)), max(1, round(lv_ / dv))
    iu = np.minimum(((u - u.min()) / lu * nu).astype(int), nu - 1); iv = np.minimum(((v - v.min()) / lv_ * nv).astype(int), nv - 1)
    for p in range(nu):
        for q in range(nv):
            sel = (iu == p) & (iv == q); k += 1
            if sel.any(): poe(xs[sel], ys[sel], direcao(xs[sel].mean(), ys[sel].mean()), k)
# tira sobreposição: a maior fica
cand.sort(key=lambda c: -c[2] * c[3]); casas = []
ret = lambda c, f=.97: ((c[0], c[1]), (c[2] * f, c[3] * f), float(np.degrees(c[4])))
for c in cand:
    bate = False
    for o in casas:
        if abs(o[0] - c[0]) + abs(o[1] - c[1]) > 45: continue
        tp, pts = cv2.rotatedRectangleIntersection(ret(c), ret(o))
        if tp and pts is not None and cv2.contourArea(cv2.convexHull(pts)) > .08 * c[2] * c[3]: bate = True; break
    if not bate: casas.append(c)
json.dump(casas, open(os.path.join(BASE, 'casas.json'), 'w'), separators=(',', ':'))
print('casas:', len(casas), 'de', len(cand), '| caimento:', sum(c[9] for c in casas), '| sobrados:', sum(c[5] > 5 for c in casas))
if len(sys.argv) > 1:
    dbg = cv2.resize(cr, None, fx=2, fy=2)
    for c in casas:
        q = ((((c[0] - L) / s - ox) * 2, ((c[1] - T) / s - oz) * 2), (c[2] / s * 2, c[3] / s * 2), float(np.degrees(c[4])))
        cv2.drawContours(dbg, [cv2.boxPoints(q).astype(np.int32)], 0, (255, 0, 255), 1)
    cv2.imwrite(sys.argv[1], dbg)
