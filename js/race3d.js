// Bright Sunlit Futuristic Cyber-Eco 3D Racing Engine v5 (Three.js, 100% offline)
// - Bright daytime sky, sunlit lush park grass, bright blue-white F1 kerbs, elevated monorail & bright skyline
// - Sculpted 3D neon portal archways (Blue A / Orange B / Purple C / Emerald D) that cruise cleanly in front of the car for calm reading, then blast through on confirm!
// - Full Free-Drive Arcade mode with Easy / Normal / Hard speeds & Sci-Fi Laser Barriers + Golden Energy Coins

const LANE_LAYOUTS = {
  2: [-3.5, 3.5],
  3: [-4.5, 0, 4.5],
  4: [-5.1, -1.7, 1.7, 5.1]
};

const GATE_PALETTES = {
  2: [
    { hex: 0x10b981, css: "#059669", light: "#34d399", badge: "✓", gesture: "⬅ Tay trái" },
    { hex: 0xf43f5e, css: "#e11d48", light: "#fb7185", badge: "✕", gesture: "Tay phải ➡" }
  ],
  3: [
    { hex: 0x0284c7, css: "#0284c7", light: "#38bdf8", badge: "A", gesture: "⬅ Tay trái" },
    { hex: 0xf97316, css: "#ea580c", light: "#fbbf24", badge: "B", gesture: "🙌 Hai tay" },
    { hex: 0x9333ea, css: "#7c3aed", light: "#c084fc", badge: "C", gesture: "Tay phải ➡" }
  ],
  4: [
    { hex: 0x0284c7, css: "#0284c7", light: "#38bdf8", badge: "A", gesture: "✋ Vùng A" },
    { hex: 0x10b981, css: "#059669", light: "#34d399", badge: "B", gesture: "✋ Vùng B" },
    { hex: 0xf97316, css: "#ea580c", light: "#fbbf24", badge: "C", gesture: "✋ Vùng C" },
    { hex: 0x9333ea, css: "#7c3aed", light: "#c084fc", badge: "D", gesture: "✋ Vùng D" }
  ]
};

export function getGatePalette(laneCount) {
  return GATE_PALETTES[laneCount] || GATE_PALETTES[3];
}

