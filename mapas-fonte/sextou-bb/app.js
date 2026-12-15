import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

// ============================================================================
// Sextou BB · Porto Rico Resort — mapa 3D interativo com disponibilidade AO VIVO (Vai de Ingresso)
// Mesma lógica do mapa do Sunset (a6-sunset-mapa): cena 3D → toque num lugar → ficha → vista → comprar.
// Diferença: a disponibilidade vem ao vivo de /api/disponibilidade (consulta a cada 20 s, cache de 15 s
// na Vercel), com disponibilidade.json (robô) como plano B.
// Mundo: x = leste, z = sul, em metros. Pavilhão coberto no canto SO do condomínio, palco na ponta norte
// (de costas para o condomínio), plateia virada para o SSE.
// ============================================================================

const VENDA = 'https://www.vaideingresso.com.br/sextou-bb-porto-rico-resort';
const linkVenda = conteudo => VENDA + '?utm_source=mapa3d&utm_medium=site&utm_campaign=sextou-bb' + (conteudo ? '&utm_content=' + encodeURIComponent(conteudo) : '');
const API_VIVO = 'https://orafamartinelli.com.br/ao-vivo/sextou-bb/disponibilidade', PLANO_B = 'disponibilidade.json', A_CADA = 20000;
const CELULAR = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
const PARAMS = new URLSearchParams(location.search);

// ---------------------------------------------------------------- AJUSTES DO EVENTO (só a equipe mexe aqui; o cliente não vê)
const AJUSTES = {
  banquetasBistro: false,   // true = 3 banquetas em cada bistrô (neste evento os bistrôs não têm)
  varalDeLuzes: false,      // true = varal de lâmpadas pendurado nas treliças do telhado
};
if (PARAMS.has('banquetas')) AJUSTES.banquetasBistro = PARAMS.get('banquetas') !== '0';   // prévia interna: ?banquetas=1

// ---------------------------------------------------------------- helpers
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const win = (t, a, b, fi = .5, fo = .5) => Math.min(ss(a, a + fi, t), 1 - ss(b - fo, b, t));
const eob = x => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const eoc = x => 1 - Math.pow(1 - clamp(x), 3);
const eio = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const col = h => new THREE.Color(h);
const $ = id => document.getElementById(id);

for (const id of ['topoComprar', 'rodComprar', 'semComprar']) $(id).href = linkVenda(id);

// ---------------------------------------------------------------- renderer
const canvas = $('cena'), tela = $('tela');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('semWebgl').style.display = 'grid'; $('carregando').classList.add('fora'); document.body.classList.remove('intro'); throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CELULAR ? 1.75 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const MAXANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CELULAR ? 52 : 42, 1, 0.5, 200000);
scene.fog = new THREE.FogExp2(0xdde8f0, 0.0001);
function ajusta() { const w = tela.clientWidth, h = tela.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
ajusta(); addEventListener('resize', ajusta);
let carregados = 0; const TOTAL_CARGA = 8;
const progresso = () => { carregados++; $('carregaBarra').style.width = Math.min(100, carregados / TOTAL_CARGA * 100).toFixed(0) + '%'; };

await Promise.all(['600', '700', '800', '900'].map(w => document.fonts.load(`${w} 40px Montserrat`)));
const levels = await (await fetch('assets/levels.json?v=2')).json(); progresso();
const treeList = await (await fetch('assets/trees.json')).json(); progresso();
const texLoader = new THREE.TextureLoader();
const loadTex = u => new Promise((res, rej) => texLoader.load(u, t => { progresso(); res(t); }, undefined, rej));
const logoImg = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'assets/logo.png'; });

// ---------------------------------------------------------------- event placement (world: x=east, z=south, meters; origin = lot)
// covered pavilion (SW corner of the condo, on the red construction pad of the client's Google map), long axis NNW-SSE,
// parallel to the condo's west road. Stage at the north gable (back to the condo / road), facing SSE, away from the condo.
const EVX = -265.33, EVZ = 558.28, EVR = 25 * Math.PI / 180;
// 15/12/2026 (Rafa): a montagem real ocupa QUASE O SALÃO INTEIRO → área do evento vai do palco (norte) até perto
// do bloco de serviço (sul), lugares espalhados por igual; Área VIP numa faixa no fundo, junto da entrada.
const FW = 46.9, HFW = FW / 2;
const FZ0 = -21.35, FZ1 = 50.4, FD = FZ1 - FZ0, FZC = (FZ0 + FZ1) / 2;
const VIP0 = 40.2;                    // começo da faixa da Área VIP (até FZ1)
const LP = 2.8, LD = 2.45, LH = 0.3;  // LP = vão de 1 lounge (toque/enquadramento)
const BP = 1.55, BT = 1.25;
const LPX = 2.92, LPZ = 5.95, BPX = 1.66, BPZ = 3.5;   // espaçamento entre lugares (x = largura, z = comprimento do salão)
const LX0 = -21.7, LZ0 = -9.7, BX0 = 5.5, BZ0 = -10.3;
const ST = { x: -1.5, z: -16.85, w: 19, d: 7.5, h: 1.5 };
const STAGE_LOOK = V3(-1.5, 4.6, -17.5);

const EG = new THREE.Group(); EG.position.set(EVX, 0, EVZ); EG.rotation.y = EVR; scene.add(EG); EG.updateMatrixWorld();
const LW = (x, y, z) => V3(x, y, z).applyMatrix4(EG.matrixWorld);
const PVC = V3(-258.0, 0, 574.0);   // event origin sits 17.35 m north of the pavilion centre along its axis
const PV = new THREE.Group(); PV.position.copy(PVC); PV.rotation.y = EVR; scene.add(PV); PV.updateMatrixWorld();
const PW = (x, y, z) => V3(x, y, z).applyMatrix4(PV.matrixWorld);   // pavilion frame: z = long axis (SSE), x = across (ENE)

// lounges / bistros data (from the sector map)
const TIER = {
  white: { deck: '#f3f3f1', sofa: '#d8d2c8', text: '#16202c' },
  grey: { deck: '#55585c', sofa: '#2a2b2e', text: '#ffffff' },
  black: { deck: '#18181a', sofa: '#0e0e10', text: '#ffffff' },
  cyan: { deck: '#22b2d6', sofa: '#f1f1ef', text: '#ffffff' },
  gold: { deck: '#e09b1f', sofa: '#f1eee6', text: '#ffffff' },
  green: { deck: '#39bd3f', text: '#16202c' }, pink: { deck: '#d880b4', text: '#16202c' },
  blue: { deck: '#2f6fd8', text: '#16202c' }, orange: { deck: '#ea5a1d', text: '#16202c' },
};
const lounges = []; { let n = 1;
  for (let r = 0; r < 9; r++) { const c0 = r == 0 ? 3 : r == 1 ? 2 : r == 2 ? 1 : 0;
    for (let c = c0; c < 9; c++) { let tier;
      if (c <= 2) tier = 'white'; else if (r == 0) tier = c <= 4 ? 'grey' : 'cyan'; else if (r == 1) tier = c <= 5 ? 'grey' : 'black'; else if (r <= 5) tier = 'grey'; else tier = 'gold';
      lounges.push({ n: n++, r, c, x: LX0 + LPX * c, z: LZ0 + LPZ * r, tier }); } } }
const bistros = []; { let n = 1; const counts = [7, 8, 9, 10, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11];
  counts.forEach((cnt, r) => { for (let i = 0; i < cnt; i++) { let tier;
    if (r <= 2) tier = i <= 4 ? 'green' : 'pink'; else if (r <= 5) tier = 'pink'; else if (r <= 10) tier = 'blue'; else tier = 'orange';
    bistros.push({ n: n++, r, i, x: BX0 + BPX * i, z: BZ0 + BPZ * r, tier }); } }); }

// ---------------------------------------------------------------- sky
const skyU = { zen: { value: col('#3d7fd6') }, hor: { value: col('#cfe3f2') }, sunDir: { value: V3(0, 1, 0) }, sunCol: { value: col('#fff2d0') }, glow: { value: col('#ffb36b') } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(90000, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, depthTest: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 zen,hor,sunCol,glow; uniform vec3 sunDir; varying vec3 vDir;
  void main(){ vec3 d=normalize(vDir); float h=d.y;
    vec3 c=mix(hor,zen,pow(clamp(h,0.,1.),.42));
    float s=max(dot(d,normalize(sunDir)),0.);
    c+=glow*pow(s,5.)*(1.-clamp(h*2.2,0.,1.))*.85;
    c+=glow*pow(s,40.)*.6;
    c+=sunCol*smoothstep(.9994,.9998,s)*4.;
    if(h<0.) c=mix(c,hor,clamp(-h*10.,0.,1.));
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
}));
sky.renderOrder = -20; sky.frustumCulled = false; scene.add(sky);

// ---------------------------------------------------------------- satellite ground (5 levels, feathered)
const gU = { fogCol: { value: col('#dde8f0') }, fogDen: { value: 1e-4 }, camPos: { value: V3(0, 0, 0) }, dusk: { value: 0 }, tint: { value: new THREE.Color(0.30, 0.29, 0.44) }, grade: { value: new THREE.Color(1.22, 1.17, 1.04) }, sat: { value: 1.22 } };
const gVS = `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const gFS = `uniform sampler2D map; uniform float feather; uniform float detail;
float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1.,0.)),f.x),mix(hsh(i+vec2(0.,1.)),hsh(i+vec2(1.,1.)),f.x),f.y); }
 uniform vec3 fogCol; uniform float fogDen; uniform vec3 camPos; uniform float dusk; uniform vec3 tint; uniform vec3 grade; uniform float sat;
varying vec2 vUv; varying vec3 vW;
void main(){
  vec3 c=texture2D(map,vUv).rgb;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,sat)*grade;
  c=c*mix(vec3(1.),tint,dusk);
  float a=1.;
  if(feather>0.){ vec2 e=smoothstep(vec2(0.),vec2(feather),vUv)*smoothstep(vec2(0.),vec2(feather),1.-vUv); a=e.x*e.y; }
  float d=length(vW-camPos);
  if(detail>0.){ float n=vn(vW.xz*1.3)*.45+vn(vW.xz*3.7)*.35+vn(vW.xz*9.1)*.2; c*=mix(1.,.8+.4*n,detail*(1.-smoothstep(25.,220.,d))); }
  float fd=fogDen*d; float f=1.-exp(-fd*fd);
  c=mix(c,fogCol,f);
  gl_FragColor=vec4(c,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const zs = ['12', '14', '16', '17', '18'];
const texs = await Promise.all(zs.map(z => loadTex(CELULAR ? levels[z].fileM : levels[z].file)));
for (let i = 0; i < zs.length; i++) {
  const L = levels[zs[i]];
  const tex = texs[i];
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const geo = new THREE.PlaneGeometry(L.size, L.size); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, feather: { value: i == 0 ? 0 : (i == 4 ? 0.12 : 0.08) }, detail: { value: i >= 3 ? 1 : 0 }, ...gU },
    vertexShader: gVS, fragmentShader: gFS, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const m = new THREE.Mesh(geo, mat); m.position.set(L.left + L.size / 2, 0, L.top + L.size / 2);
  m.renderOrder = -10 + i; m.frustumCulled = false; scene.add(m);
}

// ---------------------------------------------------------------- condo outline (traced from satellite)
const outlinePx = [[305,585],[330,558],[400,520],[480,478],[560,430],[640,385],[700,348],[760,310],[800,298],[830,312],[848,345],[855,400],[848,460],[830,515],[900,505],[980,480],[1050,466],[1110,475],[1160,510],[1190,575],[1202,650],[1190,740],[1155,800],[1100,840],[1000,880],[870,925],[750,965],[640,1000],[530,1035],[470,1045],[420,1025],[385,980],[368,900],[372,830],[395,775],[380,735],[345,690],[318,640]];
const outlinePts = outlinePx.map(([px, py]) => new THREE.Vector2((px - 663) / 0.737, (py - 663) / 0.737));
const outlineU = { prog: { value: 0 }, total: { value: 1 }, alpha: { value: 0 }, time: { value: 0 } };
{
  const pts = outlinePts.concat([outlinePts[0]]);
  const pos = [], dist = [], side = [], idx = []; let acc = 0; const w = 14;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const prev = i == 0 ? pts[pts.length - 2] : a, next = i == pts.length - 1 ? pts[1] : b;
    const d = next.clone().sub(prev).normalize(); const n = new THREE.Vector2(-d.y, d.x);
    if (i > 0) acc += p.distanceTo(pts[i - 1]);
    pos.push(p.x + n.x * w / 2, 0, p.y + n.y * w / 2, p.x - n.x * w / 2, 0, p.y - n.y * w / 2);
    dist.push(acc, acc); side.push(1, -1);
    if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  outlineU.total.value = acc;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('dist', new THREE.Float32BufferAttribute(dist, 1));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: outlineU, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
    vertexShader: `attribute float dist; attribute float side; varying float vD; varying float vS; void main(){ vD=dist; vS=side; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float prog,total,alpha,time; varying float vD; varying float vS;
      void main(){ float head=prog*total; if(vD>head) discard;
        float e=1.-vS*vS; float core=smoothstep(0.,.6,e);
        float hg=exp(-(head-vD)/60.)*step(prog,.999);
        float pulse=.75+.25*sin(vD*.02-time*5.);
        vec3 c=mix(vec3(.25,.8,1.),vec3(1.),hg*.8+core*.25);
        gl_FragColor=vec4(c*(1.+hg*1.5),alpha*(.35+.65*core)*pulse+hg*alpha); }` }));
  m.renderOrder = -4; m.frustumCulled = false; scene.add(m);
  // translucent fill
  const tris = THREE.ShapeUtils.triangulateShape(outlinePts, []);
  const fp = []; outlinePts.forEach(p => fp.push(p.x, 0, p.y));
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setIndex(tris.flat());
  const fill = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: col('#3fc6f5'), side: THREE.DoubleSide, transparent: false, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  fill.renderOrder = -5; fill.frustumCulled = false; scene.add(fill); window._fill = fill;
}
const condoCenter = V3(80, 0, 10);

// pulsing ground ring at the lot
const ringU = { t: { value: 0 }, a: { value: 0 } };
const ring = new THREE.Mesh(new THREE.RingGeometry(0, 1, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: ringU, depthTest: false, depthWrite: false, toneMapped: false,
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
  vertexShader: `varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float t,a; varying vec2 vP; void main(){ float r=length(vP); float w=0.;
    for(int i=0;i<3;i++){ float rr=fract(t*.6+float(i)/3.); w+=smoothstep(.06,0.,abs(r-rr))*(1.-rr); }
    float core=smoothstep(.62,.58,r)*.18; gl_FragColor=vec4(vec3(1.,.85,.3),(w+core)*a); }` }));
