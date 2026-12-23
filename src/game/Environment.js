// ============================================================================
//  Environment — décor « cour de récréation d'hiver » : ciel, soleil bas doré,
//  grille en fer forgé, préau, bancs, sapins, tableau noir, manche à air,
//  drapeaux et flocons qui suivent le vent.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  GRID_W,
  GRID_D,
  TEAMS,
  mulberry32,
  cellToWorldX,
  cellToWorldZ,
} from './constants.js';
import { getGlowTexture } from './BallisticsAndWindEngine.js';

const colorize = (g, hex) => {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
};

const SNOW_COUNT = 2400;

export class Environment {
  constructor(scene, arena) {
    this.scene = scene;
    this.arena = arena;
    this.disposables = [];
    this.root = new THREE.Group();
    scene.add(this.root);
    this._boardKey = '';

    this._lights();
    this._sky();
    this._ground();
    this._fence();
    this._preau();
    this._benches();
    this._trees();
    this._board();
    this._windsock();
    this._flags();
    this._snow();
  }

  _track(o) {
    this.disposables.push(o);
    return o;
  }

  // ------------------------------------------------------------------ lumières
  _lights() {
    const s = this.scene;
    // Remplissage bleuté : donne aux ombres leur teinte bleue froide
    this.hemi = new THREE.HemisphereLight(0x86a8e6, 0xc9d8ff, 1.25);
    s.add(this.hemi);
    // Soleil d'hiver bas et doré
    this.sun = new THREE.DirectionalLight(0xffe8c2, 2.9);
    this.sun.position.set(-31, 17, 13);
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(2048, 2048);
    sh.camera.left = -27;
    sh.camera.right = 27;
    sh.camera.top = 22;
    sh.camera.bottom = -22;
    sh.camera.near = 1;
    sh.camera.far = 100;
    sh.bias = -0.0004;
    sh.normalBias = 0.035;
    sh.radius = 3;
    s.add(this.sun, this.sun.target);
    // petit contre-jour froid
    this.rim = new THREE.DirectionalLight(0x7fa0e0, 0.5);
    this.rim.position.set(24, 10, -18);
    s.add(this.rim);
  }