export class Race3DEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.THREE = window.THREE;
    this.scene = null;
    this.camera = null;
    this.renderer = null;

    this.carGroup = null;
    this.wheels = [];
    this.exhaustFlames = [];
    this.shieldMesh = null;
    this.feverAura = null;

    this.roadTexture = null;
    this.kerbTexture = null;
    this.grassTexture = null;
    this.dashTexture = null;
    this.laneDividers = [];
    this.laneHighlightBeam = null;

    this.sceneryPool = [];
    this.archPool = [];
    this.monorailTrain = null;
    this.clouds = [];
    this.emberPoints = null;

    // Quiz/Chest/Finish gate state
    this.activeGateGroup = null;
    this.gateEntries = [];
    this.gateZ = -70;
    this.gateHoldZ = -21; // Comfortable front reading position (just like Xe Dua Thong Thai video!)
    this.gatePhase = "idle"; // "glide_in" | "hold" | "dash" | "passed"
    this.gateType = null; // "question" | "chest" | "finish"
    this.gateResolved = false;

    this.particles = [];

    this.laneCount = 3;
    this.targetLane = 1;
    this.carX = 0;
    this.carTilt = 0;
    this.baseSpeed = 30;
    this.feverLevel = 0;
    this.hasShield = false;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.running = false;
    this.paused = false;
    this.lastTime = 0;
    this.elapsed = 0;
    this.rafId = null;

    this.onGateCross = null;

    // Free-Drive Arcade Mode
    this.arcadeActive = false;
    this.arcadeObjects = [];
    this.arcadeSpawnTimer = 0;
    this.arcadeSpeed = 34;
    this.arcadeMaxSpeed = 62;
    this.arcadeObstacleChance = 0.45;
    this.arcadeDistance = 0;
    this.arcadeMagnetTime = 0;
    this.arcadeTurboTime = 0;
    this.arcadeInvulnTime = 0;
    this.onArcadeEvent = null;

    this.init();
  }

  init() {
    const THREE = this.THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5ec8f2);
    this.scene.fog = new THREE.FogExp2(0x8be0f7, 0.0028);

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.2, 420);
    this.camera.position.set(0, 6.2, 13.8);
    this.camera.lookAt(0, 2.3, -24);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance"
    });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    // BRIGHT SUNNY DAYLIGHT LIGHTING (crisp, joyful, high-contrast on TV & laptops!)
    const hemi = new THREE.HemisphereLight(0xe0f7ff, 0x34d399, 1.55);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.45);
    sunLight.position.set(28, 52, 26);
    this.scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    fillLight.position.set(-24, 18, 12);
    this.scene.add(fillLight);

    this.buildBrightSkyAndHorizon();
    this.buildRoadAndKerbs();
    this.buildScenery();
    this.buildCar();

    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  buildBrightSkyAndHorizon() {
    const THREE = this.THREE;

    // 1. Bright Daytime Cyber-Eco Sky Gradient (Azure Blue -> Bright Cyan -> Sunny Mist Horizon)
    const skyCanvas = document.createElement("canvas");
    skyCanvas.width = 64;
    skyCanvas.height = 512;
    const sCtx = skyCanvas.getContext("2d");
    const grad = sCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, "#0284c7");
    grad.addColorStop(0.28, "#38bdf8");
    grad.addColorStop(0.55, "#7dd3fc");
    grad.addColorStop(0.74, "#cffafe");
    grad.addColorStop(0.86, "#ecfeff");
    grad.addColorStop(1.0, "#a7f3d0");
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 64, 512);

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(300, 24, 18),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(skyCanvas), side: THREE.BackSide, fog: false })
    );
    this.scene.add(skyDome);

    // 2. Warm Bright Sun Disc + Soft Halo
    const sunHalo = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.35, fog: false })
    );
    sunHalo.position.set(42, 62, -230);
    this.scene.add(sunHalo);

    const sunCore = new THREE.Mesh(
      new THREE.CircleGeometry(14, 36),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false })
    );
    sunCore.position.set(42, 62, -228);
    this.scene.add(sunCore);

    // 3. Soft Sunlit Green-Teal Distant Hills & Bright Futuristic Glass City Skyline
    const hillMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      flatShading: true,
      roughness: 0.85
    });
    const hillSpecs = [
      [-125, 16, -210, 58, 38],
      [-65, 14, -225, 48, 30],
      [68, 15, -225, 52, 34],
      [128, 18, -205, 60, 42]
    ];
    for (const [x, y, z, r, h] of hillSpecs) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), hillMat);
      m.position.set(x, y - 4, z);
      this.scene.add(m);
    }

    // Bright Futuristic White-Blue Glass Skyline Towers
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      metalness: 0.35,
      roughness: 0.25
    });
    const winMat = new THREE.MeshBasicMaterial({ color: 0x0284c7 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      const tx = side * (30 + idx * 15 + (i % 3) * 3);
      const tz = -175 - (idx % 3) * 16;
      const th = 16 + ((i * 11) % 28);
      const tw = 5.5 + (i % 3) * 2.2;

      const t = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), towerMat);
      t.position.set(tx, th / 2, tz);
      this.scene.add(t);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.6, th * 0.78, 0.3), winMat);
      strip.position.set(tx, th / 2, tz + tw / 2 + 0.08);
      this.scene.add(strip);
    }

    // 4. Elevated White-Cyan Monorail Sky-Bridge + Animated Bullet Train (like video 01:10!)
    const bridgeY = 22;
    const bridgeZ = -142;
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(290, 1.5, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.2, roughness: 0.3 })
    );
    beam.position.set(0, bridgeY, bridgeZ);
    this.scene.add(beam);

    const beamAccent = new THREE.Mesh(
      new THREE.BoxGeometry(290, 0.4, 2.6),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
    );
    beamAccent.position.set(0, bridgeY - 0.55, bridgeZ);
    this.scene.add(beamAccent);

    [-95, -45, 45, 95].forEach((px) => {
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.45, bridgeY, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 })
      );
      p.position.set(px, bridgeY / 2, bridgeZ);
      this.scene.add(p);
    });

    const train = new THREE.Group();
    const tBody = new THREE.Mesh(
      new THREE.BoxGeometry(28, 2.5, 2.5),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })
    );
    train.add(tBody);
    const tWin = new THREE.Mesh(
      new THREE.BoxGeometry(26, 0.9, 2.65),
      new THREE.MeshBasicMaterial({ color: 0x0284c7 })
    );
    tWin.position.y = 0.25;
    train.add(tWin);
    train.position.set(-120, bridgeY + 2.0, bridgeZ);
    this.scene.add(train);
    this.monorailTrain = train;

    // 5. Fluffy White Daytime Clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      fog: false
    });
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.8 - b * 0.7, 0), cloudMat);
        puff.position.set((b - 1) * 4.0, (b % 2) * 1.2, 0);
        puff.scale.set(1.55, 0.55, 0.85);
        cg.add(puff);
      }
      cg.position.set((i - 6) * 30, 42 + (i % 3) * 9, -150 - (i % 4) * 26);
      this.scene.add(cg);
      this.clouds.push(cg);
    }

    // 6. Subtle Bright Sunlit Sparkles
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 110;
      positions[i * 3 + 1] = 2 + Math.random() * 28;
      positions[i * 3 + 2] = -Math.random() * 170 + 10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.emberPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.32, transparent: true, opacity: 0.55 })
    );
    this.scene.add(this.emberPoints);
  }

  buildRoadAndKerbs() {
    const THREE = this.THREE;

    // 1. Bright Sunlit Lush Park Grass (vivid mowed stripes!)
    const gCanvas = document.createElement("canvas");
    gCanvas.width = 256;
    gCanvas.height = 256;
    const gCtx = gCanvas.getContext("2d");
    gCtx.fillStyle = "#22c55e";
    gCtx.fillRect(0, 0, 256, 256);
    gCtx.fillStyle = "#16a34a";
    gCtx.fillRect(0, 0, 256, 128);
    gCtx.fillStyle = "rgba(187, 247, 208, 0.22)";
    for (let i = 0; i < 360; i++) {
      gCtx.fillRect(Math.random() * 256, Math.random() * 256, 4, 8);
    }
    const grassTex = new THREE.CanvasTexture(gCanvas);
    grassTex.wrapS = THREE.RepeatWrapping;
    grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(16, 28);
    this.grassTexture = grassTex;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9, metalness: 0.02 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.06, -120);
    this.scene.add(ground);

    // 2. Clean Bright Daylight Racing Asphalt (slate-blue gray so colorful gates & car pop!)
    const rCanvas = document.createElement("canvas");
    rCanvas.width = 512;
    rCanvas.height = 512;
    const rCtx = rCanvas.getContext("2d");
    const rGrad = rCtx.createLinearGradient(0, 0, 512, 0);
    rGrad.addColorStop(0, "#334155");
    rGrad.addColorStop(0.5, "#3f4f66");
    rGrad.addColorStop(1, "#334155");
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 1200; i++) {
      rCtx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(15,23,42,0.06)";
      rCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 7);
    }

    // Crisp bright white racing edge lines
    rCtx.fillStyle = "#ffffff";
    rCtx.fillRect(10, 0, 12, 512);
    rCtx.fillRect(490, 0, 12, 512);

    // Subtle speed chevrons
    rCtx.strokeStyle = "rgba(186, 230, 253, 0.22)";
    rCtx.lineWidth = 9;
    for (let y = 64; y < 512; y += 128) {
      rCtx.beginPath();
      rCtx.moveTo(185, y + 36);
      rCtx.lineTo(256, y);
      rCtx.lineTo(327, y + 36);
      rCtx.stroke();
    }

    const roadTex = new THREE.CanvasTexture(rCanvas);
    roadTex.wrapS = THREE.RepeatWrapping;
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 20);
    this.roadTexture = roadTex;

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(15.6, 300),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.55, metalness: 0.12 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -120);
    this.scene.add(road);

    // 3. Vibrant Royal-Blue & White Racing Kerbs + White Stadium Guardrails (matching video!)
    const kCanvas = document.createElement("canvas");
    kCanvas.width = 64;
    kCanvas.height = 256;
    const kCtx = kCanvas.getContext("2d");
    kCtx.fillStyle = "#0284c7";
    kCtx.fillRect(0, 0, 64, 128);
    kCtx.fillStyle = "#ffffff";
    kCtx.fillRect(0, 128, 64, 128);
    const kerbTex = new THREE.CanvasTexture(kCanvas);
    kerbTex.wrapS = THREE.RepeatWrapping;
    kerbTex.wrapT = THREE.RepeatWrapping;
    kerbTex.repeat.set(1, 46);
    this.kerbTexture = kerbTex;

    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.45 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
    const blueRailMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });

    [-8.15, 8.15].forEach((x) => {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 300), kerbMat);
      kerb.position.set(x, 0.08, -120);
      this.scene.add(kerb);

      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.96, 300), wallMat);
      wall.position.set(x + (x > 0 ? 0.68 : -0.68), 0.48, -120);
      this.scene.add(wall);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 300), blueRailMat);
      strip.position.set(x + (x > 0 ? 0.68 : -0.68), 0.78, -120);
      this.scene.add(strip);
    });

    // Dynamic active-lane floor glow carpet
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.26
    });
    this.laneHighlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 120), beamMat);
    this.laneHighlightBeam.rotation.x = -Math.PI / 2;
    this.laneHighlightBeam.position.set(0, 0.03, -54);
    this.scene.add(this.laneHighlightBeam);

    this.rebuildLaneDividers(3);
  }

  rebuildLaneDividers(laneCount) {
    const THREE = this.THREE;
    this.laneDividers.forEach((m) => this.scene.remove(m));
    this.laneDividers = [];

    const centers = LANE_LAYOUTS[laneCount] || LANE_LAYOUTS[3];
    const dCanvas = document.createElement("canvas");
    dCanvas.width = 32;
    dCanvas.height = 128;
    const dCtx = dCanvas.getContext("2d");
    dCtx.clearRect(0, 0, 32, 128);
    dCtx.fillStyle = "rgba(255, 255, 255, 0.92)";
    dCtx.fillRect(6, 0, 20, 74);
    const dashTex = new THREE.CanvasTexture(dCanvas);
    dashTex.wrapS = THREE.RepeatWrapping;
    dashTex.wrapT = THREE.RepeatWrapping;
    dashTex.repeat.set(1, 34);
    this.dashTexture = dashTex;

    const divMat = new THREE.MeshBasicMaterial({ map: dashTex, transparent: true });
    for (let i = 0; i < centers.length - 1; i++) {
      const x = (centers[i] + centers[i + 1]) / 2;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 280), divMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.025, -110);
      this.scene.add(line);
      this.laneDividers.push(line);
    }

    const width = laneCount === 4 ? 3.1 : laneCount === 2 ? 5.8 : 4.2;
    this.laneHighlightBeam.scale.x = width / 3.8;
  }

  buildScenery() {
    const THREE = this.THREE;

    // Bright Crisp Trackside Banners
    const bCanvas = document.createElement("canvas");
    bCanvas.width = 256;
    bCanvas.height = 512;
    const bCtx = bCanvas.getContext("2d");
    const grad = bCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#0284c7");
    grad.addColorStop(0.5, "#0ea5e9");
    grad.addColorStop(1, "#0369a1");
    bCtx.fillStyle = grad;
    bCtx.fillRect(0, 0, 256, 512);
    bCtx.strokeStyle = "#ffffff";
    bCtx.lineWidth = 12;
    bCtx.strokeRect(8, 8, 240, 496);
    bCtx.fillStyle = "#ffffff";
    bCtx.font = "900 46px sans-serif";
    bCtx.textAlign = "center";
    bCtx.fillText("CYAN", 128, 165);
    bCtx.fillStyle = "#fef08a";
    bCtx.fillText("RACE", 128, 225);
    bCtx.fillStyle = "#e0f2fe";
    bCtx.font = "800 26px sans-serif";
    bCtx.fillText("AI VISION", 128, 305);
    bCtx.fillStyle = "#bbf7d0";
    bCtx.font = "700 22px sans-serif";
    bCtx.fillText("TURBO 3D", 128, 355);
    const bannerTex = new THREE.CanvasTexture(bCanvas);

    // Bright Sunlit Park Trees & Bushes
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x15803d, flatShading: true, roughness: 0.7 });
    const leafBright = new THREE.MeshStandardMaterial({ color: 0x22c55e, flatShading: true, roughness: 0.65 });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, flatShading: true, roughness: 0.75 });
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.35, roughness: 0.25 });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const count = 20;
    for (let i = 0; i < count; i++) {
      const z = -i * 14;
      const pair = new THREE.Group();
      pair.position.z = z;

      [-1, 1].forEach((side) => {
        for (let tIdx = 0; tIdx < 2; tIdx++) {
          const tree = new THREE.Group();
          const sc = tIdx === 0 ? 1.05 + (i % 3) * 0.16 : 0.8 + (i % 2) * 0.2;
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.4, 2.3, 6), trunkMat);
          trunk.position.y = 1.15;
          tree.add(trunk);

          if ((i + tIdx) % 2 === 0) {
            const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.15, 3.5, 7), leafDark);
            c1.position.y = 3.2;
            tree.add(c1);
            const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.8, 7), leafBright);
            c2.position.y = 5.1;
            tree.add(c2);
          } else {
            const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 0), leafBright);
            crown1.position.y = 3.7;
            tree.add(crown1);
            const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), bushMat);
            crown2.position.set(0.9, 3.0, 0.4);
            tree.add(crown2);
          }

          tree.scale.setScalar(sc);
          tree.position.set(side * (13.0 + tIdx * 6.8 + (i % 3) * 1.4), 0, tIdx * 4.5);
          pair.add(tree);
        }

        if (i % 2 === 0) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 6.5, 8), lampPoleMat);
          pole.position.set(side * 9.9, 3.25, 0);
          pair.add(pole);

          const banner = new THREE.Mesh(
            new THREE.PlaneGeometry(1.7, 3.4),
            new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide })
          );
          banner.position.set(side * 9.9, 4.35, 0.16);
          banner.rotation.y = side > 0 ? -0.32 : 0.32;
          pair.add(banner);
        } else {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 8.2, 8), lampPoleMat);
          post.position.set(side * 9.9, 4.1, 0);
          pair.add(post);

          const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.24), lampPoleMat);
          arm.position.set(side * 8.9, 8.1, 0);
          pair.add(arm);

          const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.24, 0.55), lampGlowMat);
          lamp.position.set(side * 8.2, 7.95, 0);
          pair.add(lamp);
        }
      });

      this.scene.add(pair);
      this.sceneryPool.push(pair);
    }

    // Crisp White-Blue Stadium Overhead Arches
    const archMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42
    });
    for (let i = 0; i < 5; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(11.2, 0.15, 8, 32, Math.PI), archMat);
      arch.position.set(0, 0, -i * 52 - 20);
      this.scene.add(arch);
      this.archPool.push(arch);
    }
  }

  buildCar() {
    const THREE = this.THREE;
    const car = new THREE.Group();

    const sapphireMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      metalness: 0.45,
      roughness: 0.2
    });
    const whiteGloss = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.25,
      roughness: 0.15
    });
    const darkCarbon = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.4,
      roughness: 0.45
    });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x00f0ff });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.22, 4.7), darkCarbon);
    floor.position.set(0, 0.32, 0);
    car.add(floor);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 3.7), sapphireMat);
    body.position.set(0, 0.66, 0.15);
    car.add(body);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 1.8), whiteGloss);
    nose.position.set(0, 0.58, -2.25);
    car.add(nose);

    const fWing = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.12, 0.62), whiteGloss);
    fWing.position.set(0, 0.3, -2.95);
    car.add(fWing);
    const fWingGlow = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 0.12), cyanGlow);
    fWingGlow.position.set(0, 0.32, -3.28);
    car.add(fWingGlow);

    [-1.18, 1.18].forEach((x) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 2.35), whiteGloss);
      pod.position.set(x, 0.6, 0.3);
      car.add(pod);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 2.2), cyanGlow);
      stripe.position.set(x, 0.72, 0.3);
      car.add(stripe);
    });

    // Mascot Driver Helmet inside cockpit
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.48, 18, 14), whiteGloss);
    helmet.position.set(0, 1.34, 0.05);
    car.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.24, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ color: 0x0284c7 })
    );
    visor.position.set(0, 1.36, 0.02);
    visor.rotation.y = Math.PI;
    car.add(visor);

    const rollbar = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.07, 8, 18, Math.PI), sapphireMat);
    rollbar.position.set(0, 1.12, 0.45);
    car.add(rollbar);

    [-0.95, 0.95].forEach((x) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.48), darkCarbon);
      strut.position.set(x, 1.05, 1.98);
      car.add(strut);
    });
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.15, 0.68), whiteGloss);
    spoiler.position.set(0, 1.5, 2.02);
    car.add(spoiler);
    const spoilerEdge = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.09, 0.14), cyanGlow);
    spoilerEdge.position.set(0, 1.5, 2.38);
    car.add(spoilerEdge);

    // Rear badge plate
    const plateCanvas = document.createElement("canvas");
    plateCanvas.width = 256;
    plateCanvas.height = 96;
    const pCtx = plateCanvas.getContext("2d");
    pCtx.fillStyle = "#0369a1";
    pCtx.fillRect(0, 0, 256, 96);
    pCtx.strokeStyle = "#ffffff";
    pCtx.lineWidth = 6;
    pCtx.strokeRect(4, 4, 248, 88);
    pCtx.fillStyle = "#ffffff";
    pCtx.font = "900 40px sans-serif";
    pCtx.textAlign = "center";
    pCtx.fillText("CYAN-01", 128, 63);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.48),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(plateCanvas) })
    );
    plate.position.set(0, 0.72, 2.05);
    car.add(plate);

    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const hubMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const wheelCoords = [
      [-1.42, 0.48, -1.65],
      [1.42, 0.48, -1.65],
      [-1.48, 0.54, 1.48],
      [1.48, 0.54, 1.48]
    ];
    wheelCoords.forEach(([x, y, z], idx) => {
      const wg = new THREE.Group();
      const rad = idx >= 2 ? 0.54 : 0.48;
      const wWidth = idx >= 2 ? 0.52 : 0.44;
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, wWidth, 18), tireMat);
      tire.rotation.z = Math.PI / 2;
      wg.add(tire);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.52, rad * 0.52, wWidth + 0.03, 12), hubMat);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);

      wg.position.set(x, y, z);
      car.add(wg);
      this.wheels.push(wg);
    });

    [-0.56, 0.56].forEach((x) => {
      const flameMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.88 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.85, 12), flameMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(x, 0.52, 3.0);
      car.add(cone);
      this.exhaustFlames.push(cone);
    });

    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(2.75, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x38f6ff, transparent: true, opacity: 0.25, wireframe: true })
    );
    shield.position.set(0, 1.0, 0);
    shield.visible = false;
    car.add(shield);
    this.shieldMesh = shield;

    const aura = new THREE.Mesh(
      new THREE.RingGeometry(1.85, 2.55, 32),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.set(0, 0.08, 0.1);
    aura.visible = false;
    car.add(aura);
    this.feverAura = aura;

    car.position.set(0, 0, 1.2);
    this.scene.add(car);
    this.carGroup = car;
  }

  // Sculpted High-Contrast Bright Portal Answer Card (inspired by Xe Dua Thong Thai video!)
  createGateTexture(badge, text, gestureText, accentCss, lightCss, isBoss = false) {
    const canvas = document.createElement("canvas");
    canvas.width = 560;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, 560, 360);

    // Rich vibrant glossy portal card background
    const bgGrad = ctx.createLinearGradient(0, 26, 0, 344);
    if (isBoss) {
      bgGrad.addColorStop(0, "#b91c1c");
      bgGrad.addColorStop(1, "#450a0a");
    } else {
      bgGrad.addColorStop(0, accentCss);
      bgGrad.addColorStop(1, "#0f172a");
    }

    this.roundRect(ctx, 14, 34, 532, 312, 36);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Inner bright glossy bevel border
    ctx.lineWidth = 10;
    ctx.strokeStyle = isBoss ? "#fca5a5" : lightCss;
    ctx.stroke();

    // Soft top glossy highlight reflection
    this.roundRect(ctx, 28, 44, 504, 70, 26);
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    ctx.fill();

    // Circular glowing letter medal at top center (A / B / C / D)
    ctx.beginPath();
    ctx.arc(280, 44, 38, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = isBoss ? "#ef4444" : lightCss;
    ctx.stroke();

    ctx.fillStyle = isBoss ? "#991b1b" : accentCss;
    ctx.font = "900 40px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, 280, 46);

    // Crisp HUGE bold white answer text (super readable from 3m away on a TV!)
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 10;
    const rawLen = String(text || "").trim().length;
    const baseSize = rawLen <= 14 ? 54 : rawLen <= 26 ? 44 : 38;
    const lines = this.wrapText(ctx, text, 488, baseSize);
    const fontSize = lines.length >= 3 ? Math.min(baseSize, 36) : lines.length === 2 ? Math.min(baseSize, 44) : baseSize;
    ctx.font = `900 ${fontSize}px 'Segoe UI', system-ui, sans-serif`;
    const lineH = fontSize + 11;
    const startY = 182 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, 280, startY + idx * lineH);
    });
    ctx.shadowBlur = 0;

    // Bottom crisp gesture pill
    this.roundRect(ctx, 125, 276, 310, 48, 24);
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 24px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(gestureText, 280, 301);

    const tex = new this.THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  wrapText(ctx, text, maxWidth, fontSize) {
    ctx.font = `900 ${fontSize}px 'Segoe UI', system-ui, sans-serif`;
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    if (lines.length > 3) {
      const trimmed = lines.slice(0, 3);
      trimmed[2] = trimmed[2].slice(0, Math.max(4, trimmed[2].length - 2)) + "…";
      return trimmed;
    }
    return lines;
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  clearActiveGate() {
    if (this.activeGateGroup) {
      this.scene.remove(this.activeGateGroup);
      this.activeGateGroup = null;
    }
    this.gateEntries = [];
    this.gateType = null;
    this.gatePhase = "idle";
  }

  // Sculpted 3D Arch Portal Builder (thick double-layer glowing archway + tunnel depth + entry arrows!)
  buildSculptedArch(gateW, gateH, accentHex, lightHex) {
    const THREE = this.THREE;
    const arch = new THREE.Group();

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: accentHex,
      emissiveIntensity: 0.42,
      metalness: 0.3,
      roughness: 0.2
    });
    const neonTubeMat = new THREE.MeshBasicMaterial({ color: lightHex });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.3 });

    // Heavy sculptural left & right arch pillars with plinth bases & glowing inner strips
    [-gateW / 2, gateW / 2].forEach((px) => {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.55, 1.5), baseMat);
      plinth.position.set(px, 0.275, 0);
      arch.add(plinth);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, gateH, 1.25), frameMat);
      pillar.position.set(px, gateH / 2, 0);
      arch.add(pillar);

      const innerGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, gateH - 0.3, 1.32), neonTubeMat);
      innerGlow.position.set(px + (px < 0 ? 0.22 : -0.22), gateH / 2, 0);
      arch.add(innerGlow);
    });

    // Sculpted arched crown canopy on top of the gate (deep tunnel arch!)
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.65, 0.52, 1.4), frameMat);
    topDeck.position.set(0, gateH + 0.15, 0);
    arch.add(topDeck);

    const topNeon = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.3, 0.16, 1.48), neonTubeMat);
    topNeon.position.set(0, gateH - 0.12, 0);
    arch.add(topNeon);

    // Glowing floor entry carpet extending forward from portal
    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(gateW - 0.36, 4.6),
      new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.32 })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, 0.04, 1.2);
    arch.add(floorGlow);

    return arch;
  }

  // Quizizz-style calm reading: gates glide smoothly to z = -22 and HOLD in front of the car while you read & steer!
  spawnQuestionGates(question) {
    const THREE = this.THREE;
    this.clearActiveGate();

    const options = question.options || ["A", "B", "C"];
    const laneCount = Math.min(4, Math.max(2, options.length));
    this.setLaneCount(laneCount);

    const centers = LANE_LAYOUTS[laneCount];
    const palette = getGatePalette(laneCount);
    const isBoss = question.type === "boss";

    const group = new THREE.Group();
    const gateW = laneCount === 4 ? 3.25 : laneCount === 2 ? 5.8 : 4.35;
    const gateH = 3.85;

    this.gateEntries = [];

    options.slice(0, laneCount).forEach((optText, i) => {
      const p = palette[i];
      const sub = new THREE.Group();
      sub.position.set(centers[i], 0, 0);

      const accentHex = isBoss ? 0xdc2626 : p.hex;
      const lightHex = isBoss ? 0xfca5a5 : parseInt(p.light.replace("#", ""), 16);

      // Sculpted 3D Archway Portal
      const arch = this.buildSculptedArch(gateW, gateH, accentHex, lightHex);
      sub.add(arch);

      // Shimmering holographic curtain inside portal
      const curtainMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide
      });
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(gateW - 0.45, gateH - 0.2), curtainMat);
      curtain.position.set(0, gateH / 2, 0);
      sub.add(curtain);

      // HUGE ultra-crisp glossy Answer Card mounted prominently on the archway!
      const tex = this.createGateTexture(p.badge, optText, p.gesture, p.css, p.light, isBoss);
      const boardW = laneCount === 4 ? 3.65 : laneCount === 2 ? 6.2 : 4.75;
      const boardH = boardW * (360 / 560);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(boardW, boardH),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true })
      );
      board.position.set(0, gateH + boardH * 0.36, 0.78);
      sub.add(board);

      group.add(sub);
      this.gateEntries.push({ group: sub, curtainMat, colorHex: accentHex });
    });

    // Hold closer (-18.5) so the HUGE sculpted answer portals fill the center view clearly!
    this.gateZ = -74;
    this.gateHoldZ = -18.5;
    this.gatePhase = "glide_in";
    group.position.z = this.gateZ;
    this.scene.add(group);
    this.activeGateGroup = group;
    this.gateType = "question";
    this.gateResolved = false;
  }

  spawnMysteryChests() {
    const THREE = this.THREE;
    this.clearActiveGate();
    this.setLaneCount(3);

    const centers = LANE_LAYOUTS[3];
    const group = new THREE.Group();
    this.gateEntries = [];

    const labels = ["RƯƠNG BÍ ẨN #1", "RƯƠNG BÍ ẨN #2", "RƯƠNG BÍ ẨN #3"];
    const gestures = ["⬅ Tay trái", "🙌 Hai tay", "Tay phải ➡"];

    centers.forEach((cx, i) => {
      const sub = new THREE.Group();
      sub.position.set(cx, 0, 0);

      const arch = this.buildSculptedArch(4.0, 3.6, 0xd97706, 0xfef08a);
      sub.add(arch);

      const chest = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 1.25, 1.25),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x92400e, metalness: 0.6, roughness: 0.2 })
      );
      chest.add(box);
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(1.82, 0.24, 1.32),
        new THREE.MeshBasicMaterial({ color: 0x38f6ff })
      );
      trim.position.y = 0.22;
      chest.add(trim);
      chest.position.set(0, 1.85, 0);
      sub.add(chest);

      const tex = this.createGateTexture("🎁", labels[i], gestures[i], "#d97706", "#fde047", false);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(4.1, 2.65),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true })
      );
      board.position.set(0, 5.05, 0.72);
      sub.add(board);

      group.add(sub);
      this.gateEntries.push({ group: sub, chest, colorHex: 0xfbbf24 });
    });

    this.gateZ = -70;
    this.gateHoldZ = -19.5;
    this.gatePhase = "glide_in";
    group.position.z = this.gateZ;
    this.scene.add(group);
    this.activeGateGroup = group;
    this.gateType = "chest";
    this.gateResolved = false;
  }

  // Trigger dramatic turbo dash straight THROUGH the sculpted portal!
  dashThroughGate() {
    if (this.activeGateGroup && !this.gateResolved && this.gatePhase !== "dash") {
      this.gatePhase = "dash";
    }
  }

  // Backward-compatible alias
  boostGateArrival() {
    this.dashThroughGate();
  }

  spawnFinishArch() {
    const THREE = this.THREE;
    this.clearActiveGate();
    this.setLaneCount(3);
    this.setTargetLane(1);

    const group = new THREE.Group();
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0284c7, emissiveIntensity: 0.35 });

    [-7.8, 7.8].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.8, 1.1), pillarMat);
      p.position.set(x, 3.9, 0);
      group.add(p);
    });

    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 256;
    const ctx = c.getContext("2d");
    const sq = 32;
    for (let y = 0; y < 256; y += sq) {
      for (let x = 0; x < 1024; x += sq) {
        ctx.fillStyle = (x / sq + y / sq) % 2 === 0 ? "#ffffff" : "#0f172a";
        ctx.fillRect(x, y, sq, sq);
      }
    }
    ctx.fillStyle = "rgba(2, 132, 199, 0.94)";
    ctx.fillRect(260, 44, 504, 168);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.strokeRect(260, 44, 504, 168);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 106px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FINISH", 512, 130);

    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(16.6, 3.9),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
    );
    banner.position.set(0, 7.0, 0.55);
    group.add(banner);

    this.gateZ = -65;
    this.gatePhase = "dash";
    group.position.z = this.gateZ;
    this.scene.add(group);
    this.activeGateGroup = group;
    this.gateType = "finish";
    this.gateResolved = false;
  }

  setLaneCount(count) {
    if (this.laneCount !== count) {
      this.laneCount = count;
      this.rebuildLaneDividers(count);
    }
    this.targetLane = Math.min(this.targetLane, count - 1);
  }

  setTargetLane(laneIdx) {
    this.targetLane = Math.max(0, Math.min(this.laneCount - 1, laneIdx));
  }

  setBaseSpeed(speed) {
    this.baseSpeed = speed;
  }

  setFeverLevel(level) {
    this.feverLevel = level;
    if (this.feverAura) {
      this.feverAura.visible = level >= 1;
      this.feverAura.material.color.setHex(level >= 2 ? 0xfbbf24 : 0x00f0ff);
    }
  }

  setShield(active) {
    this.hasShield = !!active;
    if (this.shieldMesh) this.shieldMesh.visible = this.hasShield;
  }

  getEffectiveSpeed() {
    if (this.arcadeActive) {
      return this.arcadeSpeed * (this.arcadeTurboTime > 0 ? 1.5 : 1.0);
    }
    const dashMult = this.gatePhase === "dash" ? 1.75 : 1.0;
    return this.baseSpeed * dashMult * (this.feverLevel >= 2 ? 1.3 : this.feverLevel === 1 ? 1.15 : 1.0);
  }

  // ==================== FREE-DRIVE ARCADE ENGINE ====================
  startArcadeMode(cfg = {}) {
    this.clearActiveGate();
    this.clearArcadeObjects();
    this.setLaneCount(3);
    this.setTargetLane(1);
    this.arcadeActive = true;
    this.arcadeSpeed = cfg.startSpeed || 34;
    this.arcadeMaxSpeed = cfg.maxSpeed || 64;
    this.arcadeObstacleChance = cfg.doubleChance || 0.42;
    this.arcadeDistance = 0;
    this.arcadeSpawnTimer = 0.6;
    this.arcadeMagnetTime = 0;
    this.arcadeTurboTime = 0;
    this.arcadeInvulnTime = 0;
  }

  stopArcadeMode() {
    this.arcadeActive = false;
    this.clearArcadeObjects();
  }

  clearArcadeObjects() {
    for (const obj of this.arcadeObjects) this.scene.remove(obj.mesh);
    this.arcadeObjects = [];
  }

  spawnArcadeWave() {
    const THREE = this.THREE;
    const centers = LANE_LAYOUTS[3];
    const spawnZ = -132;

    const progress = Math.min(1, this.arcadeDistance / 1800);
    const numObstacles = Math.random() < this.arcadeObstacleChance + progress * 0.25 ? 2 : 1;
    const lanes = [0, 1, 2];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    const obstacleLanes = lanes.slice(0, numObstacles);
    const safeLane = lanes[numObstacles];

    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.25 });
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    for (const lane of obstacleLanes) {
      const grp = new THREE.Group();
      [-1.55, 1.55].forEach((px) => {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.9, 8), pylonMat);
        pylon.position.set(px, 0.95, 0);
        grp.add(pylon);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), laserMat);
        cap.position.set(px, 1.92, 0);
        grp.add(cap);
      });

      [0.55, 1.05, 1.55].forEach((ly) => {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.1, 8), laserMat);
        beam.rotation.z = Math.PI / 2;
        beam.position.set(0, ly, 0);
        grp.add(beam);
      });

      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), warnMat);
      beacon.position.set(0, 2.38, 0);
      grp.add(beacon);

      grp.position.set(centers[lane], 0, spawnZ);
      this.scene.add(grp);
      this.arcadeObjects.push({ kind: "barrier", lane, mesh: grp, spinPart: beacon });
    }

    if (Math.random() < 0.18) {
      const pTypes = [
        { id: "shield", color: 0x0ea5e9 },
        { id: "magnet", color: 0x9333ea },
        { id: "turbo", color: 0xf59e0b }
      ];
      const p = pTypes[Math.floor(Math.random() * pTypes.length)];
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.76, 0),
        new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.55 })
      );
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      grp.add(core);
      grp.add(ring);
      grp.position.set(centers[safeLane], 1.4, spawnZ - 2);
      this.scene.add(grp);
      this.arcadeObjects.push({ kind: "powerup", powerId: p.id, lane: safeLane, mesh: grp, spinPart: grp });
    } else {
      for (let c = 0; c < 3; c++) {
        const coinGrp = new THREE.Group();
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.58, 0),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5, metalness: 0.5, roughness: 0.15 })
        );
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.78, 0.07, 6, 18),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        coinGrp.add(gem);
        coinGrp.add(halo);
        coinGrp.position.set(centers[safeLane], 1.25, spawnZ + (c - 1) * 6.5);
        this.scene.add(coinGrp);
        this.arcadeObjects.push({ kind: "coin", lane: safeLane, mesh: coinGrp, spinPart: coinGrp });
      }
    }
  }

  updateArcade(dt, speed) {
    this.arcadeSpeed = Math.min(this.arcadeMaxSpeed, this.arcadeSpeed + dt * 0.55);
    this.arcadeDistance += dt * speed * 0.85;

    if (this.arcadeMagnetTime > 0) this.arcadeMagnetTime = Math.max(0, this.arcadeMagnetTime - dt);
    if (this.arcadeTurboTime > 0) {
      this.arcadeTurboTime = Math.max(0, this.arcadeTurboTime - dt);
      this.setFeverLevel(2);
    } else if (this.feverLevel === 2) {
      this.setFeverLevel(0);
    }
    if (this.arcadeInvulnTime > 0) {
      this.arcadeInvulnTime = Math.max(0, this.arcadeInvulnTime - dt);
      if (this.carGroup) this.carGroup.visible = Math.floor(this.arcadeInvulnTime * 16) % 2 === 0;
    } else if (this.carGroup && !this.carGroup.visible) {
      this.carGroup.visible = true;
    }

    this.arcadeSpawnTimer -= dt;
    if (this.arcadeSpawnTimer <= 0) {
      this.spawnArcadeWave();
      this.arcadeSpawnTimer = Math.max(0.82, 1.55 - (this.arcadeSpeed - 30) * 0.016);
    }

    const carZ = 1.2;
    for (let i = this.arcadeObjects.length - 1; i >= 0; i--) {
      const obj = this.arcadeObjects[i];
      obj.mesh.position.z += dt * speed;
      if (obj.spinPart) obj.spinPart.rotation.y += dt * 3.8;

      if (obj.kind === "coin" && this.arcadeMagnetTime > 0 && obj.mesh.position.z > -26 && obj.mesh.position.z < 5) {
        obj.mesh.position.x += (this.carX - obj.mesh.position.x) * Math.min(1, dt * 11);
      }

      const dz = Math.abs(obj.mesh.position.z - carZ);
      const dx = Math.abs(obj.mesh.position.x - this.carX);

      let remove = false;
      if (dz < 2.2 && dx < 1.95) {
        if (obj.kind === "coin") {
          remove = true;
          this.triggerBurst(0xfacc15, 12);
          if (this.onArcadeEvent) this.onArcadeEvent({ kind: "coin" });
        } else if (obj.kind === "powerup") {
          remove = true;
          if (obj.powerId === "magnet") this.arcadeMagnetTime = 9;
          if (obj.powerId === "turbo") this.arcadeTurboTime = 6;
          this.triggerBurst(0x0ea5e9, 28);
          if (this.onArcadeEvent) this.onArcadeEvent({ kind: "powerup", powerId: obj.powerId });
        } else if (obj.kind === "barrier") {
          remove = true;
          if (this.arcadeTurboTime > 0) {
            this.triggerBurst(0xf59e0b, 34);
            this.triggerShake(0.28, 0.18);
            if (this.onArcadeEvent) this.onArcadeEvent({ kind: "smash" });
          } else if (this.arcadeInvulnTime <= 0) {
            this.arcadeInvulnTime = 1.5;
            this.triggerBurst(0xef4444, 32);
            this.triggerShake(0.65, 0.35);
            if (this.onArcadeEvent) this.onArcadeEvent({ kind: "hit" });
          }
        }
      }

      if (remove || obj.mesh.position.z > 14) {
        this.scene.remove(obj.mesh);
        this.arcadeObjects.splice(i, 1);
      }
    }

    if (this.onArcadeEvent) {
      this.onArcadeEvent({
        kind: "tick",
        distance: Math.floor(this.arcadeDistance),
        kmh: Math.round(speed * 3.8),
        magnetLeft: this.arcadeMagnetTime,
        turboLeft: this.arcadeTurboTime
      });
    }
  }

  triggerBurst(colorHex = 0x38bdf8, count = 42) {
    const THREE = this.THREE;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const geo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(this.carX, 1.6, 1.8);
      const angle = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 11;
      m.userData = {
        vx: Math.cos(angle) * spd,
        vy: 3.5 + Math.random() * 9,
        vz: (Math.random() - 0.5) * 10 - 2,
        life: 0.9 + Math.random() * 0.4
      };
      this.scene.add(m);
      this.particles.push(m);
    }
  }

  triggerShake(intensity = 0.5, duration = 0.35) {
    this.shakeIntensity = intensity;
    this.shakeTime = duration;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      if (!this.paused) this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(p) {
    this.paused = !!p;
    this.lastTime = performance.now();
  }

  update(dt) {
    this.elapsed += dt;
    const speed = this.getEffectiveSpeed();

    if (this.roadTexture) this.roadTexture.offset.y -= dt * speed * 0.14;
    if (this.kerbTexture) this.kerbTexture.offset.y -= dt * speed * 0.22;
    if (this.grassTexture) this.grassTexture.offset.y -= dt * speed * 0.1;
    if (this.dashTexture) this.dashTexture.offset.y -= dt * speed * 0.22;

    if (this.monorailTrain) {
      this.monorailTrain.position.x += dt * 34;
      if (this.monorailTrain.position.x > 165) this.monorailTrain.position.x = -165;
    }

    for (const c of this.clouds) {
      c.position.x += dt * 1.4;
      if (c.position.x > 175) c.position.x = -175;
    }

    for (const pair of this.sceneryPool) {
      pair.position.z += dt * speed;
      if (pair.position.z > 24) pair.position.z -= 20 * 14;
    }

    for (const arch of this.archPool) {
      arch.position.z += dt * speed;
      if (arch.position.z > 24) arch.position.z -= 5 * 52;
    }

    if (this.emberPoints) {
      const pos = this.emberPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let z = pos.getZ(i) + dt * (speed * 0.5);
        let y = pos.getY(i) + dt * 0.55;
        if (z > 14) z = -170;
        if (y > 32) y = 2;
        pos.setZ(i, z);
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    const centers = LANE_LAYOUTS[this.laneCount] || LANE_LAYOUTS[3];
    const targetX = centers[this.targetLane] ?? 0;
    const dx = targetX - this.carX;
    this.carX += dx * Math.min(1, dt * 12);
    this.carTilt += (-dx * 0.068 - this.carTilt) * Math.min(1, dt * 12);

    if (this.carGroup) {
      this.carGroup.position.x = this.carX;
      this.carGroup.position.y = Math.sin(this.elapsed * 10) * 0.035;
      this.carGroup.rotation.z = this.carTilt;
      this.carGroup.rotation.y = -dx * 0.032;
    }

    if (this.laneHighlightBeam) {
      this.laneHighlightBeam.position.x = this.carX;
      const palette = getGatePalette(this.laneCount);
      const p = palette[this.targetLane] || palette[0];
      this.laneHighlightBeam.material.color.setHex(p.hex);
    }

    for (const w of this.wheels) w.rotation.x -= dt * speed * 0.45;
    const flamePulse = (this.gatePhase === "dash" || this.feverLevel >= 2 ? 1.65 : 1.0) + Math.sin(this.elapsed * 32) * 0.22;
    for (const f of this.exhaustFlames) {
      f.scale.set(1, flamePulse, 1);
      f.material.color.setHex(this.feverLevel >= 2 ? 0xfbbf24 : 0x00f0ff);
    }
    if (this.shieldMesh && this.shieldMesh.visible) this.shieldMesh.rotation.y += dt * 1.5;
    if (this.feverAura && this.feverAura.visible) this.feverAura.rotation.z += dt * 3.2;

    if (this.arcadeActive) this.updateArcade(dt, speed);

    // Quizizz-Style Calm Gate Flow:
    // 1. glide_in: glides smoothly to z = -20.5 right in front of car so answer cards are HUGE and crisp!
    // 2. hold: cruises gently in front of the car while player reads & picks lane calmly!
    // 3. dash: accelerates cleanly through the chosen sculpted portal!
    if (this.activeGateGroup) {
      if (this.gatePhase === "glide_in") {
        this.gateZ += (this.gateHoldZ - this.gateZ) * Math.min(1, dt * 4.5);
        if (Math.abs(this.gateHoldZ - this.gateZ) < 0.35) {
          this.gateZ = this.gateHoldZ;
          this.gatePhase = "hold";
        }
      } else if (this.gatePhase === "hold") {
        // Gentle subtle breathing hover at z = -20.5
        this.gateZ = this.gateHoldZ + Math.sin(this.elapsed * 2.2) * 0.45;
      } else if (this.gatePhase === "dash") {
        this.gateZ += dt * 66;
      }

      this.activeGateGroup.position.z = this.gateZ;

      this.gateEntries.forEach((entry, idx) => {
        const isSelected = idx === this.targetLane;
        if (entry.curtainMat) entry.curtainMat.opacity = isSelected ? 0.44 : 0.14;
        const targetScale = isSelected ? 1.08 : 0.96;
        entry.group.scale.x += (targetScale - entry.group.scale.x) * Math.min(1, dt * 10);
        entry.group.scale.y += (targetScale - entry.group.scale.y) * Math.min(1, dt * 10);
        if (entry.chest) {
          entry.chest.rotation.y += dt * 2.4;
          entry.chest.position.y = 1.85 + Math.sin(this.elapsed * 4 + idx) * 0.22;
        }
      });

      if (!this.gateResolved && this.gateZ >= 1.1) {
        this.gateResolved = true;
        if (typeof this.onGateCross === "function") {
          this.onGateCross(this.targetLane, this.gateType);
        }
      }

      if (this.gateZ > 18) this.clearActiveGate();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.userData.life -= dt;
      if (p.userData.life <= 0) {
        this.scene.remove(p);
        this.particles.splice(i, 1);
      } else {
        p.position.x += p.userData.vx * dt;
        p.position.y += p.userData.vy * dt;
        p.position.z += p.userData.vz * dt;
        p.userData.vy -= 18 * dt;
        p.rotation.x += dt * 7;
        p.rotation.y += dt * 6;
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    }
    const desiredFov = this.gatePhase === "dash" || this.feverLevel >= 2 ? 62 : this.feverLevel === 1 ? 59 : 56;
    if (Math.abs(this.camera.fov - desiredFov) > 0.1) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.x += (this.carX * 0.42 + shakeX - this.camera.position.x) * Math.min(1, dt * 7);
    this.camera.position.y = 6.2 + shakeY;
    this.camera.lookAt(this.carX * 0.25, 2.3, -24);
  }
}
