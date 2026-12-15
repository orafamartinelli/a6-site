# Detecta os telhados das casas do condomínio na foto de satélite (z17) e grava mapas-fonte/sextou-bb/assets/casas.json
# Cada casa: [cx, cz, largura, profundidade, angulo_rad, altura, r, g, b]  (metros, mundo do mapa: x = leste, z = sul)
import cv2, numpy as np, json, sys, os
BASE = os.path.join(os.path.dirname(__file__), '..', 'mapas-fonte', 'sextou-bb', 'assets')
lv = json.load(open(os.path.join(BASE, 'levels.json')))['17']
im = cv2.imread(os.path.join(BASE, 'sat_z17.jpg'))
s = lv['size'] / im.shape[1]
L, T = lv['left'], lv['top']
# janela: condomínio inteiro (+ bairro vizinho ao norte)
X0, X1, Z0, Z1 = -560, 800, -560, 600
px = lambda x: int((x - L) / s); pz = lambda z: int((z - T) / s)
ox, oz = px(X0), pz(Z0)
cr = im[pz(Z0):pz(Z1), px(X0):px(X1)]
hsv = cv2.cvtColor(cr, cv2.COLOR_BGR2HSV)
H, S, V = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
b, g, r = [cr[..., i].astype(int) for i in range(3)]
# telhado claro (branco/cinza) + telhado cerâmico laranja forte (diferente do solo exposto, mais apagado)
claro = (V > 128) & (S < 52)
ceram = (H < 16) & (S > 120) & (V > 120) & (r - g > 55)
agua = (b > r + 12)
m = ((claro & ~agua).astype(np.uint8)) * 255
m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
# fora do condomínio (contorno traçado no app.js)
outlinePx = [[305,585],[330,558],[400,520],[480,478],[560,430],[640,385],[700,348],[760,310],[800,298],[830,312],[848,345],[855,400],[848,460],[830,515],[900,505],[980,480],[1050,466],[1110,475],[1160,510],[1190,575],[1202,650],[1190,740],[1155,800],[1100,840],[1000,880],[870,925],[750,965],[640,1000],[530,1035],[470,1045],[420,1025],[385,980],[368,900],[372,830],[395,775],[380,735],[345,690],[318,640]]
poly = np.array([[px((x - 663) / 0.737) - ox, pz((y - 663) / 0.737) - oz] for x, y in outlinePx], np.int32)
zona = np.zeros_like(m); cv2.fillPoly(zona, [poly], 255)
# bairro ao norte (fora do contorno): faixa acima, também tem casas
zona[:max(0, pz(-330) - oz), px(-140) - ox:] = 255
m = cv2.bitwise_and(m, zona)
n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
casas = []
EV = (-265.33, 558.28)
LOTE = 13.0  # frente típica de lote (m)
def poe(xs, ys, k):
    # xs/ys = pixels (recorte) de uma casa
    if len(xs) * s * s < 40: return
    pts = np.stack([xs, ys], 1).astype(np.float32)
    (cx, cy), (w, h), ang = cv2.minAreaRect(pts)
    w, h = (w + 1) * s, (h + 1) * s
    if min(w, h) < 4.5 or max(w, h) / max(1, min(w, h)) > 3.6: return
    if len(xs) * s * s / (w * h) < 0.42: return
    w, h = w * .92, h * .92   # recua um pouco (beiral/sombra)
    wx = L + (cx + ox + .5) * s; wz = T + (cy + oz + .5) * s
    if np.hypot(wx - EV[0], wz - EV[1]) < 70: return
    col = cr[ys, xs].mean(0)  # BGR
    seed = (k * 2654435761) % 1000 / 1000
    alt = 6.0 + seed * 1.4 if w * h > 150 and seed > .5 else 3.2 + seed * 0.9
    casas.append([round(wx, 1), round(wz, 1), round(w, 1), round(h, 1), round(np.radians(ang), 3), round(alt, 1),
                  int(col[2]), int(col[1]), int(col[0])])
k = 0
for i in range(1, n):
    a = st[i, cv2.CC_STAT_AREA] * s * s
    if a < 40 or a > 20000: continue
    ys, xs = np.where(lab == i)
    if a <= 420:
        k += 1; poe(xs, ys, k); continue
    # bloco de casas grudadas → fatia em lotes no eixo do bloco
    pts = np.stack([xs, ys], 1).astype(np.float32)
    (cx, cy), (w, h), ang = cv2.minAreaRect(pts)
    t = np.radians(ang); ux, uy = np.cos(t), np.sin(t)
    u = (xs - cx) * ux + (ys - cy) * uy; v = -(xs - cx) * uy + (ys - cy) * ux
    nu = max(1, round(w * s / LOTE)); nv = max(1, round(h * s / (LOTE * 1.9)))
    if h * s > w * s:  # lado longo em v
        nu = max(1, round(w * s / (LOTE * 1.9))); nv = max(1, round(h * s / LOTE))
    iu = np.clip(((u / max(w, 1) + .5) * nu).astype(int), 0, nu - 1)
    iv = np.clip(((v / max(h, 1) + .5) * nv).astype(int), 0, nv - 1)
    for a_ in range(nu):
        for b_ in range(nv):
            sel = (iu == a_) & (iv == b_)
            if sel.sum() * s * s < 40: continue
            k += 1; poe(xs[sel], ys[sel], k)
json.dump(casas, open(os.path.join(BASE, 'casas.json'), 'w'), separators=(',', ':'))
print('casas:', len(casas))
if len(sys.argv) > 1:
    dbg = cr.copy()
    for c in casas:
        cx, cz = (c[0] - L) / s - ox, (c[1] - T) / s - oz
        box = cv2.boxPoints(((cx, cz), (c[2] / s, c[3] / s), np.degrees(c[4])))
        cv2.drawContours(dbg, [box.astype(np.int32)], 0, (255, 0, 255), 1)
    cv2.imwrite(sys.argv[1], dbg)