ring.position.set(PVC.x, 0, PVC.z); ring.scale.setScalar(62); ring.renderOrder = -3; ring.frustumCulled = false; scene.add(ring);
// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0xd6e8ff, 0x7a6a4a, 1.15); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.castShadow = true;
sun.shadow.mapSize.set(CELULAR ? 1024 : 2048, CELULAR ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 700 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
sun.target.position.copy(PVC); scene.add(sun, sun.target);
const bounce = new THREE.DirectionalLight(0xffb070, 0); bounce.position.copy(PW(0, -30, 0)); bounce.target.position.copy(PW(0, 10, 0)); scene.add(bounce, bounce.target);
const flood = new THREE.DirectionalLight(0xffe3bd, 0); flood.position.copy(LW(-10, 40, 45)); flood.target.position.copy(LW(0, 0, -5)); scene.add(flood, flood.target);
const stageLight = new THREE.PointLight(0xffc68a, 0, 45, 1.6); stageLight.position.copy(LW(ST.x, 9, ST.z + 2)); scene.add(stageLight);
const frontLight = new THREE.SpotLight(0xb8d4ff, 0, 60, 0.6, 0.5, 1.2); frontLight.position.copy(LW(ST.x, 12, 8)); frontLight.target.position.copy(LW(ST.x, 2, ST.z)); scene.add(frontLight, frontLight.target);
// ---------------------------------------------------------------- trees
function insideEvent(wx, wz, pad) { // pavilion footprint (+ paver strips)
  const p = V3(wx, 0, wz).applyMatrix4(PV.matrixWorld.clone().invert());
  return Math.abs(p.x) < 31 + pad && Math.abs(p.z) < 45 + pad;
}
{
  const list = [];
  for (const [x, z, r, k] of treeList) if (!insideEvent(x, z, r + 1.5)) list.push([x, z, r, k]);
  const lobes = [[0, 0, 0, .78], [.42, -.12, .18, .6], [-.38, -.08, -.22, .62], [.05, .22, -.35, .55], [-.1, .1, .42, .58]].map(([x, y, z, r], li) => {
    const g = new THREE.IcosahedronGeometry(r, 1); const pa = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const n = 1 + 0.16 * Math.sin(v.x * 9.1 + li) * Math.cos(v.z * 8.3 + v.y * 5.0) + 0.08 * Math.sin(v.y * 17.0 + v.x * 11.); v.multiplyScalar(n); pa.setXYZ(i, v.x + x, v.y + y, v.z + z); }
    return g; });
  const canopy = mergeGeometries(lobes); canopy.computeVertexNormals();
  const trunk = new THREE.CylinderGeometry(0.12, 0.2, 1, 6); trunk.translate(0, 0.5, 0);
  const C = new THREE.InstancedMesh(canopy, new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 }), list.length);
  const T = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }), list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  list.forEach(([x, z, r, k], i) => {
    const th = (1.2 + r * 0.6) * k;
    q.setFromAxisAngle(V3(0, 1, 0), rnd() * 6.28);
    m.compose(p.set(x, th + r * 0.5, z), q, s.set(r * 1.05, r * 0.78 * k, r * 1.05)); C.setMatrixAt(i, m);
    m.compose(p.set(x, 0, z), q, s.set(r * 0.5, th + r * 0.3, r * 0.5)); T.setMatrixAt(i, m);
    c.setHSL(0.22 + rnd() * 0.08, 0.38 + rnd() * 0.18, 0.11 + rnd() * 0.07); C.setColorAt(i, c);
  });
  C.castShadow = false; C.receiveShadow = false; scene.add(C, T);
}

