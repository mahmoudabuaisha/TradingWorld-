/**
 * The sign-in screen's globe: a WebGL scene, no React.
 *
 * - The Earth from NASA imagery (public/earth: Blue Marble terrain, Black Marble city lights, clouds), graded to the
 *   brand's black and gold, on the night side of a sun that sits behind the limb on the hero's side. It turns slowly,
 *   the clouds drift over it at their own pace and the sun's flare breathes.
 * - A chart drawn in light: slim amber candles that start beyond the planet's edge and climb across its face, soft
 *   out-of-focus ones behind them, and a gold trend line with points of light. The newest candle forms at the head
 *   while the series steps back down the slope.
 * - Lights on the financial centres; the ones whose trading session is open right now are brighter and send out a ring.
 * - Arcs of light between the centres, gold dust around.
 *
 * The page drives it with poses (where the globe sits, how big, which side of the Earth faces the viewer) that are
 * tweened, and with three reactions: a key press nudges the forming candle, a failed sign-in shakes the globe and
 * drops a red candle, a successful one spins it up behind a shock wave. With `reducedMotion` nothing animates: one
 * frame is drawn per change.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TextureLoader,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";

export interface GlobePose {
  /** centre of the globe, as a fraction of the viewport from its centre: -0.5 (left/bottom edge) to 0.5 */
  x: number;
  y: number;
  /** radius as a fraction of the viewport height */
  r: number;
  /** longitude facing the viewer, degrees east (added to the slow spin) */
  lon: number;
  /** 0..1 brightness of the whole scene */
  glow?: number;
}

export type SessionId = "ASIA" | "LONDON" | "NEW_YORK";

interface City {
  name: string;
  lat: number;
  lon: number;
  /** the session it trades in; undefined = a hub shown with a steady light */
  session?: SessionId;
}

const CITIES: City[] = [
  { name: "New York", lat: 40.7, lon: -74.0, session: "NEW_YORK" },
  { name: "Chicago", lat: 41.9, lon: -87.6, session: "NEW_YORK" },
  { name: "São Paulo", lat: -23.5, lon: -46.6, session: "NEW_YORK" },
  { name: "London", lat: 51.5, lon: -0.1, session: "LONDON" },
  { name: "Frankfurt", lat: 50.1, lon: 8.7, session: "LONDON" },
  { name: "Dubai", lat: 25.2, lon: 55.3 },
  { name: "Riyadh", lat: 24.7, lon: 46.7 },
  { name: "Mumbai", lat: 19.1, lon: 72.9 },
  { name: "Singapore", lat: 1.35, lon: 103.8, session: "ASIA" },
  { name: "Hong Kong", lat: 22.3, lon: 114.2, session: "ASIA" },
  { name: "Tokyo", lat: 35.7, lon: 139.7, session: "ASIA" },
  { name: "Sydney", lat: -33.9, lon: 151.2, session: "ASIA" },
];
const ARCS: [number, number][] = [
  [0, 3],
  [3, 5],
  [5, 8],
  [8, 10],
  [10, 11],
  [0, 2],
  [3, 7],
  [9, 4],
  [6, 3],
];

/** a colour as the screen shows it: these shaders write their own output */
const lit = (hex: string) => new Color(hex).convertLinearToSRGB();
const AMBER = lit("#ffa53a");
const EMBER = lit("#b3621a");
const GREEN = lit("#34d399");
const RED = lit("#ef4444");
const RED_TINT = new Color("#ef4444");

const FOV = 28;
const CAM_Z = 10;
// the chart, in globe radii: from behind the card (HEAD_X) out past the planet's edge on the hero's side
const CANDLES = 64;
const STEP = 0.0375;
const HEAD_X = -0.32;
/** soft candles out of focus behind the series */
const GHOSTS = 16;
/** points of light on the trend line, one every NODE_GAP candles */
const NODES = 7;
const NODE_GAP = 10;
/** thin rays that fall from the line, `back` candles behind the head, down to a spark */
const RAYS = [
  { back: 34, foot: -0.8, k: 0.6 },
  { back: 53, foot: -0.88, k: 0.32 },
];
const LINE_STEPS = 140;
/** height of one unit of the series */
const BAND = 0.215;
const CANDLE_SECONDS = 1.5;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** height of the chart `back` candles behind the head */
const slope = (back: number) => -0.14 - 0.7 * Math.pow(clamp(back / CANDLES, 0, 1), 0.8);
/** the trend line runs through the older candles and pulls ahead of the newer ones */
const trend = (back: number) => slope(back) + 0.5 * smooth(CANDLES * 0.64, 0, back);
/** in front of the planet's face, and level with its edge once past it */
const depth = (back: number) => 1.1 * (1 - smooth(CANDLES * 0.2, CANDLES * 0.75, back));

interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
}

export class GlobeScene {
  /** settles once the Earth's pictures are in (or fails when they cannot be loaded) */
  readonly ready: Promise<void>;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  private anchor = new Group();
  private tilt = new Group();
  private earth = new Group();
  private path = new Group();
  private dust: Points;
  private earthMat: ShaderMaterial;
  private haloMat: ShaderMaterial;
  private flare: Mesh;
  private flareMat: ShaderMaterial;
  private dustMat: ShaderMaterial;
  private arcMats: ShaderMaterial[] = [];
  private bars: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private lineMat: ShaderMaterial;
  private glows: Points;
  private glowMat: ShaderMaterial;
  private cityLights: Points;
  private cityMat: ShaderMaterial;
  private shock: Mesh;
  private shockMat: MeshBasicMaterial;
  private disposables: { dispose(): void }[] = [];