  _sky() {
    const mat = this._track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x5f97e6) },
          mid: { value: new THREE.Color(0xb4d3f6) },
          bottom: { value: new THREE.Color(0xffe6bf) },
          sunDir: { value: new THREE.Vector3(-31, 17, 13).normalize() },
        },
        vertexShader: `varying vec3 vP;
          void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir; varying vec3 vP;
          void main(){
            float h = clamp(vP.y, 0.0, 1.0);
            vec3 c = mix(bottom, mid, smoothstep(0.0, 0.22, h));
            c = mix(c, top, smoothstep(0.18, 0.85, h));
            float s = max(dot(normalize(vP), normalize(sunDir)), 0.0);
            c += vec3(1.0, 0.8, 0.5) * pow(s, 18.0) * 0.5 + vec3(1.0,0.9,0.7) * pow(s, 220.0) * 1.2;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const sky = new THREE.Mesh(this._track(new THREE.SphereGeometry(380, 28, 16)), mat);
    sky.renderOrder = -10;
    this.root.add(sky);
    this.sky = sky;
    this.scene.fog = new THREE.Fog(0xe9e4dc, 70, 230);
  }

  // ------------------------------------------------------------------ sol
  _ground() {
    // texture de neige procédurale (grains bleutés + scintillements)
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#f7faff';
    g.fillRect(0, 0, 512, 512);
    const rng = mulberry32(42);
    for (let i = 0; i < 3500; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 1 + rng() * 3.5;
      g.fillStyle = `rgba(${170 + rng() * 40},${195 + rng() * 40},255,${0.05 + rng() * 0.12})`;
      g.beginPath();
      g.ellipse(x, y, r * 1.8, r, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fillRect(rng() * 512, rng() * 512, 1.5, 1.5);
    }
    const tex = this._track(new THREE.CanvasTexture(c));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 36);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const plane = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(420, 420)),
      this._track(new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.96 })),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.002;
    plane.receiveShadow = true;
    this.root.add(plane);

    // aire de jeu légèrement tassée
    const court = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(GRID_W + 0.4, GRID_D + 0.4)),
      this._track(new THREE.MeshStandardMaterial({ color: 0xeaf1ff, roughness: 0.98 })),
    );
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.004;
    court.receiveShadow = true;
    this.root.add(court);

    // lignes de quadrillage discrètes
    const pts = [];
    for (let x = 0; x <= GRID_W; x++) pts.push(x - GRID_W / 2, 0.012, -GRID_D / 2, x - GRID_W / 2, 0.012, GRID_D / 2);
    for (let z = 0; z <= GRID_D; z++) pts.push(-GRID_W / 2, 0.012, z - GRID_D / 2, GRID_W / 2, 0.012, z - GRID_D / 2);
    const lg = this._track(new THREE.BufferGeometry());
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(
      lg,
      this._track(new THREE.LineBasicMaterial({ color: 0x7f9fd6, transparent: true, opacity: 0.28 })),
    );
    this.root.add(lines);

    // ligne médiane (marquage de cour d'école)
    const mid = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(0.14, GRID_D)),
      this._track(new THREE.MeshBasicMaterial({ color: 0xff9a5a, transparent: true, opacity: 0.35 })),
    );
    mid.rotation.x = -Math.PI / 2;
    mid.position.y = 0.01;
    this.root.add(mid);
  }

  // ------------------------------------------------------------------ grille fer forgé
  _fence() {
    const hx = GRID_W / 2 + 1.2;
    const hz = GRID_D / 2 + 1.2;
    const iron = this._track(new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.45, metalness: 0.7 }));
    const snowW = this._track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    const posts = [];
    const step = 0.9;
    const nx = Math.round((hx * 2) / step);
    const nz = Math.round((hz * 2) / step);
    for (let i = 0; i <= nx; i++) {
      const x = -hx + (i * hx * 2) / nx;
      posts.push([x, -hz], [x, hz]);
    }
    for (let i = 1; i < nz; i++) {
      const z = -hz + (i * hz * 2) / nz;
      posts.push([-hx, z], [hx, z]);
    }
    const postG = this._track(new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6));
    const tipG = this._track(new THREE.ConeGeometry(0.065, 0.2, 6));
    const pm = new THREE.InstancedMesh(postG, iron, posts.length);
    const tm = new THREE.InstancedMesh(tipG, iron, posts.length);
    const d = new THREE.Object3D();
    posts.forEach(([x, z], i) => {
      d.position.set(x, 0.75, z);
      d.updateMatrix();
      pm.setMatrixAt(i, d.matrix);
      d.position.set(x, 1.6, z);
      d.updateMatrix();
      tm.setMatrixAt(i, d.matrix);
    });
    pm.castShadow = false;
    this.root.add(pm, tm);
    const rail = (len, x, z, rotY) => {
      [0.35, 1.1].forEach((y) => {
        const m = new THREE.Mesh(this._track(new THREE.BoxGeometry(len, 0.045, 0.045)), iron);
        m.position.set(x, y, z);
        m.rotation.y = rotY;
        this.root.add(m);
      });
      const cap = new THREE.Mesh(this._track(new THREE.BoxGeometry(len, 0.04, 0.1)), snowW);
      cap.position.set(x, 1.14, z);
      cap.rotation.y = rotY;
      this.root.add(cap);
    };
    rail(hx * 2, 0, -hz, 0);
    rail(hx * 2, 0, hz, 0);
    rail(hz * 2, -hx, 0, Math.PI / 2);
    rail(hz * 2, hx, 0, Math.PI / 2);
  }

  // ------------------------------------------------------------------ préau
  _preau() {
    const wood = this._track(new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 }));
    const woodDark = this._track(new THREE.MeshStandardMaterial({ color: 0x6a4220, roughness: 0.9 }));
    const white = this._track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    const g = new THREE.Group();
    const cx = -8;
    const cz = -GRID_D / 2 - 6;
    g.position.set(cx, 0, cz);
    const postG = this._track(new THREE.BoxGeometry(0.3, 2.9, 0.3));
    [-5, -1.7, 1.7, 5].forEach((x) => {
      [-2, 2].forEach((z) => {
        const p = new THREE.Mesh(postG, wood);
        p.position.set(x, 1.45, z);
        p.castShadow = true;
        g.add(p);
      });
    });
    const roof = new THREE.Mesh(this._track(new THREE.BoxGeometry(11.6, 0.2, 5.4)), woodDark);
    roof.position.set(0, 3.05, 0);
    roof.rotation.x = 0.1;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);
    const snow = new THREE.Mesh(this._track(new THREE.BoxGeometry(11.7, 0.34, 5.5)), white);
    snow.position.set(0, 3.27, 0);
    snow.rotation.x = 0.1;
    snow.castShadow = true;
    g.add(snow);
    const back = new THREE.Mesh(this._track(new THREE.BoxGeometry(10.4, 1.9, 0.16)), wood);
    back.position.set(0, 1.4, -2.1);
    back.castShadow = true;
    g.add(back);
    // petits fanions colorés
    const flagMats = [0xff5a4a, 0xffd23a, 0x3a8bff, 0x4ad28a];
    for (let i = 0; i < 12; i++) {
      const f = new THREE.Mesh(
        this._track(new THREE.ConeGeometry(0.16, 0.34, 3)),
        this._track(new THREE.MeshBasicMaterial({ color: flagMats[i % 4] })),
      );
      f.position.set(-5 + i * 0.9, 2.78 - Math.sin((i / 11) * Math.PI) * -0.0, 2.55);
      f.rotation.x = Math.PI;
      g.add(f);
    }
    this.root.add(g);
  }

  _makeBench() {
    const wood = this._track(new THREE.MeshStandardMaterial({ color: 0x9a6a38, roughness: 0.85 }));
    const iron = this._track(new THREE.MeshStandardMaterial({ color: 0x2a2d35, roughness: 0.5, metalness: 0.6 }));
    const white = this._track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    const b = new THREE.Group();
    const seat = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.7, 0.07, 0.46)), wood);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.7, 0.4, 0.06)), wood);
    back.position.set(0, 0.8, -0.2);
    back.rotation.x = -0.12;
    const sSnow = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.64, 0.1, 0.4)), white);
    sSnow.position.y = 0.55;
    const bSnow = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.64, 0.07, 0.1)), white);
    bSnow.position.set(0, 1.03, -0.22);
    [seat, back, sSnow, bSnow].forEach((m) => {
      m.castShadow = true;
      b.add(m);
    });
    [-0.75, 0.75].forEach((x) => {
      const l = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.06, 0.46, 0.42)), iron);
      l.position.set(x, 0.23, 0);
      b.add(l);
    });
    return b;
  }

  _benches() {
    const spots = [
      [-1, -GRID_D / 2 - 2.6, 0],
      [8, -GRID_D / 2 - 2.6, 0.1],
      [-6, GRID_D / 2 + 2.6, Math.PI],
      [7.5, GRID_D / 2 + 2.6, Math.PI - 0.1],
      [-GRID_W / 2 - 2.8, 3, Math.PI / 2],
      [GRID_W / 2 + 2.8, -4, -Math.PI / 2],
      [-8, -GRID_D / 2 - 6.9, 0],
    ];
    spots.forEach(([x, z, r]) => {
      const b = this._makeBench();
      b.position.set(x, 0, z);
      b.rotation.y = r;
      this.root.add(b);
    });
  }

  // ------------------------------------------------------------------ sapins
  _trees() {
    const parts = [];
    const add = (g, color, y) => {
      g.translate(0, y, 0);
      parts.push(colorize(g, color));
    };
    add(new THREE.CylinderGeometry(0.17, 0.24, 1.3, 8), 0x6b4423, 0.65);
    const greens = [0x1e5a3a, 0x246a42, 0x2b7a4b, 0x32885a];
    for (let i = 0; i < 4; i++) {
      const r = 1.55 - i * 0.3;
      const h = 1.75 - i * 0.12;
      const y = 1.35 + i * 0.95 + h / 2 - 0.3;
      add(new THREE.ConeGeometry(r, h, 11), greens[i], y);
      add(new THREE.ConeGeometry(r * 0.62, h * 0.52, 11), 0xfafcff, y + h * 0.25);
    }
    const geo = this._track(mergeGeometries(parts, false));
    parts.forEach((p) => p.dispose());
    const mat = this._track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    const CAP = 150;
    this.trees = new THREE.InstancedMesh(geo, mat, CAP);
    this.trees.castShadow = true;
    this.trees.receiveShadow = true;
    this.trees.frustumCulled = false;
    this.root.add(this.trees);

    // arbres extérieurs
    const rng = mulberry32(2024);
    this.outsideTrees = [];
    const avoid = [
      [-8, -GRID_D / 2 - 6, 9],
      [8, -GRID_D / 2 - 5, 6],
      [-1, -GRID_D / 2 - 3, 3],
    ];
    let tries = 0;
    while (this.outsideTrees.length < 82 && tries++ < 2000) {
      const x = (rng() - 0.5) * 120;
      const z = (rng() - 0.5) * 100;
      if (Math.abs(x) < GRID_W / 2 + 4.5 && Math.abs(z) < GRID_D / 2 + 4.5) continue;
      if (avoid.some(([ax, az, r]) => Math.hypot(x - ax, z - az) < r)) continue;
      if (z > GRID_D / 2 + 3 && z < 44 && Math.abs(x) < 34) continue; // dégage la vue côté caméra
      const near = Math.hypot(Math.max(0, Math.abs(x) - GRID_W / 2), Math.max(0, Math.abs(z) - GRID_D / 2));
      const s = 1.0 + rng() * 1.3 + Math.min(near, 30) * 0.02;
      this.outsideTrees.push({ x, z, s, r: rng() * 6.28 });
    }
  }

  _applyTrees() {
    const d = new THREE.Object3D();
    let n = 0;
    this.outsideTrees.forEach((t) => {
      d.position.set(t.x, 0, t.z);
      d.rotation.set(0, t.r, 0);
      d.scale.setScalar(t.s);
      d.updateMatrix();
      this.trees.setMatrixAt(n++, d.matrix);
    });
    this.arena.treeCells.forEach((t, i) => {
      d.position.set(cellToWorldX(t.cx), 0, cellToWorldZ(t.cz));
      d.rotation.set(0, i * 1.7, 0);
      d.scale.set(0.52, 1.04, 0.52);
      d.updateMatrix();
      this.trees.setMatrixAt(n++, d.matrix);
    });
    this.trees.count = n;
    this.trees.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ tableau noir
  _board() {
    const wood = this._track(new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 }));
    const cvs = document.createElement('canvas');
    cvs.width = 1024;
    cvs.height = 448;
    this.boardCtx = cvs.getContext('2d');
    this.boardTex = this._track(new THREE.CanvasTexture(cvs));
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex.anisotropy = 4;
    const g = new THREE.Group();
    g.position.set(7.5, 0, -GRID_D / 2 - 4.6);
    const frame = new THREE.Mesh(this._track(new THREE.BoxGeometry(6.0, 2.8, 0.16)), wood);
    frame.position.y = 2.55;
    frame.castShadow = true;
    const board = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(5.6, 2.45)),
      this._track(new THREE.MeshBasicMaterial({ map: this.boardTex, toneMapped: false })),
    );
    board.position.set(0, 2.55, 0.085);
    g.add(frame, board);
    [-2.5, 2.5].forEach((x) => {
      const leg = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.16, 2.2, 0.16)), wood);
      leg.position.set(x, 1.1, -0.1);
      leg.castShadow = true;
      g.add(leg);
    });
    const ledge = new THREE.Mesh(this._track(new THREE.BoxGeometry(5.7, 0.08, 0.28)), wood);
    ledge.position.set(0, 1.28, 0.12);
    g.add(ledge);
    const snow = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(6.0, 0.14, 0.3)),
      this._track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })),
    );
    snow.position.set(0, 3.99, 0);
    g.add(snow);
    this.root.add(g);
    this.setScore(4, 4, 1, 0, true);
  }

  /** Met à jour le score écrit à la craie sur le tableau noir. */
  setScore(red, blue, turn, team, force = false) {
    const key = `${red}|${blue}|${turn}|${team}`;
    if (!force && key === this._boardKey) return;
    this._boardKey = key;
    const g = this.boardCtx;
    g.fillStyle = '#1b2a24';
    g.fillRect(0, 0, 1024, 448);
    const grd = g.createLinearGradient(0, 0, 1024, 448);
    grd.addColorStop(0, 'rgba(255,255,255,0.06)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 448);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 5;
    g.setLineDash([18, 12]);
    g.strokeRect(18, 18, 988, 412);
    g.setLineDash([]);
    g.textAlign = 'center';
    g.fillStyle = '#f4f7ff';
    g.font = 'bold 56px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillText('LA GUERRE DES FORTS', 512, 100);
    g.font = 'bold 150px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillStyle = '#ff7a70';
    g.fillText(String(red), 270, 270);
    g.fillStyle = '#f4f7ff';
    g.font = 'bold 90px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillText('—', 512, 250);
    g.fillStyle = '#7db4ff';
    g.font = 'bold 150px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillText(String(blue), 754, 270);
    g.font = 'bold 42px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillStyle = '#ff9d95';
    g.fillText('BONNETS ROUGES', 270, 330);
    g.fillStyle = '#9cc6ff';
    g.fillText('ÉCHARPES BLEUES', 754, 330);
    g.fillStyle = '#ffe8a8';
    g.font = 'bold 44px "Comic Sans MS","Chalkboard SE",cursive';
    g.fillText(`Tour ${turn} · ${TEAMS[team].name}`, 512, 395);
    // petit bonhomme de neige à la craie
    g.strokeStyle = '#f4f7ff';
    g.lineWidth = 4;
    [[70, 380, 26], [70, 335, 18]].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    });
    this.boardTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ manche à air
  _windsock() {
    const g = new THREE.Group();
    const poleMat = this._track(new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.5, metalness: 0.3 }));
    const pole = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.045, 0.07, 4.6, 10)), poleMat);
    pole.position.y = 2.3;
    pole.castShadow = true;
    g.add(pole);
    this.sockHead = new THREE.Group();
    this.sockHead.position.y = 4.55;
    g.add(this.sockHead);
    const hub = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.09, 10, 8)), poleMat);
    this.sockHead.add(hub);
    const ring = new THREE.Mesh(this._track(new THREE.TorusGeometry(0.4, 0.028, 8, 24)), poleMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = 0.02;
    this.sockHead.add(ring);
    const red = this._track(new THREE.MeshStandardMaterial({ color: 0xff4a2a, roughness: 0.7, side: THREE.DoubleSide }));
    const white = this._track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }));
    this.sockSegs = [];
    const len = 0.5;
    let parent = this.sockHead;
    for (let i = 0; i < 6; i++) {
      const r0 = 0.4 - i * 0.05;
      const r1 = 0.4 - (i + 1) * 0.05;
      const seg = new THREE.Group();
      seg.position.x = i === 0 ? 0.02 : len;
      parent.add(seg);
      const m = new THREE.Mesh(
        this._track(new THREE.CylinderGeometry(r1, r0, len, 14, 1, true)),
        i % 2 ? white : red,
      );
      m.rotation.z = -Math.PI / 2;
      m.position.x = len / 2;
      m.castShadow = true;
      seg.add(m);
      this.sockSegs.push(seg);
      parent = seg;
    }
    this.sockGroup = g;
    this.root.add(g);
  }

  // ------------------------------------------------------------------ drapeaux
  _flags() {
    this.flags = [];
    const poleMat = this._track(new THREE.MeshStandardMaterial({ color: 0xd9dde6, roughness: 0.4, metalness: 0.5 }));
    const gold = this._track(new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.3, metalness: 0.6 }));
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.04, 0.055, 4.3, 8)), poleMat);
      pole.position.y = 2.15;
      pole.castShadow = true;
      g.add(pole);
      const ball = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.09, 8, 6)), gold);
      ball.position.y = 4.35;
      g.add(ball);
      const head = new THREE.Group();
      head.position.y = 3.75;
      g.add(head);
      const geo = this._track(new THREE.PlaneGeometry(1.5, 0.85, 12, 5));
      geo.translate(0.75, 0, 0);
      const orig = geo.attributes.position.array.slice();
      const mat = this._track(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      const cloth = new THREE.Mesh(geo, mat);
      head.add(cloth);
      this.root.add(g);
      this.flags.push({ group: g, head, geo, orig, mat, phase: i * 1.3 });
    }
  }

  /** À appeler après arena.loadMap : arbres intérieurs, drapeaux, manche à air. */
  applyMap() {
    this._applyTrees();
    const a = this.arena;
    this.sockGroup.position.set(0, a.sock.y, 0);
    a.flagCells.forEach((f, i) => {
      const fl = this.flags[i];
      if (!fl) return;
      fl.group.position.set(cellToWorldX(f.cx), a.base[f.cz * GRID_W + f.cx], cellToWorldZ(f.cz));
      fl.mat.color.setHex(TEAMS[f.team].color);
    });
  }

  // ------------------------------------------------------------------ flocons
  _snow() {
    const N = SNOW_COUNT;
    this.snowPos = new Float32Array(N * 3);
    this.snowVel = new Float32Array(N * 2); // vitesse de chute, phase
    for (let i = 0; i < N; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 90;
      this.snowPos[i * 3 + 1] = Math.random() * 36;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
      this.snowVel[i * 2] = 1.1 + Math.random() * 1.5;
      this.snowVel[i * 2 + 1] = Math.random() * 6.28;
    }
    const geo = this._track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const mat = this._track(
      new THREE.PointsMaterial({
        map: getGlowTexture(),
        color: 0xffffff,
        size: 0.26,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        sizeAttenuation: true,
        fog: false,
      }),
    );
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.root.add(this.snowPoints);
    this.snowGeo = geo;
  }

  // ------------------------------------------------------------------ update
  update(dt, time, wind) {
    const s = wind.strength;
    // flocons : la dérive suit le vecteur de vent
    const p = this.snowPos;
    const v = this.snowVel;
    const wx = wind.dx * wind.speed * 0.22;
    const wz = wind.dz * wind.speed * 0.22;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const ph = v[i * 2 + 1];
      p[i * 3] += (wx + Math.sin(time * 0.9 + ph) * 0.35) * dt;
      p[i * 3 + 1] -= v[i * 2] * dt;
      p[i * 3 + 2] += (wz + Math.cos(time * 0.8 + ph) * 0.35) * dt;
      if (p[i * 3 + 1] < 0) {
        p[i * 3 + 1] = 34 + Math.random() * 2;
        p[i * 3] = (Math.random() - 0.5) * 90;
        p[i * 3 + 2] = (Math.random() - 0.5) * 70;
      }
      if (p[i * 3] > 45) p[i * 3] -= 90;
      else if (p[i * 3] < -45) p[i * 3] += 90;
      if (p[i * 3 + 2] > 35) p[i * 3 + 2] -= 70;
      else if (p[i * 3 + 2] < -35) p[i * 3 + 2] += 70;
    }
    this.snowGeo.attributes.position.needsUpdate = true;

    // manche à air
    const yaw = Math.atan2(-wind.dz, wind.dx);
    this.sockHead.rotation.y += (yaw - this.sockHead.rotation.y) * Math.min(1, dt * 3);
    // éviter les tours complets
    let dy = yaw - this.sockHead.rotation.y;
    if (Math.abs(dy) > Math.PI) this.sockHead.rotation.y += Math.sign(dy) * Math.PI * 2;
    const droop = (1 - Math.min(1, s * 1.35)) * 1.35;
    this.sockSegs.forEach((seg, i) => {
      const flutter = Math.sin(time * 7 + i * 0.9) * 0.07 * (0.2 + s);
      seg.rotation.z = -droop / this.sockSegs.length + flutter * (i + 1) * 0.35;
      seg.rotation.y = Math.sin(time * 5 + i * 0.7) * 0.06 * (0.3 + s) * (i + 1) * 0.5;
    });

    // drapeaux
    this.flags.forEach((f) => {
      f.head.rotation.y += (yaw - f.head.rotation.y) * Math.min(1, dt * 3);
      dy = yaw - f.head.rotation.y;
      if (Math.abs(dy) > Math.PI) f.head.rotation.y += Math.sign(dy) * Math.PI * 2;
      const pos = f.geo.attributes.position.array;
      const amp = 0.06 + s * 0.2;
      for (let i = 0; i < pos.length; i += 3) {
        const ox = f.orig[i];
        const oy = f.orig[i + 1];
        const u = ox / 1.5;
        pos[i + 2] = Math.sin(time * 5.5 + u * 5.5 + f.phase) * amp * u;
        pos[i + 1] = oy - u * u * 0.32 * (1 - s) + Math.sin(time * 3 + u * 3 + f.phase) * 0.03 * u;
      }
      f.geo.attributes.position.needsUpdate = true;
    });
  }

  dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.hemi, this.sun, this.sun.target, this.rim);
    this.sun.shadow.map && this.sun.shadow.map.dispose();
    this.trees.dispose();
    this.disposables.forEach((o) => o.dispose && o.dispose());
  }
}