// ---------------------------------------------------------------- casas do condomínio em 3D (15/12/2026, pedido do Rafa)
// assets/casas.json sai de scripts/sextou-casas.py (telhados detectados no satélite z17, alinhados à rua):
// [x, z, larg, prof, ang, alt, r, g, b, tipo] · tipo 0 = laje com platibanda, 1 = telhado com caimento.
// Um mesh só: telhado = a própria foto do satélite; paredes com janelas que acendem ao anoitecer.
try {
  const casas = await (await fetch('assets/casas.json?v=2')).json();
  const L17 = levels['17'], pos = [], uv = [], cor = [], dado = [];   // dado = (célula ao longo da parede, y, semente, modo) modo 0 parede c/ janela · 1 telhado · 2 liso
  const SOL = V3(-.55, .62, .56).normalize(), n = V3(), e1 = V3(), e2 = V3(), c = new THREE.Color(), parede = new THREE.Color(0xf1ebe0);
  const tri = (a, b, d, dir, rgb, modo, da, db, dd, seed) => {   // dir = para onde a face olha (garante a sombra certa)
    n.crossVectors(e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
    if (n.x * dir[0] + n.y * dir[1] + n.z * dir[2] < 0) n.negate();
    const luz = .62 + .42 * Math.max(0, n.dot(SOL));
    [[a, da], [b, db], [d, dd]].forEach(([p, q]) => {
      pos.push(p[0], p[1], p[2]); uv.push((p[0] - L17.left) / L17.size, 1 - (p[2] - L17.top) / L17.size);
      cor.push(rgb.r * luz, rgb.g * luz, rgb.b * luz); dado.push(q[0], q[1], seed, modo);
    });
  };
  const quad = (a, b, d, e, dir, rgb, modo, q, seed) => { tri(a, b, d, dir, rgb, modo, q[0], q[1], q[2], seed); tri(a, d, e, dir, rgb, modo, q[0], q[2], q[3], seed); };
  const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]], branco = new THREE.Color(1, 1, 1);
  casas.forEach(([x, z, w, d, a, h, r, g, b, tipo], k) => {
    const ca = Math.cos(a), sa = Math.sin(a), seed = (k * .61803) % 1;
    const P = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca], D = (u, v) => [u * ca - v * sa, 0, u * sa + v * ca], UP = [0, 1, 0];
    c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).lerp(parede, .72);
    // volume = caixa de paredes + cobertura
    const volume = (u0, u1, v0, v1, y0, y1, caido) => {
      const lado = (A, B, dir, len) => { const m = Math.max(1, Math.round(len / 3.4)); quad([...A.slice(0, 1), y0, A[2]], [B[0], y0, B[2]], [B[0], y1, B[2]], [A[0], y1, A[2]], dir, c, 0, [[0, y0], [m, y0], [m, y1], [0, y1]], seed); };
      lado(P(u0, v0, 0), P(u1, v0, 0), D(0, -1), u1 - u0); lado(P(u0, v1, 0), P(u1, v1, 0), D(0, 1), u1 - u0);
      lado(P(u0, v0, 0), P(u0, v1, 0), D(-1, 0), v1 - v0); lado(P(u1, v0, 0), P(u1, v1, 0), D(1, 0), v1 - v0);
      if (caido) {   // quatro águas, com beiral
        const o = .55, A = P(u0 - o, v0 - o, y1), B = P(u1 + o, v0 - o, y1), C = P(u1 + o, v1 + o, y1), E = P(u0 - o, v1 + o, y1);
        const lu = u1 - u0, lv = v1 - v0, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, topo = y1 + Math.min(lu, lv) * .24, s = Math.abs(lu - lv) / 2;
        const M = lu > lv ? P(mu - s, mv, topo) : P(mu, mv - s, topo), N = lu > lv ? P(mu + s, mv, topo) : P(mu, mv + s, topo);
        const T = (p, q, o2, dir) => tri(p, q, o2, [dir[0], 1, dir[2]], branco, 1, Z4[0], Z4[0], Z4[0], seed), Q = (p, q, o2, o3, dir) => quad(p, q, o2, o3, [dir[0], 1, dir[2]], branco, 1, Z4, seed);
        if (lu > lv) { Q(A, B, N, M, D(0, -1)); Q(E, C, N, M, D(0, 1)); T(A, E, M, D(-1, 0)); T(B, C, N, D(1, 0)); }
        else { Q(A, E, N, M, D(-1, 0)); Q(B, C, N, M, D(1, 0)); T(A, B, M, D(0, -1)); T(E, C, N, D(0, 1)); }
      } else {       // laje rebaixada + borda clara da platibanda
        const i = .38, yl = y1 - .45;
        quad(P(u0, v0, yl), P(u1, v0, yl), P(u1, v1, yl), P(u0, v1, yl), UP, branco, 1, Z4, seed);
        const O = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], I = [[u0 + i, v0 + i], [u1 - i, v0 + i], [u1 - i, v1 - i], [u0 + i, v1 - i]];
        for (let q = 0; q < 4; q++) { const p = (q + 1) % 4; quad(P(...O[q], y1), P(...O[p], y1), P(...I[p], y1), P(...I[q], y1), UP, c, 2, Z4, seed);
          quad(P(...I[q], yl), P(...I[p], yl), P(...I[p], y1), P(...I[q], y1), D((u0 + u1) / 2 - (I[q][0] + I[p][0]) / 2, (v0 + v1) / 2 - (I[q][1] + I[p][1]) / 2), c, 2, Z4, seed); }
      }
    };
    const W = w / 2, H = d / 2;
    if (h > 5) {     // sobrado: térreo inteiro + andar de cima menor, puxado para um lado
      volume(-W, W, -H, H, 0, 3.4, false);
      const corte = .62 + .2 * seed, f = k % 4;
      volume(f === 0 ? W - w * corte : -W, f === 1 ? -W + w * corte : W, f === 2 ? H - d * corte : -H, f === 3 ? -H + d * corte : H, 2.95, h, false);
    } else volume(-W, W, -H, H, 0, h, !!tipo);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('cor', new THREE.Float32BufferAttribute(cor, 3)); g.setAttribute('dado', new THREE.Float32BufferAttribute(dado, 4));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: texs[3] }, ...gU },
    vertexShader: `attribute vec3 cor; attribute vec4 dado; varying vec3 vC; varying vec4 vD; varying vec2 vUv; varying vec3 vW;
      void main(){ vC=cor; vD=dado; vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 fogCol,camPos,tint,grade; uniform float fogDen,dusk,sat;
      varying vec3 vC; varying vec4 vD; varying vec2 vUv; varying vec3 vW;
      float h1(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
      void main(){
        vec3 noite=mix(vec3(1.),tint,dusk), c; float modo=floor(vD.w+.5);
        if(modo==1.){ c=texture2D(map,vUv).rgb; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat)*vC*grade*noite; }
        else { c=vC*grade*noite;
          if(modo==0.){
            float andar=floor(vD.y/3.1), cel=floor(vD.x), y=vD.y-andar*3.1; vec2 q=vec2(fract(vD.x),y);
            vec2 aa=vec2(fwidth(vD.x),fwidth(vD.y))+1e-4; float s=h1(vec3(cel,andar,vD.z*91.));
            float larg=mix(.2,.36,s), baixo=s>.72?.15:1.;   // algumas são portas de vidro até o chão
            float j=smoothstep(larg+aa.x,larg-aa.x,abs(q.x-.5))*smoothstep(baixo-aa.y,baixo+aa.y,q.y)*smoothstep(2.35+aa.y,2.35-aa.y,q.y);
            j*=step(.16,s)*(1.-smoothstep(.35,1.1,max(aa.x,aa.y*.5)));
            float acesa=step(.5,h1(vec3(cel+3.,andar,vD.z*57.)))*smoothstep(.3,.62,dusk);
            vec3 vidro=mix(vec3(.07,.085,.10)*mix(1.,.6,dusk),vec3(1.25,.78,.34),acesa);
            c=mix(c,vidro,j);
          }
          c*=.8+.2*smoothstep(0.,2.2,vW.y);
        }
        float d=length(vW-camPos), fd=fogDen*d; c=mix(c,fogCol,1.-exp(-fd*fd));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; scene.add(m); window._casas = m;
} catch (e) { console.warn('casas 3D', e); }

// ---------------------------------------------------------------- textures (canvas)
function canvasTex(cv, srgb = true) { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t; }
function floorCanvas() {
  const pxm = 30, cw = Math.round(FW * pxm), ch = Math.round(FD * pxm);
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d');
  const X = x => (x + HFW) * pxm, Z = z => (z - FZ0) * pxm;
  g.fillStyle = '#c3dfac'; g.fillRect(0, 0, cw, ch);
  g.fillStyle = '#e3e5df';
  for (const l of lounges) g.fillRect(X(l.x - LP / 2), Z(l.z - LP / 2), LP * pxm, LP * pxm);
  for (const b of bistros) g.fillRect(X(b.x - BP / 2), Z(b.z - BP / 2), BP * pxm, BP * pxm);
  g.strokeStyle = 'rgba(90,120,70,.35)'; g.lineWidth = 2;
  for (let x = 0; x <= FW; x += 1) { g.beginPath(); g.moveTo(x * pxm, 0); g.lineTo(x * pxm, ch); g.stroke(); }
  for (let z = 0; z <= FD; z += 1) { g.beginPath(); g.moveTo(0, z * pxm); g.lineTo(cw, z * pxm); g.stroke(); }
  // entrance carpet
  g.fillStyle = '#8f1d1d'; g.fillRect(X(-8.4), Z(FZ1 - 2.15), 4.8 * pxm, 2.15 * pxm);
  // faixa da Área VIP (fundo do salão)
  g.fillStyle = 'rgba(124,196,106,.28)'; g.fillRect(0, Z(VIP0), cw, (FZ1 - VIP0) * pxm);
  const label = (txt, x, z, size) => {
    g.save(); g.translate(X(x), Z(z)); g.font = `900 ${size}px Montserrat`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 14; k > 0; k--) { g.fillStyle = k > 3 ? '#2f5b27' : '#244a1f'; g.fillText(txt, 0, k * 1.3); }
    g.lineWidth = 6; g.strokeStyle = '#2f5b27'; g.strokeText(txt, 0, 0); g.fillStyle = '#ffffff'; g.fillText(txt, 0, 0); g.restore();
  };
  label('LOUNGES', -18.6, -11.6, 44);
  label('BISTRÔS', 19.4, -11.6, 40);
  label('ÁREA VIP', 8.5, (VIP0 + FZ1) / 2 + .6, 130);
  return cv;
}
function stripeCanvas() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = '#f2c318'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#141414';
  for (let i = -6; i < 14; i++) { const x = i * 40; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 20, 0); g.lineTo(x + 20 + 60, 128); g.lineTo(x + 60, 128); g.closePath(); g.fill(); }
  return cv;
}
function ledCanvas() {
  const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 680; const g = cv.getContext('2d');
  // colagem colorida do palco do Ícaro & Gilmar (quadrinhos com corações, violões e retratos) + logo no centro
  g.fillStyle = '#1b1430'; g.fillRect(0, 0, 1600, 680);
  const CORES = ['#5fd0ee', '#ffd23f', '#f6a13a', '#8bdc5a', '#3a8fe0', '#ff7a45', '#63c9bd', '#f7e3a8'];
  let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const T = 136;
  for (let y = 0; y < 680; y += T) for (let x = 0; x < 1600; x += T) {
    const c = CORES[Math.floor(r() * CORES.length)]; g.fillStyle = c; g.fillRect(x + 4, y + 4, T - 8, T - 8);
    g.fillStyle = 'rgba(40,20,10,.75)'; const cx = x + T / 2, cy = y + T / 2, k = Math.floor(r() * 3);
    if (k === 0) { g.beginPath(); g.moveTo(cx, cy + 34); g.bezierCurveTo(cx - 52, cy - 4, cx - 28, cy - 48, cx, cy - 18); g.bezierCurveTo(cx + 28, cy - 48, cx + 52, cy - 4, cx, cy + 34); g.fill(); }
    else if (k === 1) { g.beginPath(); g.ellipse(cx - 8, cy + 18, 24, 30, 0, 0, 6.283); g.fill(); g.fillRect(cx + 4, cy - 50, 11, 64); }
    else { g.beginPath(); g.arc(cx, cy - 10, 26, 0, 6.283); g.fill(); g.fillRect(cx - 34, cy + 22, 68, 30); }
  }
  const rg = g.createRadialGradient(800, 330, 40, 800, 330, 520); rg.addColorStop(0, 'rgba(20,10,30,.92)'); rg.addColorStop(1, 'rgba(20,10,30,0)'); g.fillStyle = rg; g.fillRect(0, 0, 1600, 680);
  const lw = 900, lh = lw * logoImg.height / logoImg.width; g.drawImage(logoImg, 800 - lw / 2, 300 - lh / 2, lw, lh);
  g.font = '800 52px Montserrat'; g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.fillText('ÍCARO & GILMAR · 26.12', 800, 545);
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,.10)'; for (let x = 0; x < 1600; x += 5) g.fillRect(x, 0, 1, 680); for (let y = 0; y < 680; y += 5) g.fillRect(0, y, 1600, 1);
  return cv;
}
function numberAtlas() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 2048; const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cells = [];
  const put = (txt, color, i) => { const cx = (i % 16) * 128, cy = Math.floor(i / 16) * 128;
    g.font = `900 ${txt.length > 2 ? 70 : 92}px Montserrat`;
    if (color == '#ffffff') { g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(txt, cx + 64, cy + 68); }
    g.fillStyle = color; g.fillText(txt, cx + 64, cy + 68); cells.push(i); };
  let i = 0;
  lounges.forEach(l => { l.cell = i; put(String(l.n), TIER[l.tier].text, i++); });
  bistros.forEach(b => { b.cell = i; put(String(b.n), '#16202c', i++); });
  return cv;
}
function latticeTex() { return null; }

// ---------------------------------------------------------------- event model
const anim = []; // functions (t) => void for assembly
const stdMat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: col(c), roughness: .8, metalness: 0 }, o));

// floor
const floorMat = new THREE.MeshStandardMaterial({ map: canvasTex(floorCanvas()), roughness: .92 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(FW, FD).rotateX(-Math.PI / 2), floorMat);
floor.position.set(0, 0.05, FZC); floor.receiveShadow = true; EG.add(floor);
anim.push(t => { const p = eoc((t - 18.7) / 0.9); floor.visible = p > 0.001; floor.scale.set(Math.max(p, .001), 1, Math.max(p, .001)); });
// shadow catcher on the ground around
const catcher = (() => { const s = new THREE.Shape(); s.moveTo(-140, -150); s.lineTo(140, -150); s.lineTo(140, 150); s.lineTo(-140, 150); s.closePath();
  const h = new THREE.Path(); h.moveTo(-30.6, -42.1); h.lineTo(30.6, -42.1); h.lineTo(30.6, 42.1); h.lineTo(-30.6, 42.1); h.closePath(); s.holes.push(h);
  return new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42 })); })();
catcher.position.y = 0.02; catcher.receiveShadow = true; PV.add(catcher);

// fence
{
  const segs = [];
  const addEdge = (ax, az, bx, bz, skip) => { const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 2.0);
    for (let k = 0; k < n; k++) { const u = (k + .5) / n; const x = lerp(ax, bx, u), z = lerp(az, bz, u);
      if (skip && skip(x, z)) continue; segs.push({ x, z, rot: Math.atan2(-(bz - az), bx - ax), len: len / n - 0.06 }); } };
  addEdge(-HFW, FZ0, HFW, FZ0); addEdge(HFW, FZ0, HFW, FZ1); addEdge(HFW, FZ1, -HFW, FZ1, (x) => x > -9 && x < -3); addEdge(-HFW, FZ1, -HFW, FZ0);
  const geo = new THREE.BoxGeometry(1, 1.1, 0.28); geo.translate(0, 0.55, 0);
  const st = canvasTex(stripeCanvas());
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: st, roughness: .6 }), segs.length);
  mesh.castShadow = true; mesh.receiveShadow = true; EG.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  anim.push(t => { segs.forEach((sg, k) => { const pr = clamp((t - 19.2 - k / segs.length * 1.6) / 0.35); const e = pr <= 0 ? 0.0001 : eob(pr);
    q.setFromAxisAngle(V3(0, 1, 0), sg.rot); m.compose(p.set(sg.x, 0, sg.z), q, s.set(sg.len, Math.max(e, 0.0001), 1)); mesh.setMatrixAt(k, m); }); mesh.instanceMatrix.needsUpdate = true; });
}

// stage
const stage = new THREE.Group(); stage.position.set(ST.x, 0, ST.z); EG.add(stage);
const ledTex = canvasTex(ledCanvas());
const ledMat = new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false, color: col('#222') });
let truss, ledWall, beams = [], movers = [];
{
  const plat = new THREE.Group(); stage.add(plat);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(ST.w, ST.h, ST.d), stdMat('#111114', { roughness: .95 })); skirt.position.y = ST.h / 2; skirt.castShadow = skirt.receiveShadow = true; plat.add(skirt);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(ST.w + .1, .06, ST.d + .1), stdMat('#202024', { roughness: .5 })); deck.position.y = ST.h + .03; deck.receiveShadow = true; plat.add(deck);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(ST.w, .22, .05), new THREE.MeshBasicMaterial({ color: col('#ff2a2a'), toneMapped: false })); fascia.position.set(0, ST.h - .15, ST.d / 2 + .03); plat.add(fascia); window._fascia = fascia;
  // stairs at back
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(2, .3 * (i + 1), .4), stdMat('#151518')); s.position.set(-ST.w / 2 + 2, .15 * (i + 1), -ST.d / 2 - 2 + i * .4); plat.add(s); }
  anim.push(t => { const p = eoc((t - 19.8) / 0.8); plat.scale.y = Math.max(p, 0.001); plat.visible = p > 0; });

  // LED wall + frame
  const led = new THREE.Group(); stage.add(led); ledWall = led;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(15, 6.4), ledMat); scr.position.set(0, ST.h + 0.5 + 3.2, -ST.d / 2 + 0.35); led.add(scr);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(15.4, 6.8, .3), stdMat('#0b0b0d')); frame.position.set(0, ST.h + 0.5 + 3.2, -ST.d / 2 + 0.18); frame.castShadow = true; led.add(frame);
  anim.push(t => { const p = eob((t - 21.6) / 0.6); led.scale.set(1, Math.max(p, .001), 1); led.visible = p > 0; });

  // band gear
  const gear = new THREE.Group(); stage.add(gear);
  const riser = new THREE.Mesh(new THREE.BoxGeometry(3.8, .45, 2.6), stdMat('#1a1a1e')); riser.position.set(0, ST.h + .225, -1.6); riser.castShadow = true; gear.add(riser);
  const drumM = stdMat('#c9c9cf', { metalness: .6, roughness: .35 }); const shellM = stdMat('#8a1020', { roughness: .4 });
  const kick = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, .45, 20).rotateX(Math.PI / 2), shellM); kick.position.set(0, ST.h + .45 + .32, -1.3); gear.add(kick);
  [[-.6, .7, -1.1, .2], [.6, .65, -1.2, .22], [-.3, .85, -1.6, .16], [.3, .85, -1.6, .16]].forEach(([x, y, z, r]) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .18, 16), shellM); d.position.set(x, ST.h + .45 + y, z); gear.add(d); });
  [[-1.1, 1.35, -1.0], [1.1, 1.4, -1.1], [.9, 1.15, -1.9]].forEach(([x, y, z]) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .01, 20), stdMat('#b8952e', { metalness: .9, roughness: .3 })); c.position.set(x, ST.h + .45 + y, z); gear.add(c);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, y, 5), drumM); st.position.set(x, ST.h + .45 + y / 2, z); gear.add(st); });
  // two mic stands (dupla) + monitors
  [-1.3, 1.3].forEach(x => { const st = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1.5, 6), drumM); st.position.set(x, ST.h + .75, 2.2); gear.add(st);
    const mic = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), drumM); mic.position.set(x, ST.h + 1.52, 2.25); gear.add(mic);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .02, 12), drumM); base.position.set(x, ST.h + .01, 2.2); gear.add(base); });
  [-3, -1.3, 1.3, 3].forEach(x => { const w = new THREE.Mesh(new THREE.BoxGeometry(.7, .35, .5), stdMat('#121214')); w.position.set(x, ST.h + .17, 3.3); w.rotation.x = -0.35; w.castShadow = true; gear.add(w); });
  // amps / keyboard
  const kb = new THREE.Mesh(new THREE.BoxGeometry(1.3, .1, .35), stdMat('#0d0d0f')); kb.position.set(-4.2, ST.h + .95, -.5); gear.add(kb);
  const kbs = new THREE.Mesh(new THREE.BoxGeometry(.06, .9, .3), drumM); kbs.position.set(-4.2, ST.h + .45, -.5); gear.add(kbs);
  [[4.2, -1.8], [-6, -2.2], [6.4, -2.2]].forEach(([x, z]) => { const a = new THREE.Mesh(new THREE.BoxGeometry(.8, .7, .45), stdMat('#151517')); a.position.set(x, ST.h + .35, z); a.castShadow = true; gear.add(a); });
  anim.push(t => { const p = eoc((t - 22.0) / 0.6); gear.visible = p > 0; gear.position.y = (1 - p) * 3; });

  // fachada temática do Ícaro & Gilmar (post da A6 de 12/12/2026): frontão laranja-caramelo com arco grande,
  // moldura de quadrinhos coloridos + lâmpadas quentes, alas laterais laranja com caixas de som pretas.
  // SEM cobertura e SEM telões laterais (evento dentro do pavilhão coberto — pedido do Rafa, 15/12/2026).
  const FZ = 3.2, FT = 0.5;                       // frente da fachada (z local do palco) e espessura
  const GW = 10.6, EH = 10.2, PK = 13.1;          // meia largura do frontão, altura do beiral e da cumeeira
  const AR = 7.25, AY = 2.3;                      // raio e centro (altura) do arco
  const WX = 17.2, WH = 8.6;                      // alas laterais: até x = ±17,2 m, 8,6 m de altura
  const corkTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d');
    g.fillStyle = '#e8922a'; g.fillRect(0, 0, 512, 512);
    let sd = 19; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5200; i++) { const v = r(); g.fillStyle = v < .55 ? `rgba(150,70,10,${.10 + r() * .22})` : v < .85 ? `rgba(255,190,90,${.10 + r() * .25})` : `rgba(110,45,5,${.18 + r() * .2})`;
      g.beginPath(); g.ellipse(r() * 512, r() * 512, 1 + r() * 5, 1 + r() * 3.2, r() * 3.14, 0, 6.283); g.fill(); }
    const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 3.2, 1 / 3.2); return t; })();
  const fachMat = new THREE.MeshStandardMaterial({ map: corkTex, color: col('#ffffff'), roughness: .9, metalness: 0, emissive: col('#ffffff'), emissiveMap: corkTex, emissiveIntensity: .12 });
  window._fachMat = fachMat;
  const fach = new THREE.Group(); stage.add(fach);
  // frontão com o arco vazado
  { const sh = new THREE.Shape(); sh.moveTo(-GW, 0); sh.lineTo(GW, 0); sh.lineTo(GW, EH); sh.lineTo(0, PK); sh.lineTo(-GW, EH); sh.closePath();
    const h = new THREE.Path(); h.moveTo(-AR, 0.05); h.lineTo(AR, 0.05); h.lineTo(AR, AY);
    for (let k = 1; k <= 40; k++) { const a = Math.PI * k / 40; h.lineTo(AR * Math.cos(a), AY + AR * Math.sin(a)); }
    h.lineTo(-AR, 0.05); sh.holes.push(h);
    const g = new THREE.ExtrudeGeometry(sh, { depth: FT, bevelEnabled: false, curveSegments: 40 });
    // UV em metros (a textura repete a cada 3,2 m)
    const pa = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, pa.getX(i) + pa.getZ(i), pa.getY(i)); uv.needsUpdate = true;
    const m = new THREE.Mesh(g, fachMat); m.position.z = FZ - FT; m.castShadow = m.receiveShadow = true; fach.add(m);
    // friso escuro na borda do arco (dá profundidade)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(AR + .02, .09, 6, 60, Math.PI), stdMat('#5a2a08', { roughness: .8 })); rim.position.set(0, AY, FZ + .02); fach.add(rim);
    [-1, 1].forEach(sg => { const p = new THREE.Mesh(new THREE.BoxGeometry(.18, AY, .1), rim.material); p.position.set(sg * (AR + .02), AY / 2, FZ + .02); fach.add(p); }); }
  // alas laterais (só a "parede" laranja — sem telões)
  [-1, 1].forEach(sg => {
    const w = WX - GW, g = new THREE.BoxGeometry(w, WH, FT);
    const pa = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, pa.getX(i) + pa.getZ(i) + sg * 7, pa.getY(i)); uv.needsUpdate = true;
    const m = new THREE.Mesh(g, fachMat); m.position.set(sg * (GW + w / 2), WH / 2, FZ - FT / 2 - .25); m.castShadow = m.receiveShadow = true; fach.add(m);
    // caixas de som (line array) pretas, coladas no frontão
    const pa2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 5.6, .7), stdMat('#0f0f11', { roughness: .7 })); pa2.position.set(sg * (GW + 1.05), 5.3, FZ + .1); pa2.castShadow = true; fach.add(pa2);
    // treliça prateada em cima da ala
    const tr = new THREE.Mesh(new THREE.BoxGeometry(w + .2, .45, .45), stdMat('#c9cdd3', { metalness: .35, roughness: .38 })); tr.position.set(sg * (GW + w / 2), WH + .25, FZ - .5); fach.add(tr);
  });
  // moldura do arco: quadrinhos coloridos virados para fora + lâmpadas quentes entre eles
  const CARTAS = [['#8fd8f2', '#1f6fa8'], ['#ffd84a', '#c0461b'], ['#f7e8bd', '#d0402a'], ['#f6a13a', '#7a2a0a'], ['#63c9bd', '#1d4f6a'], ['#c5e86c', '#2c6b1f']];
  const cartaMats = CARTAS.map(([fundo, tinta], k) => { const cv = document.createElement('canvas'); cv.width = 96; cv.height = 120; const g = cv.getContext('2d');
    g.fillStyle = '#fff6e0'; g.fillRect(0, 0, 96, 120); g.fillStyle = fundo; g.fillRect(6, 6, 84, 108);
    g.fillStyle = tinta; g.globalAlpha = .9;
    if (k % 3 === 0) { g.beginPath(); g.arc(48, 50, 20, 0, 6.283); g.fill(); g.fillRect(26, 74, 44, 26); }                       // retrato
    else if (k % 3 === 1) { g.beginPath(); g.moveTo(48, 92); g.bezierCurveTo(10, 62, 22, 26, 48, 46); g.bezierCurveTo(74, 26, 86, 62, 48, 92); g.fill(); } // coração
    else { g.beginPath(); g.ellipse(42, 74, 17, 21, 0, 0, 6.283); g.fill(); g.fillRect(52, 18, 8, 56); g.fillStyle = fundo; g.beginPath(); g.arc(42, 72, 6, 0, 6.283); g.fill(); } // violão
    return new THREE.MeshStandardMaterial({ map: canvasTex(cv), roughness: .7, emissive: col('#ffffff'), emissiveMap: canvasTex(cv), emissiveIntensity: .25 }); });
  window._cartaMats = cartaMats;
  const cartaGeo = new THREE.PlaneGeometry(.95, 1.18);
  const lampMat = new THREE.MeshBasicMaterial({ color: col('#ffd08a'), toneMapped: false }); window._lampMat = lampMat;
  const lampGeo = new THREE.BoxGeometry(.2, .62, .12);
  const RM = AR + .78, NT = 27, a0 = -0.16, a1 = Math.PI + 0.16;
  for (let k = 0; k < NT; k++) { const a = lerp(a0, a1, k / (NT - 1));
    const c = new THREE.Mesh(cartaGeo, cartaMats[(k * 5 + (k >> 2)) % cartaMats.length]);
    c.position.set(RM * Math.cos(a), AY + RM * Math.sin(a), FZ + .03); c.rotation.z = a - Math.PI / 2; fach.add(c);
    if (k < NT - 1 && k % 2 === 0) { const b = a + (a1 - a0) / (NT - 1) / 2; const l = new THREE.Mesh(lampGeo, lampMat);
      l.position.set((RM - .1) * Math.cos(b), AY + (RM - .1) * Math.sin(b), FZ + .07); l.rotation.z = b - Math.PI / 2; fach.add(l); } }
  anim.push(t => { const p = eoc((t - 20.4) / 1.2); fach.scale.y = Math.max(p, .001); fach.visible = p > 0; });
  // luzes móveis presas atrás do frontão (sem treliça aparente)
  const mhM = stdMat('#1b1b1f', { metalness: .4, roughness: .4 });
  const rig = new THREE.Group(); stage.add(rig); truss = rig;
  for (let k = 0; k < 8; k++) { const x = -6.3 + k * 1.8; const g = new THREE.Group(); g.position.set(x, 9.0, FZ - 1.0); const body = new THREE.Mesh(new THREE.BoxGeometry(.35, .45, .35), mhM); g.add(body);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.12, 16), new THREE.MeshBasicMaterial({ color: col('#ffffff'), toneMapped: false })); lens.rotation.x = Math.PI / 2; lens.position.y = -.23; g.add(lens); rig.add(g); movers.push({ g, lens, k }); }
  anim.push(t => { const p = eoc((t - 21.2) / .6); rig.visible = p > 0; });
  const paM = stdMat('#0f0f11', { roughness: .7 });
  // subwoofers on the ground in front of the stage
  const subs = new THREE.Group(); stage.add(subs);
  [-1, 1].forEach(sgn => { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.2, .6, .8), paM); s.position.set(sgn * (6.2 + a * 1.22), .3 + b * .61, ST.d / 2 + .6); s.castShadow = true; subs.add(s); } });
  anim.push(t => { const p = eob((t - 21.9) / 0.5); subs.visible = p > 0; subs.position.y = (1 - clamp(p)) * 4; });
}
// light beams
const beamU = [];
{
  const H_ = 24; const geo = new THREE.ConeGeometry(2.6, H_, 28, 1, true); geo.translate(0, -H_ / 2, 0);
  const cols = ['#ffd9a0', '#7fb2ff', '#ff6fb0', '#ffd9a0', '#ffd9a0', '#ff6fb0', '#7fb2ff', '#ffd9a0'];
  movers.forEach(({ g, k }) => {
    const u = { c: { value: col(cols[k]) }, a: { value: 0 }, h: { value: H_ } }; beamU.push(u);
    const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `uniform float h; varying float vL; varying vec3 vN; varying vec3 vV; void main(){ vL=-position.y/h; vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 c; uniform float a; varying float vL; varying vec3 vN; varying vec3 vV; void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float al=pow(1.-vL,1.6)*pow(f,2.2)*a; gl_FragColor=vec4(c*al,al); }` });
    const cone = new THREE.Mesh(geo, mat); cone.position.y = -0.2; g.add(cone); g.userData.cone = cone;
  });
}

// lounges
const lightsOnAt = 22.5;
const instDim = []; // {mesh, base:[Color], kind}
function inst(geo, mat, count, castShadow = true) { const m = new THREE.InstancedMesh(geo, mat, count); m.castShadow = castShadow; m.receiveShadow = true; EG.add(m); return m; }
const deckM = inst(new THREE.BoxGeometry(LD, LH, LD).translate(0, LH / 2, 0), stdMat('#ffffff', { roughness: .55 }), lounges.length);
const seatM = inst(new THREE.BoxGeometry(2.05, .4, .72).translate(0, .2, 0), stdMat('#ffffff', { roughness: .9 }), lounges.length);
const backM = inst(new THREE.BoxGeometry(2.05, .48, .2).translate(0, .24, 0), stdMat('#ffffff', { roughness: .9 }), lounges.length);
const armM = inst(new THREE.BoxGeometry(.2, .58, .72).translate(0, .29, 0), stdMat('#ffffff', { roughness: .9 }), lounges.length * 2);
const ltabM = inst(new THREE.CylinderGeometry(.34, .3, .38, 16).translate(0, .19, 0), stdMat('#ffffff', { roughness: .4, metalness: .1 }), lounges.length);
// bistros
const tileM = inst(new THREE.BoxGeometry(BT, .06, BT).translate(0, .03, 0), stdMat('#ffffff', { roughness: .6 }), bistros.length, false);
const poleM = inst(new THREE.CylinderGeometry(.035, .035, 1.03, 6).translate(0, .515, 0), stdMat('#151515', { metalness: .6, roughness: .4 }), bistros.length);
const topM = inst(new THREE.CylinderGeometry(.36, .36, .035, 20).translate(0, 1.06, 0), stdMat('#f4f4f2', { roughness: .45 }), bistros.length);
const baseM = inst(new THREE.CylinderGeometry(.2, .22, .03, 12).translate(0, .075, 0), stdMat('#151515', { metalness: .6, roughness: .4 }), bistros.length);
const stoolM = inst(new THREE.CylinderGeometry(.16, .15, .06, 12).translate(0, .74, 0), stdMat('#ffffff', { roughness: .6 }), bistros.length * 3);
const slegM = inst(new THREE.CylinderGeometry(.022, .022, .72, 5).translate(0, .36, 0), stdMat('#202020', { metalness: .6 }), bistros.length * 3);
const STOOLS = [[-.5, .18], [.5, .18], [0, .55]];
stoolM.visible = slegM.visible = AJUSTES.banquetasBistro;

lounges.forEach(l => { l.deck = col(TIER[l.tier].deck); l.sofa = col(TIER[l.tier].sofa); l.table = col(l.tier == 'grey' || l.tier == 'black' ? '#e9e4da' : '#2b211b'); });
bistros.forEach(b => { b.deck = col(TIER[b.tier].deck); });

// numbers (merged quads)
const atlasCv = numberAtlas(); const atlasTex = canvasTex(atlasCv);
const labelMat = new THREE.MeshBasicMaterial({ map: atlasTex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const labelGeo = new THREE.BufferGeometry();
{
  const pos = [], uv = [], idx = []; let v = 0;
  const quad = (x, y, z, s, cell) => { const cx = cell % 16, cy = Math.floor(cell / 16); const u0 = cx / 16, u1 = (cx + 1) / 16, v0 = 1 - (cy + 1) / 16, v1 = 1 - cy / 16;
    pos.push(x - s / 2, y, z + s / 2, x + s / 2, y, z + s / 2, x + s / 2, y, z - s / 2, x - s / 2, y, z - s / 2); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
  lounges.forEach(l => quad(l.x, LH + .006, l.z - .74, .95, l.cell));
  bistros.forEach(b => quad(b.x, 1.08, b.z, .48, b.cell));
  labelGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); labelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); labelGeo.setIndex(idx);
}
const labels = new THREE.Mesh(labelGeo, labelMat); labels.renderOrder = 2; EG.add(labels);

// ---------------------------------------------------------------- temporários
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();


// string lights (festoon)
const bulbs = []; const bulbMat = new THREE.MeshBasicMaterial({ color: col('#ffcf7a'), toneMapped: false });
const festoon = new THREE.Group(); EG.add(festoon);
{
  // hung from the pavilion's arched trusses (every 6 m), no poles
  const rowsZ = [-11.35, -5.35, 0.65, 6.65, 12.65, 18.65];   // on the pavilion truss lines
  const wireMat = new THREE.LineBasicMaterial({ color: 0x111111 });
  const bg = new THREE.SphereGeometry(.07, 8, 6);
  const pts = [];
  rowsZ.forEach(z => {
    const line = []; const N = 34; for (let k = 0; k <= N; k++) { const u = k / N; const x = lerp(-22, 22, u); const y = 7.55 - 1.35 * Math.sin(Math.PI * u); line.push(V3(x, y, z)); if (k > 0 && k < N) pts.push(V3(x, y - .12, z)); }
    festoon.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), wireMat));
    });
  const bm = new THREE.InstancedMesh(bg, bulbMat, pts.length); pts.forEach((p, i) => { _m.compose(p, _q.identity(), _s.set(1, 1, 1)); bm.setMatrixAt(i, _m); }); festoon.add(bm);
  anim.push(t => { const p = eoc((t - 22.2) / 0.6); festoon.visible = AJUSTES.varalDeLuzes && p > 0; festoon.position.y = (1 - p) * 8; });
}

// ---------------------------------------------------------------- covered pavilion (modelled after the production team's videos)
// barrel-vault steel roof (light grey outside), black arched lattice trusses + purlins inside, inclined concrete blades
// under the eaves, polished concrete floor, paver strips along the sides, clad gable tops, white service block.
const PHL = 42, PHW = 25, PR = 39.56, PYC = -24.06;
const roofY = x => PYC + Math.sqrt(PR * PR - x * x);
const thE = Math.asin(PHW / PR), thR = Math.asin((PHW + .7) / PR);
const SKIN = new THREE.Group(); PV.add(SKIN);   // roof sheets: lifts & fades to reveal the event
const SKEL = new THREE.Group(); PV.add(SKEL);   // trusses, purlins, gables: ghosted during the reveal
const skinMats = [], skelMats = [];
function texRep(cv, rx, ry) { const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; }
function noiseFill(g, w, h, base, amp, n, rmin, rmax, seed0 = 3) {
  let s = seed0; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = (r() - .5) * amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.beginPath(); g.arc(r() * w, r() * h, rmin + r() * (rmax - rmin), 0, 6.283); g.fill(); }
}
const concreteTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d');
  noiseFill(g, 512, 512, '#b9bab6', .07, 900, 6, 60, 11);
  g.strokeStyle = 'rgba(70,70,70,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 1); g.lineTo(512, 1); g.moveTo(1, 0); g.lineTo(1, 512); g.moveTo(0, 257); g.lineTo(512, 257); g.moveTo(257, 0); g.lineTo(257, 512); g.stroke();
  return texRep(cv, 50 / 12, 85 / 12); })();
const paverTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  g.fillStyle = '#8e877c'; g.fillRect(0, 0, 256, 256); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const U = 16; // herringbone: 2:1 bricks
  for (let i = -20; i < 40; i++) for (let j = -20; j < 40; j++) { const x = (i - j) * U, y = (i + j) * U; const c = 168 + (r() - .5) * 26;
    g.fillStyle = `rgb(${c + 6},${c},${c - 10})`;
    if ((i + j) % 2 == 0) g.fillRect(x + 1, y + 1, 2 * U - 2, U - 2); else g.fillRect(x + 1, y + 1, U - 2, 2 * U - 2); }
  return texRep(cv, 5.5 / 2, 86 / 2); })();
const seamTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 512; const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 512);
  for (let k = 0; k < 8; k++) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(0, k * 64, 64, 3); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, k * 64 + 3, 64, 2); }
  return texRep(cv, 1 / 8, 1 / 4.8); })();
const ribTex = (() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 64); for (let k = 0; k < 16; k++) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(k * 16, 0, 4, 64); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(k * 16 + 4, 0, 2, 64); }
  return texRep(cv, 1 / 4, 1 / 4); })();

// floor: polished concrete + paver strips
{ const slab = new THREE.Mesh(new THREE.PlaneGeometry(PHW * 2, PHL * 2 + 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: concreteTex, color: col('#fff3e6'), roughness: .32, metalness: 0 }));
  slab.receiveShadow = true; PV.add(slab);
  [-1, 1].forEach(sg => { const p = new THREE.Mesh(new THREE.PlaneGeometry(5.6, PHL * 2 + 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: paverTex, roughness: .95 }));
    p.position.set(sg * (PHW + 2.8), 0.005, 0); p.receiveShadow = true; PV.add(p); }); }

// inclined concrete blades (one per truss line, both sides)
{ const sh = new THREE.Shape(); const u0 = -1.4, u1 = 0.7;
  sh.moveTo(4.0, 0); sh.lineTo(u1, roofY(PHW + u1) - .05);
  for (let k = 1; k <= 8; k++) { const u = lerp(u1, u0, k / 8); sh.lineTo(u, roofY(PHW + u) - .05); }
  sh.quadraticCurveTo(2.35, 3.1, 1.5, 0); sh.lineTo(4.0, 0);
  const one = new THREE.ExtrudeGeometry(sh, { depth: .45, bevelEnabled: false, curveSegments: 18 }); one.translate(PHW, 0, -.225);
  const list = []; for (let k = 0; k <= 14; k++) list.push(one.clone().translate(0, 0, -PHL + 6 * k));
  const g = mergeGeometries(list.map(x => x.toNonIndexed ? (x.index ? x.toNonIndexed() : x) : x)); g.clearGroups(); g.computeVertexNormals();
  const finMat = new THREE.MeshStandardMaterial({ color: col('#b4b3ad'), roughness: .88 });
  [-1, 1].forEach(sg => { const f = new THREE.Mesh(g, finMat); f.scale.x = sg; f.castShadow = f.receiveShadow = true; PV.add(f); }); }

// white service block at the east end
{ const b = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 6), stdMat('#eceeed', { roughness: .7 })); b.position.set(13, 2.1, 37.5); b.castShadow = b.receiveShadow = true; PV.add(b);
  const d = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), stdMat('#2b2e33')); d.position.set(11, 1.2, 34.49); d.rotation.y = Math.PI; PV.add(d); }

// roof skin (outside light grey standing seam, inside darker sheet)
function arcSurface(r, th0, th1, z0, z1, nth) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= nth; i++) { const th = lerp(th0, th1, i / nth), s = Math.sin(th), c = Math.cos(th);
    for (const z of [z0, z1]) { pos.push(r * s, PYC + r * c, z); nor.push(s, c, 0); uv.push(r * th, z); } }
  for (let i = 0; i < nth; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const skinGeo = arcSurface(PR, -thR, thR, -PHL - .5, PHL + .5, 72);
{ const outM = new THREE.MeshStandardMaterial({ color: col('#f6f7f8'), map: seamTex, roughness: .5, metalness: .04, emissive: col('#23262a'), transparent: true, side: THREE.FrontSide });
  const inM = new THREE.MeshStandardMaterial({ color: col('#9aa0a6'), roughness: .75, metalness: .1, transparent: true, side: THREE.BackSide });
  skinMats.push(outM, inM); SKIN.add(new THREE.Mesh(skinGeo, outM), new THREE.Mesh(skinGeo, inM));
  const trimM = new THREE.MeshStandardMaterial({ color: col('#c4c8cc'), roughness: .5, metalness: .2, transparent: true }); skinMats.push(trimM);
  [-1, 1].forEach(sg => { const tr = new THREE.Mesh(new THREE.BoxGeometry(.18, .55, PHL * 2 + 1), trimM); tr.position.set(sg * (PHW + .72), roofY(PHW + .7) - .2, 0); SKIN.add(tr); });
  // arched end trims
  const et = []; for (let i = 0; i < 40; i++) { const a = lerp(-thR, thR, i / 40), b = lerp(-thR, thR, (i + 1) / 40);
    for (const z of [-PHL - .5, PHL + .5]) { const A = V3(PR * Math.sin(a), PYC + PR * Math.cos(a), z), B = V3(PR * Math.sin(b), PYC + PR * Math.cos(b), z);
      const bx = new THREE.BoxGeometry(A.distanceTo(B) + .05, .4, .14); bx.rotateZ(Math.atan2(B.y - A.y, B.x - A.x)); bx.translate((A.x + B.x) / 2, (A.y + B.y) / 2 - .12, z); et.push(bx); } }
  SKIN.add(new THREE.Mesh(mergeGeometries(et), trimM)); }

// steel skeleton: arched lattice trusses, longitudinal trusses, purlins, eave beams
{ const rods = [];
  const ap = (th, rr, z) => V3(rr * Math.sin(th), PYC + rr * Math.cos(th), z);
  const NS = 36, rT = PR - .24, rB = PR - 1.2;
  for (let k = 0; k <= 14; k++) { const z = -PHL + 6 * k;
    for (let i = 0; i < NS; i++) { const a = lerp(-thE, thE, i / NS), b = lerp(-thE, thE, (i + 1) / NS);
      rods.push([ap(a, rT, z), ap(b, rT, z), .075], [ap(a, rB, z), ap(b, rB, z), .075], [ap(a, i % 2 ? rT : rB, z), ap(b, i % 2 ? rB : rT, z), .04]); }
    rods.push([ap(-thE, rB, z), ap(-thE, rT, z), .05], [ap(thE, rB, z), ap(thE, rT, z), .05]); }
  for (const th of [-.38, 0, .38]) { const n = 56;
    for (let i = 0; i < n; i++) { const z0 = lerp(-PHL, PHL, i / n), z1 = lerp(-PHL, PHL, (i + 1) / n);
      rods.push([ap(th, rT - .06, z0), ap(th, rT - .06, z1), .06], [ap(th, rB, z0), ap(th, rB, z1), .06], [ap(th, i % 2 ? rT - .06 : rB, z0), ap(th, i % 2 ? rB : rT - .06, z1), .035]); } }
  for (let j = 0; j <= 26; j++) { const th = lerp(-thE, thE, j / 26); rods.push([ap(th, PR - .11, -PHL - .3), ap(th, PR - .11, PHL + .3), .055]); }
  // X bracing in the end bays (roof plane)
  for (const [za, zb] of [[-PHL, -PHL + 6], [PHL - 6, PHL]]) for (let j = 0; j < 6; j++) { const a = lerp(-thE, thE, j / 6), b = lerp(-thE, thE, (j + 1) / 6);
    rods.push([ap(a, rT, za), ap(b, rT, zb), .03], [ap(b, rT, za), ap(a, rT, zb), .03]); }
  const skM = new THREE.MeshStandardMaterial({ color: col('#26292d'), roughness: .55, metalness: .45, transparent: true }); skelMats.push(skM);
  const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5), skM, rods.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  rods.forEach(([a, b, r], i) => { const d = b.clone().sub(a); const len = d.length(); q.setFromUnitVectors(V3(0, 1, 0), d.normalize()); m.compose(a.clone().add(b).multiplyScalar(.5), q, sc.set(r, len, r)); tm.setMatrixAt(i, m); });
  SKEL.add(tm);
  // eave beams
  [-1, 1].forEach(sg => { const e = new THREE.Mesh(new THREE.BoxGeometry(.32, .7, PHL * 2 + .4), skM); e.position.set(sg * PHW, roofY(PHW) - .55, 0); SKEL.add(e); });
  // gable ends: cladding above 5 m, dark steel grid, open below
  const gs = new THREE.Shape(); gs.moveTo(-PHW, 5.0); gs.lineTo(PHW, 5.0);
  for (let k = 0; k <= 48; k++) { const x = lerp(PHW, -PHW, k / 48); gs.lineTo(x, roofY(x) - .05); }
  const gGeo = new THREE.ShapeGeometry(gs);
  const panM = new THREE.MeshStandardMaterial({ color: col('#a7adb2'), map: ribTex, roughness: .6, metalness: .15, side: THREE.DoubleSide, transparent: true }); skelMats.push(panM);
  const steel = [];
  for (const z of [-PHL, PHL]) { const p = new THREE.Mesh(gGeo, panM); p.position.z = z; SKEL.add(p);
    const zo = z + Math.sign(z) * .22;
    for (let k = 0; k <= 8; k++) { const x = -PHW + 6.25 * k; const h = roofY(Math.min(Math.abs(x), PHW)) - .3; steel.push(new THREE.BoxGeometry(.34, h, .34).translate(x, h / 2, zo)); }
    for (const y of [5.0, 7.7, 10.4, 13.1]) { const xm = Math.sqrt(PR * PR - Math.pow(y + .4 - PYC, 2)); steel.push(new THREE.BoxGeometry(2 * xm, y == 5 ? .42 : .2, .26).translate(0, y, zo)); } }
  SKEL.add(new THREE.Mesh(mergeGeometries(steel), skM));
  // shadow proxy: the covered area always casts the roof's shadow (even while the roof is lifted away for the reveal)
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const pr = new THREE.Mesh(skinGeo, proxyMat); pr.castShadow = true; PV.add(pr);
  for (const z of [-PHL, PHL]) { const p = new THREE.Mesh(gGeo, proxyMat); p.position.z = z; p.castShadow = true; PV.add(p); }
}
function setRoof(skinOp, skelOp, lift) {
  SKIN.visible = skinOp > 0.004; SKIN.position.y = lift; skinMats.forEach(m => { m.opacity = skinOp; m.depthWrite = skinOp > 0.5; });
  SKEL.visible = skelOp > 0.004; skelMats.forEach(m => { m.opacity = skelOp; m.depthWrite = skelOp > 0.5; });
}

// selection markers (frame + beam)
const selGroup = new THREE.Group(); EG.add(selGroup);
const selFrameMat = new THREE.MeshBasicMaterial({ color: col('#ffd23f'), toneMapped: false, transparent: true });
const selFrame = new THREE.Group(); selGroup.add(selFrame);
for (let k = 0; k < 4; k++) selFrame.add(new THREE.Mesh(new THREE.BoxGeometry(1, .12, .12), selFrameMat));
const selBeamU = { a: { value: 0 } };
const selBeam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 32, 1, true).translate(0, 7, 0), new THREE.ShaderMaterial({ uniforms: selBeamU, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying float vY; void main(){ vY=position.y/14.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float a; varying float vY; void main(){ float al=pow(1.-vY,2.)*a*.55; gl_FragColor=vec4(vec3(1.,.83,.25)*al,al); }` }));
selGroup.add(selBeam);
function setSelGeom(type, idx) {
  const it = type == 'L' ? lounges[idx] : bistros[idx]; const s = (type == 'L' ? LD : BT) + .18; const y = type == 'L' ? LH + .07 : .1;
  selGroup.position.set(it.x, 0, it.z);
  const [a, b, c, d] = selFrame.children;
  a.scale.set(s, 1, 1); a.position.set(0, y, -s / 2); b.scale.set(s, 1, 1); b.position.set(0, y, s / 2);
  c.scale.set(s, 1, 1); c.rotation.y = Math.PI / 2; c.position.set(-s / 2, y, 0); d.scale.set(s, 1, 1); d.rotation.y = Math.PI / 2; d.position.set(s / 2, y, 0);
  selBeam.scale.set(s * .62, 1, s * .62);
}