  private w = 1;
  private h = 1;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private time = 0;
  private running = false;
  private gone = false;

  private pose: Required<GlobePose> = { x: 0, y: 0, r: 0.3, lon: 30, glow: 1 };
  private from: Required<GlobePose> = { ...this.pose };
  private to: Required<GlobePose> = { ...this.pose };
  private tweenT = 1;
  private tweenDur = 1;

  private spin = 0;
  private spinVel = 0;
  private pitch = 0;
  private pointer = { x: 0, y: 0 };
  private parallax = { x: 0, y: 0 };

  private candles: Candle[] = [];
  private ghosts: { back: number; up: number; tall: number; k: number }[] = [];
  private frac = 0;
  /** candles that have stepped back since the start */
  private shifts = 0;
  private liveTarget = 0;
  private kick = 0;
  /** >0 while a reaction colours the newest candles: seconds left */
  private mood: { kind: "error" | "success"; left: number } | undefined;
  private shake = 0;
  private shockT = -1;
  private open = new Set<SessionId>();
  private sessionsCheckedAt = -1e9;
  private cityUnit: Vector3[] = CITIES.map((c) => new Vector3(...fromLatLon(c.lat, c.lon)));
  /** which way the hero's text lies: the sun and the foot of the slope are on that side */
  private side: 1 | -1;

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: { reducedMotion: boolean; mirrored: boolean; sessions: () => SessionId[] },
  ) {
    this.side = opts.mirrored ? 1 : -1;
    // opaque, in the page's own black: additive glow then never has to be composited over the page
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x080808, 1);
    this.camera.position.set(0, 0, CAM_Z);

    this.scene.add(this.anchor);
    this.anchor.add(this.tilt);
    this.tilt.add(this.earth);
    this.tilt.rotation.z = -0.2;

    // ── the Earth ──
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const loader = new TextureLoader();
    const loads: Promise<unknown>[] = [];
    const picture = (name: string): Texture => {
      let tex!: Texture;
      loads.push(new Promise((ok, no) => (tex = loader.load(`/earth/${name}.webp`, ok, undefined, () => no(new Error(name))))));
      tex.wrapS = RepeatWrapping;
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.disposables.push(tex);
      return tex;
    };
    this.earthMat = new ShaderMaterial({
      uniforms: {
        uDay: { value: picture("day") },
        uLights: { value: picture(small ? "lights-2k" : "lights-4k") },
        uRelief: { value: picture("relief") },
        uClouds: { value: picture("clouds") },
        uSun: { value: new Vector3(this.side, 0.3, -0.2).normalize() },
        uFill: { value: new Vector3(-this.side * 0.25, 0.55, 0.8).normalize() },
        uTint: { value: new Color("#ffa842") },
        uGlow: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv; varying vec3 vN; varying vec3 vE; varying vec3 vU; varying vec3 vV;
        void main() {
          vUv = uv;
          vec3 n = normalize(normal);
          vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
          vN = normalMatrix * n; vE = normalMatrix * east; vU = normalMatrix * cross(n, east);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uDay, uLights, uRelief, uClouds;
        uniform vec3 uSun, uFill, uTint; uniform float uGlow, uTime;
        varying vec2 vUv; varying vec3 vN; varying vec3 vE; varying vec3 vU; varying vec3 vV;
        void main() {
          vec3 n = normalize(vN); vec3 v = normalize(vV); vec3 e = normalize(vE); vec3 u = normalize(vU);
          float ndv = max(dot(n, v), 0.0);
          // mountains: the slope of the terrain bends the normal
          vec2 px = vec2(1.0 / 2048.0, 1.0 / 1024.0);
          float hx = texture2D(uRelief, vUv + vec2(px.x, 0.0)).r - texture2D(uRelief, vUv - vec2(px.x, 0.0)).r;
          float hy = texture2D(uRelief, vUv + vec2(0.0, px.y)).r - texture2D(uRelief, vUv - vec2(0.0, px.y)).r;
          vec3 nb = normalize(n - 2.6 * (hx * e + hy * u));

          vec3 day = texture2D(uDay, vUv).rgb;
          float lum = dot(day, vec3(0.34, 0.5, 0.16));
          float sea = smoothstep(0.015, 0.09, day.b - day.r);
          vec3 ground = mix(vec3(0.86, 0.66, 0.44) * pow(lum, 1.25) * 0.95, vec3(0.030, 0.021, 0.013), sea);

          float sun = dot(nb, uSun);
          float lit = pow(smoothstep(-0.12, 0.8, sun), 1.25);
          float dusk = smoothstep(-0.35, 0.1, dot(n, uSun)) * (1.0 - smoothstep(0.1, 0.55, dot(n, uSun)));
          float fill = pow(max(dot(nb, uFill), 0.0), 1.6);

          // two layers of cloud, each at its own pace, and their shadow on the ground
          vec2 cu = vUv + vec2(uTime * 0.00075, 0.0);
          float cloud = texture2D(uClouds, cu).r;
          vec2 toSun = vec2(dot(uSun, e), dot(uSun, u)) * 0.0035;
          float shadow = texture2D(uClouds, cu + toSun).r;

          vec3 col = ground * (lit * 1.25 * mix(vec3(1.0, 0.80, 0.54), uTint, 0.35) + fill * vec3(0.27, 0.205, 0.145)) * (1.0 - 0.55 * shadow * lit);
          // the sea catches the sun
          vec3 r = reflect(-uSun, n);
          col += sea * uTint * pow(max(dot(r, v), 0.0), 18.0) * 0.55 * (1.0 - cloud);

          // cities: a warm haze with a white-hot heart, dimmed where it is day or cloudy
          float city = texture2D(uLights, vUv).r;
          float haze = texture2D(uLights, vUv, 3.5).r;
          float night = 1.0 - smoothstep(0.12, 0.6, sun);
          float twinkle = 0.88 + 0.12 * sin(uTime * 1.7 + vUv.x * 900.0 + vUv.y * 1300.0);
          vec3 lamps = vec3(1.0, 0.60, 0.20) * (city * 2.1 + haze * 1.6) + vec3(1.0, 0.86, 0.6) * pow(city, 2.0) * 2.0;
          col += lamps * night * twinkle * (1.0 - 0.75 * cloud) * smoothstep(0.02, 0.35, ndv);

          vec3 cloudCol = vec3(1.0, 0.80, 0.56) * (lit * 1.25 + dusk * 0.10 + fill * 0.085);
          col = mix(col, cloudCol, cloud * (0.42 + 0.5 * lit));

          // the air, thicker toward the edge and bright where the sun stands behind it
          float edge = 1.0 - ndv;
          float behind = smoothstep(-0.55, 0.85, dot(n, uSun));
          col += uTint * (pow(edge, 2.6) * 0.62 + pow(edge, 9.0) * 2.4) * behind;
          col += uTint * pow(edge, 4.0) * 0.10;
          col += vec3(1.0, 0.9, 0.7) * pow(edge, 14.0) * pow(behind, 3.0) * 1.6;
          col = 1.0 - exp(-col * uGlow * 1.25);                    // film-like shoulder: highlights keep their colour
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sphere = new SphereGeometry(1, 160, 96);
    sphere.rotateY(-Math.PI / 2); // longitude 0 at +z, as in fromLatLon
    this.earth.add(new Mesh(sphere, this.earthMat));

    this.haloMat = new ShaderMaterial({
      uniforms: { uSun: this.earthMat.uniforms.uSun!, uGlow: { value: 1 }, uTint: this.earthMat.uniforms.uTint! },
      side: BackSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 vN;
        void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uSun; uniform float uGlow; uniform vec3 uTint;
        varying vec3 vN;
        void main() {
          float edge = clamp(-vN.z / 0.55, 0.0, 1.0);          // 1 at the planet's silhouette, 0 at the halo's outer edge
          float side = pow(smoothstep(-0.55, 1.0, dot(normalize(vN.xy + 1e-5), normalize(uSun.xy))), 1.6);
          gl_FragColor = vec4(uTint * (pow(edge, 3.0) * 0.55 + pow(edge, 12.0) * 0.9) * (0.05 + side) * uGlow, 1.0);
        }`,
    });
    const halo = new Mesh(new SphereGeometry(1.2, 96, 64), this.haloMat);
    this.anchor.add(halo);
    this.disposables.push(sphere, halo.geometry, this.earthMat, this.haloMat);

    // ── the sun coming over the edge ──
    this.flareMat = new ShaderMaterial({
      uniforms: { uGlow: { value: 1 }, uTime: { value: 0 }, uTint: this.earthMat.uniforms.uTint! },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uGlow; uniform float uTime; uniform vec3 uTint; varying vec2 vP;
        void main() {
          float d = length(vP);
          float a = atan(vP.y, vP.x);
          float rays = 0.55 + 0.45 * sin(a * 9.0 + sin(a * 4.0 + uTime * 0.13) * 1.6 + uTime * 0.05);
          float fade = smoothstep(1.0, 0.1, d);
          float haze = pow(max(1.0 - d, 0.0), 3.2) * 0.42;
          float spokes = pow(max(1.0 - d, 0.0), 5.0) * rays * 0.55;
          float core = exp(-d * d * 520.0) * 1.5 + exp(-d * d * 70.0) * 0.5;
          vec3 col = uTint * (haze + spokes) * fade + mix(uTint, vec3(1.0, 0.95, 0.82), 0.7) * core;
          gl_FragColor = vec4(col * uGlow, 1.0);
        }`,
    });
    const flareGeo = new PlaneGeometry(2, 2);
    this.flare = new Mesh(flareGeo, this.flareMat);
    this.flare.renderOrder = 1;
    this.anchor.add(this.flare);
    this.disposables.push(flareGeo, this.flareMat);

    // ── lights on the financial centres ──
    const cityGeo = new BufferGeometry();
    cityGeo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.cityUnit.flatMap((v) => [v.x * 1.006, v.y * 1.006, v.z * 1.006])), 3),
    );
    cityGeo.setAttribute("aLevel", new BufferAttribute(new Float32Array(CITIES.length), 1));
    this.cityMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSize: { value: 16 }, uGlow: { value: 1 } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aLevel; uniform float uTime; uniform float uSize; varying float vL; varying float vRing;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float facing = dot(normalize(normalMatrix * position), normalize(-mv.xyz));
          vL = aLevel * smoothstep(0.0, 0.3, facing);
          vRing = aLevel > 0.9 ? fract(uTime * 0.42 + position.x * 3.0) : -1.0;   // an open session sends out a ring
          gl_PointSize = uSize * (0.55 + 0.45 * aLevel);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uGlow; varying float vL; varying float vRing;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.09, 0.0, d);
          float haze = pow(smoothstep(0.32, 0.0, d), 2.0) * 0.5;
          float ring = vRing < 0.0 ? 0.0 : smoothstep(0.035, 0.0, abs(d - vRing * 0.46)) * (1.0 - vRing) * 0.8;
          gl_FragColor = vec4(vec3(1.0, 0.84, 0.5) * (core + haze + ring) * vL * uGlow, 1.0);
        }`,
    });
    this.cityLights = new Points(cityGeo, this.cityMat);
    this.earth.add(this.cityLights);
    this.disposables.push(cityGeo, this.cityMat);

    // ── arcs between them ──
    ARCS.forEach(([a, b], i) => {
      const va = this.cityUnit[a]!;
      const vb = this.cityUnit[b]!;
      const angle = va.angleTo(vb);
      const pts: Vector3[] = [];
      for (let k = 0; k <= 28; k++) {
        const t = k / 28;
        const p = va
          .clone()
          .multiplyScalar(Math.sin((1 - t) * angle))
          .add(vb.clone().multiplyScalar(Math.sin(t * angle)))
          .normalize();
        pts.push(p.multiplyScalar(1.004 + Math.sin(Math.PI * t) * (0.04 + 0.16 * (angle / Math.PI))));
      }
      const geo = new TubeGeometry(new CatmullRomCurve3(pts), 72, 0.0016, 5, false);
      const mat = new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPhase: { value: i * 0.37 }, uSpeed: { value: 0.11 + (i % 3) * 0.035 }, uGlow: { value: 1 } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        vertexShader: `varying float vU; void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime; uniform float uPhase; uniform float uSpeed; uniform float uGlow;
          varying float vU;
          void main() {
            float head = fract(uTime * uSpeed + uPhase) * 1.6 - 0.3;       // runs past both ends, then rests
            float d = head - vU;
            float trail = d > 0.0 ? exp(-d * 9.0) : exp(d * 60.0);
            float ends = smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.94, vU);
            gl_FragColor = vec4(vec3(1.0, 0.78, 0.40) * (0.12 + 1.4 * trail) * ends * uGlow, 1.0);
          }`,
      });
      this.earth.add(new Mesh(geo, mat));
      this.arcMats.push(mat);
      this.disposables.push(geo, mat);
    });

    // ── the chart ──
    this.anchor.add(this.path);
    // one quad per bar, facing the viewer: a body with a soft edge, a wick that fades at its ends, a little bloom
    const quad = new PlaneGeometry(2, 2);
    const barGeo = new InstancedBufferGeometry();
    barGeo.index = quad.index;
    barGeo.setAttribute("position", quad.getAttribute("position"));
    const bars = CANDLES + GHOSTS + RAYS.length;
    barGeo.setAttribute("aAt", new InstancedBufferAttribute(new Float32Array(bars * 3), 3));
    barGeo.setAttribute("aBox", new InstancedBufferAttribute(new Float32Array(bars * 4), 4));
    barGeo.setAttribute("aTone", new InstancedBufferAttribute(new Float32Array(bars * 4), 4));
    barGeo.instanceCount = bars;
    const barMat = new ShaderMaterial({
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aAt; attribute vec4 aBox; attribute vec4 aTone;
        varying vec2 vP; varying vec4 vBox; varying vec4 vTone;
        void main() {
          vBox = aBox; vTone = aTone;
          vec2 reach = vec2(aBox.x, max(aBox.y + abs(aBox.z), aBox.w)) + 0.045 + aTone.w * 2.0;
          vP = position.xy * reach;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt + vec3(vP, 0.0), 1.0);
        }`,
      // aBox: half width, half height and centre of the body, half length of the wick; aTone: colour and softness
      fragmentShader: `
        varying vec2 vP; varying vec4 vBox; varying vec4 vTone;
        void main() {
          float soft = 0.0022 + vTone.w;
          vec2 q = vec2(vP.x, vP.y - vBox.z);
          vec2 e = abs(q) - vBox.xy;
          float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
          float body = vBox.y > 0.0 ? smoothstep(soft, -soft, d) : 0.0;
          float rise = clamp(q.y / max(vBox.y, 1e-4) * 0.5 + 0.5, 0.0, 1.0);
          float round = 1.0 - 0.3 * pow(clamp(abs(q.x) / vBox.x, 0.0, 1.0), 2.0);
          float wick = exp(-pow(vP.x / (0.0022 + vTone.w * 0.5), 2.0)) * smoothstep(1.0, 0.55, abs(vP.y) / max(vBox.w, 1e-4));
          float bloom = vBox.y > 0.0 ? exp(-max(d, 0.0) * 55.0) * 0.27 * smoothstep(0.045 + vTone.w * 2.0, 0.0, max(d, 0.0)) : 0.0;
          vec3 c = vTone.rgb * (body * round * mix(0.58, 1.0, rise) + wick * 0.55 * (1.0 - body) + bloom);
          c += vec3(1.0, 0.8, 0.46) * body * pow(rise, 3.0) * dot(vTone.rgb, vec3(0.17));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.bars = new Mesh(barGeo, barMat);
    this.bars.frustumCulled = false;
    this.path.add(this.bars);
    this.disposables.push(quad, barGeo, barMat);

    // the trend line: a ribbon with a bright core, and a pulse that runs up it
    const linePos = new Float32Array((LINE_STEPS + 1) * 6);
    const lineUv = new Float32Array((LINE_STEPS + 1) * 4);
    const lineIndex: number[] = [];
    for (let i = 0; i <= LINE_STEPS; i++) {
      const back = (i / LINE_STEPS) * CANDLES;
      const dx = this.side * STEP * 0.2;
      const dy = trend(back + 0.1) - trend(back - 0.1);
      const len = Math.hypot(dx, dy);
      for (const e of [0, 1]) {
        const o = (e ? 0.034 : -0.034) / len;
        linePos.set([this.chartX(back) - dy * o, trend(back) + dx * o, depth(back) + 0.01], (i * 2 + e) * 3);
        lineUv.set([i / LINE_STEPS, e * 2 - 1], (i * 2 + e) * 2);
      }
      if (i < LINE_STEPS) lineIndex.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const lineGeo = new BufferGeometry();
    lineGeo.setAttribute("position", new BufferAttribute(linePos, 3));
    lineGeo.setAttribute("uv", new BufferAttribute(lineUv, 2));
    lineGeo.setIndex(lineIndex);
    this.lineMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uColor: { value: AMBER.clone() } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime, uGlow; uniform vec3 uColor; varying vec2 vUv;
        void main() {
          float v2 = vUv.y * vUv.y;
          float ends = smoothstep(1.0, 0.72, vUv.x) * smoothstep(0.0, 0.05, vUv.x);
          float at = 1.15 - fract(uTime * 0.13) * 1.3;
          float pulse = exp(-pow((vUv.x - at) * 13.0, 2.0));
          float core = exp(-v2 * 190.0); float bloom = exp(-v2 * 9.0) * smoothstep(1.0, 0.6, abs(vUv.y));
          vec3 c = mix(uColor, vec3(1.0, 0.9, 0.68), core * 0.45) * (core * (0.62 + 0.7 * pulse) + bloom * (0.09 + 0.22 * pulse));
          gl_FragColor = vec4(c * ends * uGlow, 1.0);
        }`,
    });
    const line = new Mesh(lineGeo, this.lineMat);
    line.frustumCulled = false;
    this.path.add(line);
    this.disposables.push(lineGeo, this.lineMat);

    this.glowMat = new ShaderMaterial({
      uniforms: { uSize: { value: 60 } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; uniform float uSize; varying vec3 vC;
        void main() { vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * aSize * (${CAM_Z.toFixed(1)} / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec3 vC;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float halo = pow(smoothstep(1.0, 0.0, d), 3.0);
          gl_FragColor = vec4(vC * halo * 0.6 + mix(vC, vec3(dot(vC, vec3(0.5))), 0.5) * smoothstep(0.2, 0.04, d), 1.0);
        }`,
    });
    const lights = NODES + RAYS.length + 1;
    const glowGeo = new BufferGeometry();
    glowGeo.setAttribute("position", new BufferAttribute(new Float32Array(lights * 3), 3));
    glowGeo.setAttribute("aColor", new BufferAttribute(new Float32Array(lights * 3), 3));
    glowGeo.setAttribute("aSize", new BufferAttribute(new Float32Array(lights), 1));
    this.glows = new Points(glowGeo, this.glowMat);
    this.glows.frustumCulled = false;
    this.path.add(this.glows);
    this.disposables.push(glowGeo, this.glowMat);

    for (let i = 0; i < GHOSTS; i++)
      this.ghosts.push({
        back: ((i + Math.random() * 0.7) / GHOSTS) * CANDLES,
        up: Math.random() * 0.3 - 0.02,
        tall: 0.05 + Math.random() * 0.1,
        k: 0.4 + Math.random() * 0.6,
      });
    let c = 0;
    for (let i = 0; i < CANDLES; i++) {
      const o = c;
      c = clamp(c + (Math.random() - 0.46) * 0.8 - c * 0.16, -1, 1);
      this.candles.push({ o, c, h: Math.max(o, c) + 0.04 + Math.random() * 0.24, l: Math.min(o, c) - 0.04 - Math.random() * 0.24 });
    }
    this.newLive();

    // ── shock wave (successful sign-in) ──
    this.shockMat = new MeshBasicMaterial({
      color: 0xf2c75c,
      blending: AdditiveBlending,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const shockGeo = new RingGeometry(1.0, 1.035, 128);
    this.shock = new Mesh(shockGeo, this.shockMat);
    this.anchor.add(this.shock);
    this.disposables.push(shockGeo, this.shockMat);

    // ── gold dust ──
    const N = 340;
    const dustPos = new Float32Array(N * 3);
    const dustSeed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 16;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 8;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 7 - 0.5;
      dustSeed[i] = Math.random();
    }
    const dustGeo = new BufferGeometry();
    dustGeo.setAttribute("position", new BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("aSeed", new BufferAttribute(dustSeed, 1));
    this.dustMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uGlow: { value: 1 } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform float uDpr; varying float vA;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * (0.10 + aSeed * 0.2) + aSeed * 40.0) * 0.25;
          p.x += cos(uTime * (0.07 + aSeed * 0.15) + aSeed * 23.0) * 0.25;
          vA = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.6 + aSeed * 1.6) + aSeed * 90.0), 3.0);
          gl_PointSize = (1.2 + aSeed * 2.6) * uDpr;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uGlow; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.82, 0.46) * smoothstep(0.5, 0.0, d) * vA * 0.55 * uGlow, 1.0); }`,
    });
    this.dust = new Points(dustGeo, this.dustMat);
    this.scene.add(this.dust);
    this.disposables.push(dustGeo, this.dustMat);

    document.addEventListener("visibilitychange", this.onVisibility);
    canvas.addEventListener("webglcontextlost", this.onLost);
    this.ready = Promise.all(loads).then(() => {
      if (!this.running) this.draw();
    });
  }

  // ── what the page calls ──

  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    if (!this.running) this.draw();
  }

  /** Jump to a pose (no animation). */
  jump(p: GlobePose) {
    this.pose = { glow: 1, ...p };
    this.from = { ...this.pose };
    this.to = { ...this.pose };
    this.tweenT = 1;
    if (!this.running) this.draw();
  }

  /** Glide to a pose over `ms`. */
  go(p: GlobePose, ms = 1200) {
    if (this.opts.reducedMotion) return this.jump(p);
    this.from = { ...this.pose };
    this.to = { glow: 1, ...p };
    // the short way round the planet
    while (this.to.lon - this.from.lon > 180) this.to.lon -= 360;
    while (this.to.lon - this.from.lon < -180) this.to.lon += 360;
    this.tweenT = 0;
    this.tweenDur = ms / 1000;
  }

  react(kind: "key" | "error" | "success") {
    if (kind === "key") {
      this.kick = Math.min(1.4, this.kick + 0.45);
      return;
    }
    this.mood = { kind, left: kind === "success" ? 2.2 : 1.3 };
    this.liveTarget = kind === "success" ? 1.15 : -1.15;
    if (this.opts.reducedMotion) return this.draw();
    if (kind === "error") this.shake = 1;
    else {
      this.spinVel += 2.4;
      this.shockT = 0;
    }
  }

  /** Pointer position over the stage, -1..1 on both axes. */
  point(nx: number, ny: number) {
    this.pointer.x = clamp(nx, -1, 1);
    this.pointer.y = clamp(ny, -1, 1);
  }

  /** A drag of dx, dy CSS pixels: spins the planet. */
  drag(dx: number, dy: number) {
    this.spinVel += dx * 0.012;
    this.pitch = clamp(this.pitch + dy * 0.004, -0.5, 0.5);
    if (!this.running) {
      this.spin += dx * 0.006;
      this.draw();
    }
  }

  start() {
    if (this.opts.reducedMotion) return this.draw();
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.running = false;
    this.gone = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }

  // ── the loop ──

  private onVisibility = () => {
    if (document.hidden) {
      this.running = false;
      cancelAnimationFrame(this.raf);
    } else this.start();
  };
  private onLost = (e: Event) => {
    e.preventDefault();
    this.running = false;
    cancelAnimationFrame(this.raf);
  };

  private frame = (now: number) => {
    if (!this.running) return;
    // real elapsed time, so a slow machine drops frames instead of falling behind the page's own timings
    const dt = Math.min(0.12, (now - this.last) / 1000);
    this.last = now;
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number) {
    this.time += dt;
    if (this.tweenT < 1) {
      this.tweenT = Math.min(1, this.tweenT + dt / this.tweenDur);
      const k = ease(this.tweenT);
      const mix = (a: number, b: number) => a + (b - a) * k;
      this.pose = {
        x: mix(this.from.x, this.to.x),
        y: mix(this.from.y, this.to.y),
        r: mix(this.from.r, this.to.r),
        lon: mix(this.from.lon, this.to.lon),
        glow: mix(this.from.glow, this.to.glow),
      };
    }
    this.spin += (0.032 + this.spinVel) * dt;
    this.spinVel *= Math.exp(-dt * 1.5);
    this.pitch *= Math.exp(-dt * 0.6);
    this.parallax.x += (this.pointer.x - this.parallax.x) * Math.min(1, dt * 3);
    this.parallax.y += (this.pointer.y - this.parallax.y) * Math.min(1, dt * 3);
    this.shake *= Math.exp(-dt * 5.5);
    this.kick *= Math.exp(-dt * 3.2);
    if (this.mood && (this.mood.left -= dt) <= 0) this.mood = undefined;
    if (this.shockT >= 0 && (this.shockT += dt / 1.3) >= 1) this.shockT = -1;

    // the chart: the newest candle forms, then the whole series steps back by one
    this.frac += dt / CANDLE_SECONDS;
    const live = this.candles[CANDLES - 1]!;
    const wobble = Math.sin(this.time * 9) * 0.03 + Math.sin(this.time * 23) * 0.05 * this.kick;
    live.c = clamp(live.o + (this.liveTarget - live.o) * ease(Math.min(1, this.frac)) + wobble, -1.25, 1.25);
    live.h = Math.max(live.h, live.c, live.o);
    live.l = Math.min(live.l, live.c, live.o);
    if (this.frac >= 1) {
      this.frac -= 1;
      this.shifts++;
      this.candles.shift();
      this.candles.push({ o: live.c, h: live.c, l: live.c, c: live.c });
      this.newLive();
    }
  }

  private newLive() {
    const o = this.candles[CANDLES - 1]!.o;
    if (this.mood) this.liveTarget = clamp(o + (this.mood.kind === "success" ? 0.5 : -0.5), -1.2, 1.2);
    else this.liveTarget = clamp(o + (Math.random() - 0.46) * 0.8 - o * 0.16, -1, 1);
  }

  /** The chart climbs toward the card, whichever side it is on. */
  private chartX(back: number) {
    return this.side * (HEAD_X + back * STEP);
  }

  private col = new Color();

  private draw() {
    if (this.gone) return;
    const t = this.time;
    const halfH = Math.tan((FOV * Math.PI) / 360) * CAM_Z;
    const halfW = halfH * (this.w / this.h);
    // a slow breath, so the planet is never quite still
    const radius = this.pose.r * 2 * halfH * (1 + 0.008 * Math.sin(t * 0.26));
    const shakeX = Math.sin(t * 46) * this.shake * 0.09;
    this.anchor.position.set(this.pose.x * 2 * halfW + shakeX * radius, this.pose.y * 2 * halfH, 0);
    this.anchor.scale.setScalar(radius);
    this.tilt.rotation.x = 0.2 + this.pitch + this.parallax.y * 0.06;
    this.tilt.rotation.y = this.parallax.x * 0.08;
    this.earth.rotation.y = this.spin - (this.pose.lon * Math.PI) / 180;
    this.path.rotation.y = this.parallax.x * 0.06;
    this.path.rotation.x = this.parallax.y * 0.03;
    this.dust.rotation.y = t * 0.012 + this.parallax.x * 0.03;

    const glow = this.pose.glow;
    const radiusPx = this.pose.r * this.h;
    const breath = 0.86 + 0.14 * Math.sin(t * 0.52);
    const error = this.mood?.kind === "error";
    const moodK = this.mood ? smooth(0, 0.25, this.mood.left) : 0;

    // the sun drifts a few degrees along the edge
    const sunAt = 0.7 + 0.09 * Math.sin(t * 0.09);
    const sun = this.earthMat.uniforms.uSun!.value as Vector3;
    sun.set(this.side * Math.cos(sunAt), Math.sin(sunAt), -0.42).normalize();
    (this.earthMat.uniforms.uTint!.value as Color).set("#ffa842").lerp(RED_TINT, error ? moodK * 0.75 : 0);
    const lift = glow * (1 + (this.mood?.kind === "success" ? moodK * 0.45 : 0));
    this.earthMat.uniforms.uGlow!.value = lift;
    this.earthMat.uniforms.uTime!.value = t;
    this.haloMat.uniforms.uGlow!.value = lift * (0.9 + 0.1 * breath);
    this.flare.position.set(this.side * Math.cos(sunAt) * 1.012, Math.sin(sunAt) * 1.012, 0.02);
    this.flare.scale.setScalar(0.95);
    this.flareMat.uniforms.uGlow!.value = lift * breath;
    this.flareMat.uniforms.uTime!.value = t;

    this.dustMat.uniforms.uTime!.value = t;
    this.dustMat.uniforms.uDpr!.value = this.dpr;
    this.dustMat.uniforms.uGlow!.value = glow;
    for (const m of this.arcMats) {
      m.uniforms.uTime!.value = t;
      m.uniforms.uGlow!.value = glow;
    }

    if (t - this.sessionsCheckedAt > 20) {
      this.sessionsCheckedAt = t;
      this.open = new Set(this.opts.sessions());
      const level = this.cityLights.geometry.getAttribute("aLevel") as BufferAttribute;
      CITIES.forEach((c, i) => level.setX(i, c.session ? (this.open.has(c.session) ? 1 : 0.35) : 0.55));
      level.needsUpdate = true;
    }
    this.cityMat.uniforms.uTime!.value = t;
    this.cityMat.uniforms.uSize!.value = clamp(radiusPx / 9, 14, 56) * this.dpr;
    this.cityMat.uniforms.uGlow!.value = glow;

    // the chart
    const frac = Math.min(1, this.frac);
    const scroll = this.shifts + frac;
    const geo = this.bars.geometry;
    const at = geo.getAttribute("aAt") as InstancedBufferAttribute;
    const box = geo.getAttribute("aBox") as InstancedBufferAttribute;
    const tone = geo.getAttribute("aTone") as InstancedBufferAttribute;
    const half = STEP * 0.31;
    /** the foot of the slope fades out, and so does a bar that has just appeared */
    const seen = (back: number) => smooth(CANDLES - 1, CANDLES - 13, back);
    for (let i = 0; i < CANDLES; i++) {
      const c = this.candles[i]!;
      const young = CANDLES - 1 - i;
      const back = young + frac;
      const grow = young === 0 ? smooth(0, 0.25, frac) : 1;
      const isUp = c.c >= c.o;
      if (this.mood && young < 14) this.col.copy(this.mood.kind === "success" ? GREEN : RED);
      else this.col.copy(isUp ? AMBER : EMBER);
      const live = young === 0 ? 1.15 + 0.15 * Math.sin(t * 5) + this.kick * 0.25 : 1;
      this.col.multiplyScalar((isUp ? 0.92 : 0.8) * live * seen(back) * grow * glow);
      const mid = (c.h + c.l) / 2;
      at.setXYZ(i, this.chartX(back), slope(back) + mid * BAND, depth(back));
      box.setXYZW(
        i,
        half * grow,
        Math.max(Math.abs(c.c - c.o) * BAND * 0.5, 0.005),
        ((c.o + c.c) / 2 - mid) * BAND,
        Math.max((c.h - c.l) * BAND * 0.5, 0.006),
      );
      tone.setXYZW(i, this.col.r, this.col.g, this.col.b, 0);
    }
    this.ghosts.forEach((g, k) => {
      const i = CANDLES + k;
      const back = (g.back + scroll * 0.55) % CANDLES;
      const a = 0.15 * g.k * seen(back) * smooth(0, 5, back) * (0.8 + 0.2 * Math.sin(t * 0.7 + k * 2.1)) * glow;
      at.setXYZ(i, this.chartX(back), slope(back) + g.up, depth(back) - 0.02);
      box.setXYZW(i, half * 1.25, g.tall, 0, g.tall * 1.5);
      tone.setXYZW(i, AMBER.r * a, AMBER.g * a, AMBER.b * a, 0.012);
    });
    RAYS.forEach((r, k) => {
      const i = CANDLES + GHOSTS + k;
      const top = trend(r.back);
      const a = r.k * (0.8 + 0.2 * Math.sin(t * 0.9 + k * 3)) * glow;
      at.setXYZ(i, this.chartX(r.back), (top + r.foot) / 2, depth(r.back));
      box.setXYZW(i, 0.001, 0, 0, ((top - r.foot) / 2) * 1.25);
      tone.setXYZW(i, AMBER.r * a, AMBER.g * a, AMBER.b * a, 0);
    });
    at.needsUpdate = box.needsUpdate = tone.needsUpdate = true;

    const lineColor = this.lineMat.uniforms.uColor!.value as Color;
    lineColor.copy(AMBER);
    if (this.mood) lineColor.lerp(error ? RED : GREEN, moodK);
    this.lineMat.uniforms.uTime!.value = t;
    this.lineMat.uniforms.uGlow!.value = glow;

    const spot = this.glows.geometry.getAttribute("position") as BufferAttribute;
    const shade = this.glows.geometry.getAttribute("aColor") as BufferAttribute;
    const size = this.glows.geometry.getAttribute("aSize") as BufferAttribute;
    const light = (i: number, x: number, y: number, z: number, k: number, d: number) => {
      spot.setXYZ(i, x, y, z);
      shade.setXYZ(i, lineColor.r * k, lineColor.g * k, lineColor.b * k);
      size.setX(i, d);
    };
    for (let k = 0; k < NODES; k++) {
      const back = (k * NODE_GAP + scroll) % (NODES * NODE_GAP);
      const twinkle = 0.75 + 0.25 * Math.sin(t * 1.7 + k * 1.9);
      light(
        k,
        this.chartX(back),
        trend(back),
        depth(back) + 0.02,
        seen(back) * smooth(0, 3, back) * twinkle * glow,
        0.8 + 0.35 * ((k * 5) % 3),
      );
    }
    RAYS.forEach((r, k) =>
      light(NODES + k, this.chartX(r.back), r.foot, depth(r.back), 1.7 * r.k * (0.8 + 0.2 * Math.sin(t * 1.3 + k)) * glow, 1.9),
    );
    const now = this.candles[CANDLES - 1]!;
    light(NODES + RAYS.length, this.chartX(frac), slope(frac) + now.c * BAND, depth(frac) + 0.02, (0.35 + this.kick * 0.4) * glow, 1.6);
    spot.needsUpdate = shade.needsUpdate = size.needsUpdate = true;
    this.glowMat.uniforms.uSize!.value = radiusPx * 0.085 * this.dpr;

    if (this.shockT >= 0) {
      this.shock.visible = true;
      this.shock.scale.setScalar(1 + ease(this.shockT) * 1.9);
      this.shockMat.opacity = (1 - this.shockT) * 0.85 * glow;
    } else this.shock.visible = false;

    this.renderer.render(this.scene, this.camera);
  }
}

/** Latitude and longitude in degrees to a unit vector: y up, longitude 0 facing +z. */
function fromLatLon(lat: number, lon: number): [number, number, number] {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}