// ============================================================================
// interativo: lugares, disponibilidade ao vivo, câmera livre, ficha, vista do lugar
// ============================================================================

// categorias do Vai de Ingresso (preço do lote atual chega ao vivo; estes são só o ponto de partida)
const CATS = {
  'lounge-black':    { nome: 'Lounge Black', setor: 'lounge', cor: '#141416', deck: '#18181a', sofa: '#0e0e10', mesa: '#e9e4da', preco: 925, lote: '1º Lote' },
  'lounge-diamante': { nome: 'Lounge Diamante', setor: 'lounge', cor: '#5b6068', deck: '#55585c', sofa: '#2a2b2e', mesa: '#e9e4da', preco: 710, lote: '1º Lote' },
  'lounge-gold':     { nome: 'Lounge Gold', setor: 'lounge', cor: '#e09b1f', deck: '#e09b1f', sofa: '#f1eee6', mesa: '#2b211b', preco: 600, lote: '1º Lote' },
  'lounge-prata':    { nome: 'Lounge Prata', setor: 'lounge', cor: '#d9dcdf', deck: '#f3f3f1', sofa: '#d8d2c8', mesa: '#2b211b', preco: 550, lote: '1º Lote', clara: true },
  'bistro-verde':    { nome: 'Bistrô Verde', setor: 'bistro', cor: '#39bd3f', deck: '#39bd3f', preco: 490, lote: '1º Lote' },
  'bistro-roxo':     { nome: 'Bistrô Roxo', setor: 'bistro', cor: '#c86ab0', deck: '#d880b4', preco: 385, lote: '1º Lote' },
  'bistro-azul':     { nome: 'Bistrô Azul', setor: 'bistro', cor: '#2f6fd8', deck: '#2f6fd8', preco: 330, lote: '1º Lote' },
  'bistro-laranja':  { nome: 'Bistrô Laranja', setor: 'bistro', cor: '#ea5a1d', deck: '#ea5a1d', preco: 275, lote: '1º Lote' },
  'vip':             { nome: 'Área VIP', setor: 'vip', cor: '#7cc46a', preco: 145, lote: '2º Lote' },
};
const SETORES = {
  lounge: { nome: 'Lounges', um: 'Lounge', pessoas: 12, cor: '#e09b1f', txt: 'Lounge reservado para 12 pessoas, com garçons e banheiros exclusivos. A compra de 1 lounge inclui 12 ingressos.' },
  bistro: { nome: 'Bistrôs', um: 'Bistrô', pessoas: 6, cor: '#d880b4', txt: 'Mesa alta para 6 pessoas, com atendimento de garçons e banheiros exclusivos. A compra de 1 bistrô inclui 6 ingressos.' },
  vip:    { nome: 'Área VIP', um: 'Área VIP', pessoas: 1, cor: '#7cc46a', txt: 'Pista no fundo do salão, atrás dos lounges e bistrôs, com bares e banheiros exclusivos. Ingresso individual.' },
};
// categoria de cada lugar segundo o Vai de Ingresso em 11/12 (atualizada pelos dados ao vivo)
const catInicial = (tipo, n) => {
  if (tipo === 'l') {
    if ([4, 5, 6, 11, 12, 13].includes(n)) return 'lounge-black';
    const l = lounges[n - 1]; if (l.tier === 'white') return 'lounge-prata'; if (l.tier === 'gold') return 'lounge-gold';
    return 'lounge-diamante';
  }
  if ((n >= 1 && n <= 5) || (n >= 8 && n <= 12) || (n >= 16 && n <= 20)) return 'bistro-verde';
  if (n >= 112 && n !== 126) return 'bistro-laranja';
  if (n >= 57 && n <= 111) return 'bistro-azul';
  return 'bistro-roxo';
};
const lugares = [];
lounges.forEach((l, i) => lugares.push({ id: 'l' + l.n, tipo: 'l', num: l.n, idx: i, it: l, cat: catInicial('l', l.n), pessoas: 12 }));
bistros.forEach((b, i) => lugares.push({ id: 'b' + b.n, tipo: 'b', num: b.n, idx: i, it: b, cat: catInicial('b', b.n), pessoas: 6 }));
const porId = new Map(lugares.map(x => [x.id, x]));
const nomeLugar = x => (x.tipo === 'l' ? 'Lounge ' : 'Bistrô ') + x.num;
const setorDe = x => (x.tipo === 'l' ? 'lounge' : 'bistro');
const reais = v => v == null ? '—' : 'R$ ' + Math.round(v).toLocaleString('pt-BR');

// ---------------------------------------------------------------- montagem (posições) e pintura (cores)
function posiciona(t) {
  lounges.forEach((l, i) => {
    const pr = clamp((t - 20.7 - l.r * 0.2 - l.c * 0.04) / 0.5); const vis = pr > 0;
    const y0 = (1 - eoc(pr)) * 5, sc = vis ? 0.75 + 0.25 * eob(pr) : 0.0001;
    _q.identity();
    _m.compose(_p.set(l.x, y0, l.z), _q, _s.set(sc, sc, sc)); deckM.setMatrixAt(i, _m);
    _m.compose(_p.set(l.x, y0 + LH * sc, l.z + .72 * sc), _q, _s); seatM.setMatrixAt(i, _m);
    _m.compose(_p.set(l.x, y0 + (LH + .4) * sc, l.z + 1.05 * sc), _q, _s); backM.setMatrixAt(i, _m);
    for (const k of [0, 1]) { _m.compose(_p.set(l.x + (k ? 1 : -1) * 1.0 * sc, y0 + LH * sc, l.z + .72 * sc), _q, _s); armM.setMatrixAt(i * 2 + k, _m); }
    _m.compose(_p.set(l.x, y0 + LH * sc, l.z - .05 * sc), _q, _s); ltabM.setMatrixAt(i, _m);
  });
  bistros.forEach((b, i) => {
    const pr = clamp((t - 21.1 - b.r * 0.12 - b.i * 0.03) / 0.45); const vis = pr > 0;
    const drop = (1 - eoc(pr)) * 4, sc = vis ? 0.75 + 0.25 * eob(pr) : 0.0001;
    _q.identity();
    _m.compose(_p.set(b.x, drop, b.z), _q, _s.set(sc, sc, sc)); tileM.setMatrixAt(i, _m);
    for (const M of [poleM, topM, baseM]) M.setMatrixAt(i, _m);
    STOOLS.forEach(([dx, dz], k) => { _m.compose(_p.set(b.x + dx * sc, drop, b.z + dz * sc), _q, _s); stoolM.setMatrixAt(i * 3 + k, _m); slegM.setMatrixAt(i * 3 + k, _m); });
  });
  for (const M of [deckM, seatM, backM, armM, ltabM, tileM, poleM, topM, baseM, stoolM, slegM]) M.instanceMatrix.needsUpdate = true;
  labelMat.opacity = ss(23.6, 24.4, t);
}

let comVendas = false, selId = null, hoverId = null, filtro = null;   // filtro: { cat } | { setor } | { setor, livres:true }
const confere = x => !filtro || ((!filtro.cat || x.cat === filtro.cat) && (!filtro.setor || setorDe(x) === filtro.setor) && (!filtro.livres || x.estado === 'livre'));
const C_OCUP = col('#6f7680'), C_BRANCO = col('#ffffff'), C_OURO = col('#ffe27a');
const ocupado = x => comVendas && x.estado && x.estado !== 'livre';
function cor(x, hex) {
  _c.set(hex);
  if (ocupado(x)) _c.lerp(C_OCUP, 0.8);
  if (filtro && !confere(x)) _c.multiplyScalar(0.4);
  if (x.id === hoverId && x.id !== selId) _c.lerp(C_BRANCO, 0.3);
  else if (hoverCat && x.cat === hoverCat && x.id !== selId) _c.lerp(C_BRANCO, 0.2);
  if (x.id === selId) _c.lerp(C_OURO, 0.32);
  return _c;
}
// moldura amarela no chão de cada lugar livre (dá para ver de longe)
const haloGeo = (() => { const s = new THREE.Shape(); s.moveTo(-.5, -.5); s.lineTo(.5, -.5); s.lineTo(.5, .5); s.lineTo(-.5, .5); s.closePath();
  const h = new THREE.Path(), k = .41; h.moveTo(-k, -k); h.lineTo(-k, k); h.lineTo(k, k); h.lineTo(k, -k); h.closePath(); s.holes.push(h);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); })();
const haloMat = new THREE.MeshBasicMaterial({ color: col('#ffd23f'), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
const halo = new THREE.InstancedMesh(haloGeo, haloMat, lugares.length); halo.renderOrder = 3; EG.add(halo);
let haloPronto = false;
function pinta() {
  lugares.forEach((x, ix) => {
    const C = CATS[x.cat] || CATS['lounge-diamante'];
    if (x.tipo === 'l') { const i = x.idx;
      deckM.setColorAt(i, cor(x, C.deck)); seatM.setColorAt(i, cor(x, C.sofa)); backM.setColorAt(i, cor(x, C.sofa));
      armM.setColorAt(i * 2, cor(x, C.sofa)); armM.setColorAt(i * 2 + 1, cor(x, C.sofa)); ltabM.setColorAt(i, cor(x, C.mesa));
    } else { const i = x.idx;
      tileM.setColorAt(i, cor(x, C.deck)); topM.setColorAt(i, cor(x, '#f4f4f2'));
      for (let k = 0; k < 3; k++) stoolM.setColorAt(i * 3 + k, cor(x, x.it.r < 6 ? '#f2f2f0' : '#1c1c1e'));
    }
    const livre = comVendas && x.estado === 'livre' && haloPronto && confere(x);
    const s = livre ? (x.tipo === 'l' ? LD + .34 : BT + .26) : 0.0001;
    _m.compose(_p.set(x.it.x, x.tipo === 'l' ? LH + .012 : .075, x.it.z), _q.identity(), _s.set(s, 1, s)); halo.setMatrixAt(ix, _m);
    const t = x.tag; if (t) { t.classList.toggle('livre', comVendas && x.estado === 'livre'); t.classList.toggle('ocupado', comVendas && x.estado === 'ocupado');
      t.classList.toggle('bloqueado', comVendas && x.estado === 'bloqueado'); t.classList.toggle('sel', x.id === selId); }
  });
  for (const M of [deckM, seatM, backM, armM, ltabM, tileM, topM, stoolM]) if (M.instanceColor) M.instanceColor.needsUpdate = true;
  halo.instanceMatrix.needsUpdate = true;
  for (const p of PILULAS) p.el.classList.toggle('apagada', !!filtro && !!p.setor && filtro.setor !== p.setor && !(filtro.cat && CATS[filtro.cat].setor === p.setor));
  document.querySelectorAll('.setor').forEach(b => b.setAttribute('aria-pressed', !!filtro && (b.dataset.chave === filtro.cat || (b.dataset.chave === filtro.setor && !filtro.cat))));
  document.querySelectorAll('.sugestoes button').forEach(b => b.classList.toggle('on', !!filtro?.livres && b.dataset.livres === filtro.setor));
}

// alvos de toque invisíveis (um bloco por lugar)
const pickMat = new THREE.MeshBasicMaterial({ visible: false });
const pickL = new THREE.InstancedMesh(new THREE.BoxGeometry(LP - .1, 1.5, LP - .1).translate(0, .75, 0), pickMat, lounges.length);
const pickB = new THREE.InstancedMesh(new THREE.BoxGeometry(BP - .04, 1.3, BP - .04).translate(0, .65, 0), pickMat, bistros.length);
lounges.forEach((l, i) => { _m.makeTranslation(l.x, 0, l.z); pickL.setMatrixAt(i, _m); });
bistros.forEach((b, i) => { _m.makeTranslation(b.x, 0, b.z); pickB.setMatrixAt(i, _m); });
EG.add(pickL, pickB); pickL.computeBoundingSphere(); pickB.computeBoundingSphere();
const pickVip = new THREE.Mesh(new THREE.BoxGeometry(FW - 1, 2, FZ1 - VIP0).translate(0, 1, (FZ1 + VIP0) / 2), pickMat); EG.add(pickVip);
const pavPick = new THREE.Mesh(new THREE.BoxGeometry(PHW * 2, 16, PHL * 2), pickMat); pavPick.position.y = 8; PV.add(pavPick);

// ---------------------------------------------------------------- marcadores HTML
const tela2 = { w: 1, h: 1 };
const camada = $('camada');
const _v = new THREE.Vector3();
function naTela(p) { _v.copy(p).project(camera); return { x: (_v.x * .5 + .5) * tela2.w, y: (-_v.y * .5 + .5) * tela2.h, ok: _v.z < 1 && _v.z > -1 && Math.abs(_v.x) < 1.15 && Math.abs(_v.y) < 1.15 }; }
function poe(el, p, mostrar = true) {
  const s = mostrar ? naTela(p) : null;
  if (!s || !s.ok) { if (el._vis !== false) { el.style.visibility = 'hidden'; el._vis = false; } return false; }
  if (el._vis !== true) { el.style.visibility = 'visible'; el._vis = true; }
  const tr = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-100%)`;
  if (el._tr !== tr) { el.style.transform = tr; el._tr = tr; }
  return true;
}
for (const x of lugares) {
  const el = document.createElement('div'); el.className = 'num'; el.textContent = x.num; el.dataset.id = x.id; el.style.visibility = 'hidden';
  camada.appendChild(el); x.tag = el;
  x.ancora = x.tipo === 'l' ? LW(x.it.x, LH + 1.3, x.it.z) : LW(x.it.x, 1.5, x.it.z);
  x.topo = x.tipo === 'l' ? LW(x.it.x, LH, x.it.z) : LW(x.it.x, 1.08, x.it.z);
}
const PILULAS = [
  { txt: 'PALCO', cls: 'palco', p: LW(ST.x, 14.6, ST.z), acao: () => vista('palco', 1300) },
  { txt: 'LOUNGES', setor: 'lounge', c: '#e09b1f', p: LW(-10, 3.4, 14), acao: () => escolheSetor('lounge') },
  { txt: 'BISTRÔS', setor: 'bistro', c: '#d880b4', p: LW(13.8, 3.4, 14), acao: () => escolheSetor('bistro') },
  { txt: 'ÁREA VIP', setor: 'vip', c: '#7cc46a', p: LW(-2, 1.4, (VIP0 + FZ1) / 2), acao: () => escolheSetor('vip') },
];
for (const p of PILULAS) {
  const el = document.createElement('button'); el.className = 'pilula' + (p.cls ? ' ' + p.cls : ''); el.style.visibility = 'hidden';
  el.innerHTML = (p.c ? `<i style="--c:${p.c}"></i>` : '') + p.txt; el.addEventListener('click', e => { e.stopPropagation(); p.acao(); }); camada.appendChild(el); p.el = el;
}
const MARCOS = [
  { el: null, html: '<small>CONDOMÍNIO</small>PORTO RICO RESORT', p: condoCenter.clone().setY(30), de: 0.4, ate: 2.6 },
  { el: null, html: '<small>SEXTOU BB · 26.12</small>LOCAL DO EVENTO', p: PW(0, 17, 0), de: 2.2, ate: 4.4 },
];
for (const m of MARCOS) { const el = document.createElement('div'); el.className = 'marco'; el.innerHTML = `<span>${m.html}</span>`; camada.appendChild(el); m.el = el; }
camada.addEventListener('click', e => { const id = e.target?.dataset?.id; if (id) abreLugar(id); });

// ---------------------------------------------------------------- câmera: órbita livre + voos
const ctl = new OrbitControls(camera, canvas);
ctl.enableDamping = true; ctl.dampingFactor = 0.085; ctl.screenSpacePanning = false; ctl.zoomToCursor = !CELULAR;
const ORBITA_MAPA = { minDistance: 4, maxDistance: 1700, minPolarAngle: 0.04, maxPolarAngle: Math.PI * 0.46, enableZoom: true, enablePan: true, rotateSpeed: 0.85 };
const ORBITA_OLHO = { minDistance: 0.79, maxDistance: 0.81, minPolarAngle: Math.PI * 0.3, maxPolarAngle: Math.PI * 0.64, enableZoom: false, enablePan: false, rotateSpeed: -0.42 };
Object.assign(ctl, ORBITA_MAPA); ctl.enabled = false;
const FOV = camera.fov;
const VL = (pos, alvo) => ({ pos: LW(...pos), alvo: LW(...alvo) });
const VISTAS = {
  geral: CELULAR ? VL([-30, 96, 112], [-1, 0, 12]) : VL([-48, 62, 90], [0, 0, 13]),
  lounge: CELULAR ? VL([-4, 62, 72], [-10.5, 0, 13]) : VL([-2, 40, 58], [-10.5, 0, 13]),
  bistro: CELULAR ? VL([8, 60, 72], [13.8, 0, 13]) : VL([10, 38, 58], [13.8, 0, 13]),
  vip: CELULAR ? VL([-2, 22, 82], [-1, 1, VIP0 + 2]) : VL([-2, 15, 70], [-1, 1, VIP0 + 2]),
  palco: CELULAR ? VL([0, 9, 16], [ST.x, 4.6, ST.z]) : VL([0, 7, 10], [ST.x, 4.6, ST.z]),
  condominio: { pos: V3(-1180, 560, 260), alvo: V3(40, 0, -40) },
};
let voo = null;
function voa(pos, alvo, ms = 1300) {
  const d = camera.position.distanceTo(pos);
  voo = { p0: camera.position.clone(), a0: ctl.target.clone(), p1: pos.clone(), a1: alvo.clone(), t0: performance.now(), ms: d > 400 ? Math.max(ms, 2600) : ms, arco: d > 400 ? d * 0.18 : 0 };
}
const vista = (nome, ms) => voa(VISTAS[nome].pos, VISTAS[nome].alvo, ms);
ctl.addEventListener('start', () => { voo = null; recolheFicha(); esconderDica(); });

// abertura de drone (mesmo trajeto do vídeo): condomínio → local do evento → pavilhão coberto → telhado abre
const K = [];
const key = (t, p, l, fov, stop = false) => K.push({ t, p, l, fov, stop });
// 15/12/2026 (Rafa): passada breve pelo condomínio → entra no pavilhão pelo fundo (Área VIP) → passa pelos lounges →
// sobe por cima do palco → desce pelos bistrôs → termina na vista geral do fundo (mapa completo)
key(0, V3(-1250, 520, 150), V3(60, 0, -60), FOV + 4);
key(2.4, V3(-780, 330, 420), V3(-254, 0, 566), FOV + 2);
key(4.4, LW(-150, 90, 62), LW(0, 2, 16), FOV);
key(6.4, LW(-40, 26, 66), LW(0, 2, 30), FOV);
key(8.4, LW(-4, 12, 52), LW(-3, 1, 26), FOV);
key(10.4, LW(-15, 9, 24), LW(-11, 1, 6), FOV);
key(12.4, LW(-4, 15, 0), LW(ST.x, 6, ST.z), FOV);
key(14.2, LW(1, 27, -25), LW(8, 1, 12), FOV);
key(16.2, LW(27, 14, 8), LW(12, 1, 22), FOV);
key(18.6, VISTAS.geral.pos, VISTAS.geral.alvo, FOV, true);
K.forEach((k, i) => {
  const tan = prop => { if (k.stop || i == 0 || i == K.length - 1) return prop == 'fov' ? 0 : V3(0, 0, 0); const a = K[i - 1], b = K[i + 1], dt = b.t - a.t;
    return prop == 'fov' ? (b.fov - a.fov) / dt : b[prop].clone().sub(a[prop]).multiplyScalar(1 / dt); };
  k.mp = tan('p'); k.ml = tan('l'); k.mf = tan('fov');
  if (i > 0 && i < K.length - 1 && !k.stop) for (const pr of ['p', 'l']) {
    const a = K[i - 1], b = K[i + 1]; const v1 = k[pr].distanceTo(a[pr]) / (k.t - a.t), v2 = b[pr].distanceTo(k[pr]) / (b.t - k.t);
    const lim = 1.25 * Math.min(v1, v2); const m = pr == 'p' ? k.mp : k.ml; if (m.length() > lim) m.setLength(lim); }
});
function camAt(t) {
  if (t <= K[0].t) return { p: K[0].p.clone(), l: K[0].l.clone(), fov: K[0].fov };
  let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
  const a = K[i], b = K[i + 1], dt = b.t - a.t, s = clamp((t - a.t) / dt);
  const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
  const H = (pa, ma, pb, mb) => pa.clone().multiplyScalar(h00).addScaledVector(ma, h10 * dt).addScaledVector(pb, h01).addScaledVector(mb, h11 * dt);
  return { p: H(a.p, a.mp, b.p, b.mp), l: H(a.l, a.ml, b.l, b.ml), fov: a.fov * h00 + a.mf * h10 * dt + b.fov * h01 + b.mf * h11 * dt };
}
const INTRO_FIM = 18.6;
let intro = !location.hash && !PARAMS.has('semIntro'), tIntro = 0, tM = 18.4, montado = false;
// o voo do drone espera o play da tela de entrada (musica.js chama MAPA.soltaVoo); ?semEspera = voa direto
let vooEspera = intro && !PARAMS.has('semEspera') && !window.A6_SOLTAR;
if (vooEspera) document.body.classList.add('vooEspera');
function soltaVoo() { if (!vooEspera) return; vooEspera = false; document.body.classList.remove('vooEspera'); relogio.getDelta(); }
function terminaIntro() {
  intro = false; vooEspera = false; document.body.classList.remove('intro', 'introAviso', 'vooEspera');
  MARCOS.forEach(m => m.el.classList.remove('on')); outlineU.alpha.value = 0; window._fill.material.opacity = 0; ringU.a.value = 0;
  if (cob.para === 1 && !cob.fechadoPeloUsuario) abreCobertura(true);
  ctl.enabled = true; camera.fov = FOV; camera.updateProjectionMatrix();
  setTimeout(esconderDica, 9000);
}
function pulaIntro() {
  if (!intro) return;
  terminaIntro(); tM = Math.max(tM, 30);
  camera.position.copy(VISTAS.geral.pos).add(V3(0, 30, 0)); ctl.target.copy(VISTAS.geral.alvo); vista('geral', 1200);
}
$('pularIntro').addEventListener('click', pulaIntro);
canvas.addEventListener('wheel', pulaIntro, { passive: true });

// ---------------------------------------------------------------- telhado (100% coberto)
const cob = { v: 1, para: 1, fechadoPeloUsuario: false };
function abreCobertura(abrir) {
  cob.para = abrir ? 0 : 1; const b = $('cobertoBtn');
  b.setAttribute('aria-pressed', String(!abrir)); b.querySelector('span').textContent = abrir ? 'Mostrar telhado' : 'Tirar telhado';
  b.title = abrir ? 'Pôr o telhado de volta (evento 100% coberto)' : 'Tirar o telhado para ver os lugares';
}
$('cobertoBtn').addEventListener('click', () => { const abrir = cob.para === 1; cob.fechadoPeloUsuario = !abrir; abreCobertura(abrir); if (!abrir) avisa('Evento 100% coberto'); });

// ---------------------------------------------------------------- toque / mouse
const ray = new THREE.Raycaster(), _ptr = new THREE.Vector2();
function lugarSob(ev) {
  const r = canvas.getBoundingClientRect();
  _ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(_ptr, camera);
  const hits = ray.intersectObjects([pickL, pickB, pickVip, pavPick], false);
  if (!hits.length) return null;
  const hh = hits.find(x => x.object !== pavPick);
  if (!hh) return { pav: true };
  if (hh.object === pickVip) return { vip: true, pav: true };
  return hh.object === pickL ? lugares[hh.instanceId] : lugares[lounges.length + hh.instanceId];
}
let downEm = null;
canvas.addEventListener('pointerdown', e => { downEm = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  if (!downEm || intro || noOlho) return;
  const mov = Math.hypot(e.clientX - downEm.x, e.clientY - downEm.y), dt = performance.now() - downEm.t; downEm = null;
  if (mov > 7 || dt > 700) return;
  const x = lugarSob(e);
  if (!x) return;
  if (cob.v > 0.55) { if (x.pav || x.id) { cob.fechadoPeloUsuario = false; abreCobertura(true); avisa('Telhado aberto para você ver os lugares'); } return; }
  toque(x);
});
// como nos estádios: de longe o toque escolhe o setor (o drone voa até ele); com o número à vista, abre o lugar
const deLonge = x => !x.tag || x.tag._vis !== true;
function toque(x) {
  if (x.vip) return escolheSetor('vip');
  if (!x.id) return;
  if (deLonge(x)) return escolheSetor(x.cat);
  abreLugar(x.id);
}
let hoverCat = null;
if (!CELULAR) canvas.addEventListener('pointermove', e => {
  if (intro || noOlho || e.buttons) return;
  const x = cob.v < 0.55 ? lugarSob(e) : null;
  let id = null, cat = null, aponta = false;
  if (x?.vip) aponta = true;
  else if (x?.id) { if (deLonge(x)) { cat = x.cat; aponta = true; } else { id = x.id; aponta = !ocupado(x); } }
  canvas.classList.toggle('aponta', aponta);
  if (id !== hoverId || cat !== hoverCat) { hoverId = id; hoverCat = cat; pinta(); }
});
const dica = $('dica');
dica.textContent = CELULAR ? 'Toque num setor para aproximar · arraste para girar' : 'Clique num setor para aproximar · arraste para girar · role para zoom';
function esconderDica() { dica.style.opacity = 0; }

// ---------------------------------------------------------------- ficha
const ficha = $('ficha');
function preenche({ cat, titulo, sub, estado, texto, comprar, porPessoa, pessoas, total }) {
  const C = CATS[cat] || { nome: SETORES[cat]?.nome || '', cor: SETORES[cat]?.cor || '#0b2340' };
  const tag = $('fTag'); tag.textContent = C.nome; tag.style.setProperty('--c', C.cor); tag.classList.toggle('clara', !!C.clara);
  ficha.style.setProperty('--c', C.cor);
  $('fNome').textContent = titulo; $('fSub').textContent = sub || '';
  const est = $('fEstado'); est.className = 'estado' + (estado ? ' ' + estado.cls : ''); est.style.display = estado ? '' : 'none';
  est.querySelector('span').textContent = estado ? estado.txt : '';
  $('fPreco').textContent = porPessoa != null ? reais(porPessoa) : '';
  $('fPrecoObs').textContent = porPessoa != null ? (pessoas > 1 ? 'por pessoa' : 'por ingresso') + (C.lote ? ' · ' + C.lote : '') : '';
  $('fTotal').innerHTML = total ? total : '';
  const b = $('fComprar'); b.textContent = comprar.txt; b.href = comprar.href || '#'; b.onclick = comprar.onclick || null;
  b.target = comprar.href && comprar.href !== '#' ? '_blank' : '';
  $('fObs').textContent = texto || '';
  $('fMiniNome').textContent = titulo; $('fMiniPreco').textContent = estado && estado.cls !== 'livre' ? estado.txt : (porPessoa != null ? reais(porPessoa) : '');
  ficha.classList.remove('mini'); ficha.classList.add('on');
}
function recolheFicha() { if (ficha.classList.contains('on') && !noOlho) ficha.classList.add('mini'); }
ficha.addEventListener('click', e => { if (ficha.classList.contains('mini')) { e.preventDefault(); e.stopPropagation(); ficha.classList.remove('mini'); } }, true);
function gravaHash(h) { try { window.A6Medir && window.A6Medir(h); } catch (e) { } try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch (e) { } }

function seleciona(id) {
  const x = porId.get(id); if (!x) return;
  selId = id; gravaHash(id);
  setSelGeom(x.tipo === 'l' ? 'L' : 'B', x.idx); selMostra = 1;
  const S = SETORES[setorDe(x)], C = CATS[x.cat];
  const nome = nomeLugar(x);
  preenche({
    cat: x.cat, titulo: nome,
    sub: x.tipo === 'l' ? `Lounge para ${x.pessoas || 12} pessoas · ${x.it.c <= 2 ? 'lateral' : x.it.r <= 1 ? '1ª fila, colado ao palco' : x.it.r <= 5 ? 'centro' : 'fundo, de frente para o palco'}`
      : `Bistrô para ${x.pessoas || 6} pessoas · ${x.it.r <= 2 ? 'colado ao palco' : x.it.r <= 6 ? 'meio' : 'fundo'} · lado direito`,
    estado: comVendas ? { cls: 'livre', txt: 'Disponível agora' } : null, porPessoa: C?.preco, pessoas: x.pessoas,
    total: C?.preco ? `${S.um} completo (${x.pessoas} ingressos): <b>${reais(C.preco * x.pessoas)}</b>` : '',
    texto: `No Vai de Ingresso, toque no ${nome} no mapa de lá para finalizar a compra.`,
    comprar: { txt: 'Comprar no Vai de Ingresso', href: linkVenda(x.id) },
  });
  pinta();
}
// toque num lugar (no mapa, na etiqueta, na busca ou no link): livre → voa até ele e mostra a vista do cliente;
// ocupado → não abre nada (a etiqueta já mostra), só um aviso curto
function abreLugar(id) {
  const x = porId.get(id); if (!x) return;
  if (ocupado(x)) {
    if (deLonge(x) && !noOlho) escolheSetor(x.cat);
    avisa(`${nomeLugar(x)} · ${x.estado === 'bloqueado' ? 'indisponível' : 'ocupado'}`);
    x.tag.classList.remove('mudou'); void x.tag.offsetWidth; x.tag.classList.add('mudou');
    return;
  }
  if (!setorAtual) setorAtual = { chave: x.cat, livres: false };
  seleciona(id); entraNoOlho();
}
function resumoSetor(setor, cat) {
  const lista = lugares.filter(x => setorDe(x) === setor && (!cat || x.cat === cat));
  return { total: lista.length, livres: lista.filter(x => x.estado === 'livre').length, primeiro: lista.find(x => x.estado === 'livre') || lista[0] };
}
// selo de "acabando": no máximo 10 livres E menos de 40% do setor. Número sempre real, do Vai de Ingresso.
const acabando = r => !!(r && comVendas && r.livres > 0 && r.livres <= 10 && r.livres / r.total < .4);
const txtAcabando = r => r.livres === 1 ? 'Último livre' : r.livres <= 3 ? `Últimos ${r.livres}` : `Restam só ${r.livres}`;
let vistaDoSetor = null, setorAtual = null;
// enquadra um conjunto de lugares (o "zoom no setor" dos mapas de estádio)
function enquadra(lista, ms = 1500) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const x of lista) { const h = (x.tipo === 'l' ? LP : BP) / 2; x0 = Math.min(x0, x.it.x - h); x1 = Math.max(x1, x.it.x + h); z0 = Math.min(z0, x.it.z - h); z1 = Math.max(z1, x.it.z + h); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 + 0.8, hz = (z1 - z0) / 2 + 0.8;
  const elev = (CELULAR ? 64 : 57) * Math.PI / 180;
  const vf = Math.tan(camera.fov * Math.PI / 360), hf = vf * camera.aspect;
  const fw = CELULAR ? 0.92 : 0.48, fh = CELULAR ? 0.46 : 0.74;   // parte da tela livre (painel, ficha e controles por cima)
  const d = Math.max(hx / (hf * fw), (hz * Math.sin(elev) + 1.6 * Math.cos(elev)) / (vf * fh), CELULAR ? 20 : 15);
  const az = CELULAR ? 0 : clamp(-cx * 0.014, -0.32, 0.32);   // de trás da plateia (no computador, um pouco virado para o centro)
  const dir = V3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
  const alvo = V3(cx, 0.6, cz - (CELULAR ? d * 0.16 : 0));   // no celular o bloco desce para a área livre (abaixo dos controles)
  const pos = alvo.clone().addScaledVector(dir, d);
  voa(LW(pos.x, pos.y, pos.z), LW(alvo.x, alvo.y, alvo.z), ms);
}
function escolheSetor(chave, soLivres = false, voar = true) {
  saiDoOlho(false); selId = null; selMostra = 0;
  const cat = CATS[chave] && chave !== 'vip' ? chave : null, setor = cat ? CATS[cat].setor : chave;
  setorAtual = { chave, livres: soLivres };
  gravaHash(chave);
  const S = SETORES[setor];
  if (setor === 'vip') {
    filtro = null;
    const C = CATS.vip;
    preenche({ cat: 'vip', titulo: 'Área VIP', sub: 'Pista no fundo do salão · bares e banheiros exclusivos', porPessoa: C.preco, pessoas: 1,
      texto: 'Ingresso individual, sem lugar marcado.', comprar: { txt: 'Comprar no Vai de Ingresso', href: linkVenda('area-vip') } });
    vistaDoSetor = { pos: LW(-3, 1.7, VIP0 + 1.5), alvo: LW(STAGE_LOOK.x, STAGE_LOOK.y, STAGE_LOOK.z) };
    pinta(); entraNoOlho();
    return;
  }
  filtro = { setor, cat, livres: soLivres || undefined };
  const r = resumoSetor(setor, cat), C = cat ? CATS[cat] : null;
  const preco = C ? C.preco : Math.min(...Object.values(CATS).filter(c => c.setor === setor).map(c => c.preco));
  preenche({ cat: cat || setor, titulo: C ? C.nome : S.nome,
    sub: comVendas ? (r.livres ? `${r.livres} de ${r.total} livres agora` : `Todos os ${r.total} reservados`) : `${r.total} ${S.nome.toLowerCase()}`,
    estado: comVendas ? (r.livres ? { cls: 'livre' + (acabando(r) ? ' pouco' : ''), txt: `${acabando(r) ? txtAcabando(r) + '. ' : ''}${CELULAR ? 'Toque' : 'Clique'} num ${S.um.toLowerCase()} amarelo para ver a sua vista` } : { cls: 'ocupado', txt: 'Esgotado' }) : null,
    porPessoa: preco, pessoas: S.pessoas,
    total: (C ? `${S.um} completo (${S.pessoas} ingressos): ` : `${S.um} a partir de `) + `<b>${reais(preco * S.pessoas)}</b>`,
    texto: S.txt, comprar: { txt: 'Comprar no Vai de Ingresso', href: linkVenda(cat || setor) } });
  $('fMiniPreco').textContent = !comVendas ? reais(preco) : r.livres ? `${r.livres} livres` : 'Esgotado';
  if (CELULAR) ficha.classList.add('mini');
  vistaDoSetor = null;
  if (voar && cob.para === 1) { cob.fechadoPeloUsuario = false; abreCobertura(true); }
  if (voar) enquadra(lugares.filter(x => setorDe(x) === setor && (!cat || x.cat === cat)));
  if (voar && comVendas) avisa(r.livres ? `${CELULAR ? 'Toque' : 'Clique'} num ${S.um.toLowerCase()} amarelo para ver a vista dele` : `${C ? C.nome : S.nome} esgotado`, 3000);
  pinta();
}
function fechaFicha() { saiDoOlho(false); ficha.classList.remove('on'); selId = null; filtro = null; setorAtual = null; selMostra = 0; gravaHash(''); pinta(); }
$('fFechar').addEventListener('click', fechaFicha);
$('fLink').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); avisa('Link copiado'); } catch (e) { avisa(location.href); } });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (noOlho) saiDoOlho(true); else fechaFicha(); } });

// ---------------------------------------------------------------- "Ver a vista daqui"
const PALCO_OLHAR = LW(STAGE_LOOK.x, STAGE_LOOK.y, STAGE_LOOK.z);
function olhoDoLugar(x) {
  const it = x.it;
  return x.tipo === 'l' ? { pos: LW(it.x, LH + 1.42, it.z + .75), alvo: PALCO_OLHAR } : { pos: LW(it.x, 1.62, it.z + .7), alvo: PALCO_OLHAR };
}
let noOlho = false;
function entraNoOlho() {
  let o, nome;
  if (selId) { const x = porId.get(selId); o = olhoDoLugar(x); nome = nomeLugar(x); }
  else if (vistaDoSetor) { o = vistaDoSetor; nome = $('fNome').textContent; }
  if (!o) return;
  noOlho = true; document.body.classList.add('olho');
  filtro = null; pinta();   // na vista do cliente nada fica apagado
  $('olhoNome').textContent = nome;
  ficha.classList.remove('mini'); ficha.classList.add('on');
  const dir = o.alvo.clone().sub(o.pos).normalize();
  Object.assign(ctl, ORBITA_OLHO);
  voa(o.pos.clone().addScaledVector(dir, -0.8), o.pos.clone(), 1900);   // a câmera para nos olhos; o alvo fica 0,8 m à frente
  voo.p1 = o.pos.clone(); voo.a1 = o.pos.clone().addScaledVector(dir, 0.8);
  if (camera.position.distanceTo(o.pos) > 6) voo.arco = Math.max(voo.arco, 9);   // sobe e desce como um drone
}
function saiDoOlho(voltar = true) {
  if (!noOlho) return;
  noOlho = false; document.body.classList.remove('olho');
  Object.assign(ctl, ORBITA_MAPA);
  if (!voltar) return;
  const volta = setorAtual;
  selId = null; selMostra = 0;
  if (volta && volta.chave !== 'vip') escolheSetor(volta.chave, volta.livres);
  else { ficha.classList.remove('on'); setorAtual = null; filtro = null; gravaHash(''); vista('geral', 1600); pinta(); }
}
$('fVoltar').addEventListener('click', () => saiDoOlho(true));

// ---------------------------------------------------------------- painel: busca, setores, cartões
function idDoTexto(t) {
  const s = String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(), n = parseInt((s.match(/\d+/) || [])[0], 10);
  if (!n) return null;
  if (/^b|bis/.test(s)) return n <= 155 ? 'b' + n : null;
  if (/^l|lou/.test(s)) return n <= 75 ? 'l' + n : null;
  return n <= 75 ? 'l' + n : n <= 155 ? 'b' + n : null;
}
$('busca').addEventListener('submit', e => { e.preventDefault(); const id = idDoTexto($('q').value); if (id) { setorAtual = null; abreLugar(id); $('q').blur(); } else avisa('Digite, por exemplo, Lounge 12 ou Bistrô 45'); });
const sug = $('sugestoes');
[['Lounges livres', () => escolheSetor('lounge', true), 'lounge'], ['Bistrôs livres', () => escolheSetor('bistro', true), 'bistro'], ['Vista do palco', () => { fechaFicha(); vista('palco', 1300); }]]
  .forEach(([txt, fn, livres]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; if (livres) b.dataset.livres = livres; b.onclick = fn; sug.appendChild(b); });
function montaPainel() {
  const box = $('setores'); box.innerHTML = '';
  for (const setor of ['lounge', 'bistro', 'vip']) {
    const g = document.createElement('div'); g.className = 'grupo';
    const cats = Object.entries(CATS).filter(([, c]) => c.setor === setor).sort((a, b) => b[1].preco - a[1].preco);
    for (const [k, c] of cats) {
      const r = setor === 'vip' ? null : resumoSetor(setor, k);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'setor'; b.dataset.chave = k; b.style.setProperty('--c', c.cor);
      const liv = !r ? 'Ingresso individual · sem lugar marcado' : !comVendas ? `${r.total} ${SETORES[setor].nome.toLowerCase()}` : r.livres ? `${r.livres} de ${r.total} livres` : 'Esgotado';
      b.innerHTML = `<i></i><span><b>${c.nome}</b><small class="${r && comVendas && !r.livres ? 'zero' : ''}">${acabando(r) ? `<em class="selo">${txtAcabando(r)}</em>` : liv}</small></span><span class="p">${reais(c.preco)}<small>${setor === 'vip' ? 'ingresso' : '/pessoa'}</small></span>`;
      b.onclick = () => escolheSetor(k); g.appendChild(b);
    }
    box.appendChild(g);
  }
  const cards = $('cartoes'); cards.innerHTML = '';
  for (const [k, c] of Object.entries(CATS)) {
    const S = SETORES[c.setor], r = c.setor === 'vip' ? null : resumoSetor(c.setor, k);
    const a = document.createElement('button'); a.type = 'button'; a.className = 'cartao'; a.style.setProperty('--c', c.cor);
    const liv = !r ? 'Ingresso individual' : !comVendas ? `${r.total} ${S.nome.toLowerCase()}` : r.livres ? `● ${r.livres} livres agora` : 'Esgotado';
    const vip = c.setor === 'vip';
    a.innerHTML = `<b>${c.nome}</b><small>${vip ? 'Pista no fundo do salão' : `${S.um} para ${S.pessoas} pessoas`}</small>` +
      `<span class="v">${reais(c.preco)} <span>${vip ? '/ingresso' : '/pessoa'}</span></span>` +
      `<span class="tot">${vip ? (c.lote || '') : `${S.um} completo <b>${reais(c.preco * S.pessoas)}</b>${c.lote ? ' <i>· ' + c.lote + '</i>' : ''}`}</span>` +
      `<span class="liv ${r && comVendas && !r.livres ? 'zero' : ''}">${acabando(r) ? `<em class="selo">${txtAcabando(r)}</em>` : liv}</span>`;
    a.onclick = () => { document.querySelector('.mapa').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => escolheSetor(k), 400); };
    cards.appendChild(a);
  }
}
const aviso = $('aviso');
function avisa(txt, ms = 2200) { aviso.textContent = txt; aviso.classList.add('on'); clearTimeout(avisa.t); avisa.t = setTimeout(() => aviso.classList.remove('on'), ms); }

// ---------------------------------------------------------------- disponibilidade AO VIVO (Vai de Ingresso)
let atualizadoEm = null, aoVivo = false, primeiraLeitura = true;
async function carregaVendas() {
  let d = null, vivo = false;
  try { const r = await fetch(API_VIVO + '?t=' + Math.floor(Date.now() / 10000), { cache: 'no-store' }); if (r.ok) { d = await r.json(); vivo = !d.atrasado; } } catch (e) { }
  if (!d?.lugares) { try { d = await (await fetch(PLANO_B + '?t=' + Math.floor(Date.now() / 300000))).json(); vivo = false; } catch (e) { } }
  if (!d?.lugares) { $('aoVivo').querySelector('span').innerHTML = 'Disponibilidade no <b>Vai de Ingresso</b>'; return; }
  const mudaram = [];
  for (const [k, c] of Object.entries(d.categorias || {})) { if (CATS[k]) Object.assign(CATS[k], { preco: c.preco ?? CATS[k].preco, lote: c.lote || CATS[k].lote, venda: c.venda }); }
  for (const [id, o] of Object.entries(d.lugares)) {
    const x = porId.get(id); if (!x) continue;
    if (!primeiraLeitura && x.estado === 'livre' && o.s !== 'livre') mudaram.push(x);
    x.estado = o.s; if (o.c && CATS[o.c]) x.cat = o.c; if (o.p) x.pessoas = o.p;
  }
  primeiraLeitura = false; comVendas = true; aoVivo = vivo; atualizadoEm = d.atualizado ? new Date(d.atualizado) : new Date();
  document.body.classList.add('comVendas');
  const hora = atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: vivo ? '2-digit' : undefined, timeZone: 'America/Sao_Paulo' });
  const av = $('aoVivo'); av.classList.toggle('on', vivo);
  av.querySelector('span').innerHTML = vivo ? `<b>Ao vivo</b> do Vai de Ingresso · ${hora}` : `Vai de Ingresso · atualizado às ${hora}`;
  montaPainel(); pinta();
  if (selId) {   // na vista de um lugar: atualiza a ficha sem tirar a pessoa de lá
    const x = porId.get(selId);
    if (!ocupado(x)) seleciona(selId);
    else {
      const est = $('fEstado'); est.className = 'estado ocupado'; est.querySelector('span').textContent = 'Acabou de ser reservado';
      const b = $('fComprar'); b.textContent = 'Escolher outro lugar'; b.href = '#'; b.target = ''; b.onclick = e => { e.preventDefault(); saiDoOlho(true); };
    }
  }
  else if (filtro && setorAtual && ficha.classList.contains('on')) { const tinha = ficha.classList.contains('mini'); escolheSetor(setorAtual.chave, setorAtual.livres, false); ficha.classList.toggle('mini', tinha); }
  for (const x of mudaram.slice(0, 3)) { x.tag.classList.remove('mudou'); void x.tag.offsetWidth; x.tag.classList.add('mudou'); }
  if (mudaram.length) avisa(mudaram.length === 1 ? `${nomeLugar(mudaram[0])} acabou de ser reservado` : `${mudaram.length} lugares acabaram de ser reservados`, 3200);
}
setInterval(() => { if (document.visibilityState === 'visible') carregaVendas(); }, A_CADA);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') carregaVendas(); });

// ---------------------------------------------------------------- controles
$('zMais').onclick = () => { const d = camera.position.clone().sub(ctl.target); voa(ctl.target.clone().add(d.multiplyScalar(0.62)), ctl.target, 600); };
$('zMenos').onclick = () => { const d = camera.position.clone().sub(ctl.target); voa(ctl.target.clone().add(d.multiplyScalar(1.6)), ctl.target, 600); };
$('zReset').onclick = () => { saiDoOlho(false); vista('geral', 1300); };
$('zCondo').onclick = () => { saiDoOlho(false); vista('condominio', 2600); condoAte = performance.now() + 9000; };
let condoAte = 0;
const horaSel = $('horaSel');
function horaTxt() { const v = +horaSel.value; $('horaTxt').textContent = v < 30 ? 'Fim de tarde' : v < 62 ? 'Pôr do sol' : 'Noite de show'; }
horaSel.addEventListener('input', horaTxt); horaTxt();

// vídeo do espaço
{ const v = $('video'), som = $('som');
  new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) v.play().catch(() => { }); else v.pause(); }), { threshold: .35 }).observe(v);
  som.onclick = () => { v.muted = !v.muted; som.textContent = v.muted ? '🔈 Som' : '🔊 Som'; if (!v.muted) v.play().catch(() => { }); }; }

// ---------------------------------------------------------------- estado de cena por quadro (luz, céu, luzes do palco)
const SUN_DAY = col('#fff0d8'), SUN_DUSK = col('#ff8a4a');
function cena(dusk, lights, time) {
  const az = 290 * Math.PI / 180, el = lerp(32, 7, dusk / 0.75) * Math.PI / 180;
  const sd = V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  sun.position.copy(PVC).addScaledVector(sd, 300); sun.target.position.copy(PVC);
  sun.intensity = lerp(2.7, 0.55, dusk / 0.75); sun.color.copy(SUN_DAY).lerp(SUN_DUSK, dusk / 0.75);
  hemi.intensity = lerp(1.2, 0.85, dusk / 0.75); hemi.color.set('#d6e8ff').lerp(col('#7d86c8'), dusk / 0.75); hemi.groundColor.set('#7a6a4a').lerp(col('#2a2230'), dusk / 0.75);
  flood.intensity = 3.2 * lights * dusk; stageLight.intensity = 140 * lights; frontLight.intensity = 180 * lights;
  bounce.intensity = 1.3 * lights * clamp(dusk / 0.6);
  const dk = dusk / 0.75;
  skyU.zen.value.set('#3f80d4').lerp(col('#1b2350'), dk);
  skyU.hor.value.set('#c2dbf3').lerp(col('#e8936a'), dk);
  skyU.glow.value.set('#ffd9a8').lerp(col('#ff6a2a'), dk).multiplyScalar(lerp(0.35, 1.0, dk));
  skyU.sunDir.value.copy(sd); skyU.sunCol.value.set('#fff6dd').lerp(col('#ffb070'), dk);
  const alt = Math.max(camera.position.y, 1.5);
  const fogC = col('#c6dcf0').lerp(col('#c9837a'), dk);
  gU.fogCol.value.copy(fogC); scene.fog.color.copy(fogC);
  const den = 1 / (11000 + alt * 11); gU.fogDen.value = den; scene.fog.density = den;
  gU.dusk.value = dusk; gU.camPos.value.copy(camera.position);
  ledMat.color.setScalar(lerp(0.06, 1.0, lights));
  window._fascia.material.color.set('#ff2a2a').multiplyScalar(0.15 + 0.85 * lights);
  bulbMat.color.set('#ffcf7a').multiplyScalar(lerp(0.35, 1.6, lights * clamp(dusk / 0.5)));
  // fachada temática: brilha um pouco à noite (luz de palco batendo), lâmpadas do arco acendem com o show
  if (window._fachMat) window._fachMat.emissiveIntensity = lerp(0.10, 0.34, lights * clamp(dusk / 0.5));
  if (window._cartaMats) window._cartaMats.forEach(m => m.emissiveIntensity = lerp(0.2, 0.75, lights));
  if (window._lampMat) window._lampMat.color.set('#ffd08a').multiplyScalar(lerp(0.5, 1.9, lights) * (0.85 + 0.15 * Math.sin(time * 5)));
  movers.forEach(({ g, lens, k }) => { const ph = k * 0.8;
    g.rotation.x = -(0.55 + 0.32 * Math.sin(time * 0.9 + ph)); g.rotation.z = 0.35 * Math.sin(time * 0.7 + ph * 1.7);
    lens.material.color.setScalar(lights * 1.5);
    beamU[k].a.value = lights * (0.10 + 0.55 * clamp(dusk / 0.6)) * (0.8 + 0.2 * Math.sin(time * 3 + k)); g.userData.cone.visible = lights > 0.01; });
}

// ---------------------------------------------------------------- laço
let selMostra = 0;
const relogio = new THREE.Clock();
let tempo = 0;
function quadro() {
  const dt = Math.min(relogio.getDelta(), 0.1); tempo += dt;
  tela2.w = tela.clientWidth; tela2.h = tela.clientHeight;
  // abertura de drone
  if (intro) {
    if (!vooEspera) tIntro += dt;   // parado no 1º quadro até o play ("libere nosso drone")
    const c = camAt(tIntro); camera.position.copy(c.p); ctl.target.copy(c.l); camera.fov = c.fov; camera.updateProjectionMatrix(); camera.lookAt(c.l);
    outlineU.prog.value = eio((tIntro - 0.3) / 2.4); outlineU.alpha.value = win(tIntro, 0.2, 5.4, .3, 1.0); outlineU.time.value = tIntro;
    window._fill.material.opacity = 0.2 * win(tIntro, 1.0, 5.4, 1, 1);
    ringU.t.value = tIntro; ringU.a.value = win(tIntro, 2.8, 7.8, .5, .8);
    MARCOS.forEach(m => m.el.classList.toggle('on', tIntro > m.de && tIntro < m.ate));
    document.body.classList.toggle('introAviso', tIntro > 3.6 && tIntro < 5.6);
    if (tIntro > 5.0 && cob.para === 1) abreCobertura(true);
    if (tIntro > 5.0) tM = 18.4 + (tIntro - 5.0);
    if (tIntro >= INTRO_FIM) { terminaIntro(); window.A6MedirDrone?.('completo'); }
  } else {
    if (voo) {
      const k = eio(clamp((performance.now() - voo.t0) / voo.ms));
      camera.position.lerpVectors(voo.p0, voo.p1, k); camera.position.y += Math.sin(Math.PI * k) * voo.arco;
      ctl.target.lerpVectors(voo.a0, voo.a1, k);
      if (k >= 1) voo = null;
      camera.lookAt(ctl.target);
    } else ctl.update();
    if (tM < 30) tM += dt;
    // não deixa o alvo fugir para longe do condomínio
    const dx = ctl.target.x - PVC.x, dz = ctl.target.z - PVC.z, dd = Math.hypot(dx, dz);
    if (dd > 900) { ctl.target.x = PVC.x + dx / dd * 900; ctl.target.z = PVC.z + dz / dd * 900; }
    ctl.target.y = clamp(ctl.target.y, 0, 30);
    const cTempo = performance.now() < condoAte ? (condoAte - performance.now()) / 1000 : 0;
    outlineU.alpha.value = clamp(cTempo / 1.2) * clamp((9 - cTempo) / 1.5); outlineU.prog.value = 1; outlineU.time.value = tempo;
    window._fill.material.opacity = 0.18 * outlineU.alpha.value;
  }
  // montagem do evento (palco, lounges e bistrôs descem no lugar) — só durante a abertura
  if (!montado) {
    for (const f of anim) f(Math.min(tM, 30)); posiciona(Math.min(tM, 30));
    if (tM >= 24.5 && !haloPronto) { haloPronto = true; pinta(); }
    if (tM >= 30) montado = true;
  }
  // luz do dia/noite + luzes do show (piscam quando a montagem liga o palco)
  const v = +horaSel.value / 100;
  const dusk = lerp(0.12, 0.75, v);
  const liga = ss(22.5, 22.75, tM) * (tM < 23.1 ? (0.6 + 0.4 * Math.sign(Math.sin(tM * 60))) : 1);
  const lights = ss(0.42, 0.62, v) * liga;
  cena(dusk, lights, tempo);
  // telhado: fechado de longe e na vista do lugar; aberto = sem telhado e sem a grade, para enxergar os lugares
  const dist = camera.position.distanceTo(PVC);
  let alvoSkin = cob.para;
  if (noOlho) alvoSkin = 1; else if (!intro && dist > 480) alvoSkin = 1;
  cob.v += (alvoSkin - cob.v) * (1 - Math.exp(-dt * (intro ? 2.2 : 3.4)));
  if (Math.abs(cob.v - alvoSkin) < 0.002) cob.v = alvoSkin;
  setRoof(cob.v, cob.v, 9 * (1 - cob.v));
  camada.style.opacity = cob.v > 0.6 && !intro ? 0 : 1;
  // seleção (moldura pulsando + facho de luz)
  selFrameMat.opacity = selMostra * (0.75 + 0.25 * Math.sin(tempo * 7)); selFrame.visible = selMostra > 0.01 && !noOlho;
  selBeamU.a.value = selMostra * 0.9; selBeam.visible = selMostra > 0.01 && !noOlho;
  haloMat.opacity = 0.62 + 0.3 * Math.sin(tempo * 3.2);
  // câmera
  const alt = camera.position.y;
  camera.near = clamp(alt * 0.02, 0.05, 15); camera.far = 200000; camera.updateProjectionMatrix();
  sky.position.copy(camera.position);
  camera.updateMatrixWorld();
  // etiquetas
  const perto = CELULAR ? 34 : 46, mostraEtiq = !intro && !noOlho && cob.v < 0.6 && montado;
  for (const x of lugares) {
    const d = camera.position.distanceTo(x.ancora);
    const lim = (filtro && confere(x)) || x.id === selId ? perto * 1.7 : perto;
    poe(x.tag, x.ancora, mostraEtiq && d < lim && (!filtro || confere(x) || x.id === selId));
  }
  for (const p of PILULAS) poe(p.el, p.p, !intro && !noOlho && cob.v < 0.6 && dist < 260 && montado);
  for (const m of MARCOS) poe(m.el, m.p, intro);
  renderer.render(scene, camera);
  requestAnimationFrame(quadro);
}

// partida
posiciona(18.4); for (const f of anim) f(18.4);
setSelGeom('L', 0);
montaPainel(); pinta();
carregaVendas();
requestAnimationFrame(() => {
  $('carregando').classList.add('fora');
  if (!intro) {
    tM = 30; ctl.enabled = true; document.body.classList.remove('intro'); abreCobertura(true); cob.v = 0;
    camera.position.copy(VISTAS.geral.pos); ctl.target.copy(VISTAS.geral.alvo); camera.lookAt(ctl.target);
    const h = decodeURIComponent(location.hash.slice(1));
    if (porId.has(h)) setTimeout(() => abreLugar(h), 300);
    else if (CATS[h] || SETORES[h]) setTimeout(() => escolheSetor(h), 300);
    setTimeout(esconderDica, 9000);
  }
  relogio.getDelta(); requestAnimationFrame(quadro);
});
window.MAPA = { posTela: id => { const x = porId.get(id); const t = naTela(x.topo); const r = canvas.getBoundingClientRect(); return { x: r.left + t.x, y: r.top + t.y, ok: t.ok, vis: x.tag._vis === true }; }, get noOlho() { return noOlho; }, get setor() { return setorAtual; }, seleciona, abreLugar, escolheSetor, entraNoOlho, saiDoOlho, pulaIntro, soltaVoo, get vooEspera() { return vooEspera; }, vista, lugares, get intro() { return intro; }, get montado() { return montado; } };
