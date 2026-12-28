// Clean Single-Model-At-A-Time Computer Vision Controller v10
// Solves close-up laptop vs far-range TV cleanly by running ONLY 1 dedicated model per mode:
//   1. "hands" (Default — Ngồi gần PC / Laptop): ONLY MediaPipe HandLandmarker (21-pt hand skeleton!)
//      -> 0 hands = 100% neutral; 1 hand left = A; 2 hands = B; 1 hand right = C! ZERO phantom wrists!
//   2. "arms"  (Đứng xa TV / Gian hàng): ONLY MediaPipe PoseLandmarker Full (full-body arm stretch!)
//   3. "lean"  (Nghiêng đầu / vai): ONLY MediaPipe PoseLandmarker Full (horizontal head/shoulder tilt!)

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

const POSE_UPPER_CONNECTIONS = [
  [11, 12],
  [11, 13], [13, 15], [15, 19],
  [12, 14], [14, 16], [16, 20]
];

export class PoseController {
  constructor() {
    this.vision = null;
    this.visionModule = null;
    this.handLandmarker = null;
    this.poseLandmarker = null;

    this.stream = null;
    this.videoEl = null;
    this.devices = [];
    this.deviceIdx = 0;
    this.mirror = true;
    this.swapLR = false;
    this.cameraHidden = false;
    this.controlMode = "hands"; // "hands" | "arms" | "lean"
    this.sensitivity = 1.0;
    this.leanCenterX = 0.5;

    this.laneMode = 3;
    this.running = false;
    this.rafId = null;

    this.lastInferMs = 0;
    this.lastHandTs = 0;
    this.lastPoseTs = 0;
    this.cachedHands = [];
    this.cachedHandsAt = 0;
    this.cachedPose = null;
    this.cachedPoseAt = 0;

    this.canvasTargets = [];
    this.lastDetected = { pose: "neutral", lane: null, label: "Sẵn sàng", leanX: 0.5, leftActive: false, rightActive: false };
    this.stablePose = "neutral";
    this.candidateKey = "neutral:null";
    this.candidateFrames = 0;
    this.holdStartMs = 0;

    this.onStatus = null;
    this.onPoseChange = null;
  }

  async ensureVisionRuntime() {
    if (this.vision && this.visionModule) return true;
    try {
      try {
        this.visionModule = await import("../vendor/mediapipe/vision_bundle.mjs");
      } catch {
        this.visionModule = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      }
      const { FilesetResolver } = this.visionModule;
      try {
        this.vision = await FilesetResolver.forVisionTasks("./vendor/mediapipe/wasm");
      } catch {
        this.vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );
      }
      return true;
    } catch (err) {
      console.error("[CV] Failed to load WASM runtime:", err);
      this.emitStatus("error", "Không nạp được thư viện AI — dùng phím A/W/D");
      return false;
    }
  }

  // Lazy-load ONLY the single model needed for the active mode (lightweight & fast!)
  async ensureActiveModel() {
    const ok = await this.ensureVisionRuntime();
    if (!ok) return false;

    if (this.controlMode === "hands") {
      if (this.handLandmarker) return true;
      this.emitStatus("loading", "Đang nạp AI Bàn Tay (chuẩn cho PC/Laptop)...");
      const { HandLandmarker } = this.visionModule;
      const urls = [
        "./vendor/mediapipe/hand_landmarker.task",
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
      ];
      for (const url of urls) {
        try {
          this.handLandmarker = await HandLandmarker.createFromOptions(this.vision, {
            baseOptions: { modelAssetPath: url, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4
          });
          this.emitStatus("ready", "Sẵn sàng (v10) — Giơ 1 tay Trái / 2 tay Giữa / 1 tay Phải!");
          return true;
        } catch {
          // try fallback
        }
      }
      this.emitStatus("error", "Không tải được model Bàn Tay — thử chuyển sang Cánh Tay hoặc Phím");
      return false;
    }

    // "arms" or "lean" -> load ONLY PoseLandmarker Full
    if (this.poseLandmarker) return true;
    this.emitStatus("loading", "Đang nạp AI Cánh Tay / Tư Thế (Pose Full)...");
    const { PoseLandmarker } = this.visionModule;
    const urls = [
      "./vendor/mediapipe/pose_landmarker_full.task",
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task"
    ];
    for (const url of urls) {
      try {
        this.poseLandmarker = await PoseLandmarker.createFromOptions(this.vision, {
          baseOptions: { modelAssetPath: url, delegate: "CPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.4,
          minPosePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4
        });
        this.emitStatus("ready", "Sẵn sàng (v10) — Giang cánh tay hoặc nghiêng người!");
        return true;
      } catch {
        // try fallback
      }
    }
    this.emitStatus("error", "Không tải được model Tư Thế — dùng phím A/W/D");
    return false;
  }

  async startCamera(videoEl) {
    this.videoEl = videoEl;
    this.emitStatus("loading", "Đang mở webcam & nạp AI (v10)...");

    const modelPromise = this.ensureActiveModel();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Trình duyệt không hỗ trợ webcam");
      }
      await this.stopCameraStream();

      const constraints = {
        video: this.devices[this.deviceIdx]
          ? { deviceId: { exact: this.devices[this.deviceIdx].deviceId }, width: 480, height: 360 }
          : { facingMode: "user", width: { ideal: 480 }, height: { ideal: 360 } },
        audio: false
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter((d) => d.kind === "videoinput");

      const modelOk = await modelPromise;
      this.cachedHands = [];
      this.cachedPose = null;
      this.startLoop();
      if (modelOk) {
        const msg =
          this.controlMode === "hands"
            ? "Sẵn sàng (v10) — Giơ 1 tay Trái / 2 tay Giữa / 1 tay Phải!"
            : this.controlMode === "lean"
            ? "Sẵn sàng (v10) — Nghiêng đầu/vai Trái • Giữa • Phải!"
            : "Sẵn sàng (v10) — Đứng thấy rõ 2 vai, giang cánh tay Trái / 2 tay / Phải!";
        this.emitStatus("ready", msg);
      }
      return true;
    } catch (err) {
      await modelPromise;
      console.warn("[PoseController] Camera error:", err);
      this.emitStatus("error", "Không mở được webcam — dùng phím A/W/D hoặc ← ↑ →");
      return false;
    }
  }

  async switchCamera() {
    if (this.devices.length <= 1) return false;
    this.deviceIdx = (this.deviceIdx + 1) % this.devices.length;
    if (this.videoEl) return this.startCamera(this.videoEl);
    return false;
  }

  async stopCameraStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopCameraStream();
  }

  setTargets(canvases) {
    this.canvasTargets = canvases.filter(Boolean);
  }

  setLaneMode(mode) {
    this.laneMode = mode;
  }

  async setControlMode(mode) {
    this.controlMode = ["hands", "arms", "lean"].includes(mode) ? mode : "hands";
    this.candidateFrames = 0;
    this.cachedHands = [];
    this.cachedPose = null;
    if (this.running) {
      await this.ensureActiveModel();
    }
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.7, Math.min(1.3, Number(val) || 1.0));
  }

  recenterLean() {
    if (this.lastDetected && typeof this.lastDetected.leanX === "number") {
      this.leanCenterX = this.lastDetected.leanX;
      return true;
    }
    this.leanCenterX = 0.5;
    return false;
  }

  toggleSwapLR() {
    this.swapLR = !this.swapLR;
    return this.swapLR;
  }

  toggleHideCamera() {
    this.cameraHidden = !this.cameraHidden;
    return this.cameraHidden;
  }

  emitStatus(state, text) {
    if (typeof this.onStatus === "function") this.onStatus(state, text);
  }

  startLoop() {
    if (this.running) return;
    this.running = true;

    const tick = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      if (!this.videoEl || this.videoEl.readyState < 2 || this.videoEl.videoWidth === 0) return;

      // Run ONLY 1 active model at ~18 FPS (every 55ms) -> super light CPU, 60 FPS smooth video!
      if (now - this.lastInferMs >= 55) {
        this.lastInferMs = now;
        this.runSingleModelInference(now);
      }

      const activeHands = this.controlMode === "hands" && now - this.cachedHandsAt <= 240 ? this.cachedHands : [];
      const activePose = this.controlMode !== "hands" && now - this.cachedPoseAt <= 260 ? this.cachedPose : null;

      const detected =
        this.controlMode === "hands"
          ? this.classifyHands(activeHands)
          : this.classifyPose(activePose);

      this.lastDetected = detected;
      this.processStability(detected, now);
      this.drawToCanvases(activeHands, activePose, detected);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  runSingleModelInference(now) {
    const ts = Math.round(now);

    if (this.controlMode === "hands") {
      if (!this.handLandmarker) return;
      this.lastHandTs = Math.max(this.lastHandTs + 1, ts);
      try {
        const res = this.handLandmarker.detectForVideo(this.videoEl, this.lastHandTs);
        if (res && res.landmarks && res.landmarks.length > 0) {
          this.cachedHands = res.landmarks;
          this.cachedHandsAt = now;
        }
      } catch {
        // ignore transient error
      }
      return;
    }

    if (!this.poseLandmarker) return;
    this.lastPoseTs = Math.max(this.lastPoseTs + 1, ts);
    try {
      const res = this.poseLandmarker.detectForVideo(this.videoEl, this.lastPoseTs);
      if (res && res.landmarks && res.landmarks.length > 0) {
        this.cachedPose = this.smoothPose(res.landmarks[0]);
        this.cachedPoseAt = now;
      }
    } catch {
      // ignore transient error
    }
  }

  smoothPose(raw) {
    if (!this.cachedPose || this.cachedPose.length !== raw.length) {
      return raw.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 1 }));
    }
    const alpha = 0.52;
    for (let i = 0; i < raw.length; i++) {
      this.cachedPose[i].x += (raw[i].x - this.cachedPose[i].x) * alpha;
      this.cachedPose[i].y += (raw[i].y - this.cachedPose[i].y) * alpha;
      this.cachedPose[i].visibility = raw[i].visibility ?? 1;
    }
    return this.cachedPose;
  }

  toScreenX(rawX) {
    let sx = this.mirror ? 1 - rawX : rawX;
    if (this.swapLR) sx = 1 - sx;
    return sx;
  }

  vis(pt, min = 0.35) {
    return pt && (pt.visibility === undefined || pt.visibility >= min);
  }

  // ==================== MODE 1: HANDS (100% ACCURATE CLOSE-UP PC/LAPTOP!) ====================
  classifyHands(hands) {
    if (!hands || hands.length === 0) {
      return { pose: "neutral", lane: null, label: "Sẵn sàng (giơ tay lên để chọn)", leanX: 0.5, leftActive: false, rightActive: false };
    }

    // Extract palm centers in mirrored screen coordinates (0 = left edge, 1 = right edge)
    const centers = hands.map((h) => ({
      sx: this.toScreenX((h[0].x + h[9].x) * 0.5),
      y: (h[0].y + h[9].y) * 0.5
    }));

    // 2 hands clearly visible in frame -> BOTH HANDS UP (Center Lane B + Auto-Start!)
    if (centers.length >= 2) {
      const dist = Math.abs(centers[0].sx - centers[1].sx);
      if (dist >= 0.14) {
        return {
          pose: "both_up",
          lane: this.laneMode === 3 ? 1 : null,
          label: "🙌 Hai tay → Làn GIỮA (B)",
          leanX: 0.5,
          leftActive: true,
          rightActive: true
        };
      }
    }

    // 1 hand visible -> clean screen-zone mapping!
    const sx = centers[0].sx;

    if (this.laneMode === 2) {
      return sx < 0.5
        ? { pose: "left_out", lane: 0, label: "✋ Tay TRÁI → ĐÚNG", leanX: sx, leftActive: true, rightActive: false }
        : { pose: "right_out", lane: 1, label: "🤚 Tay PHẢI → SAI", leanX: sx, leftActive: false, rightActive: true };
    }

    if (this.laneMode === 4) {
      if (sx < 0.27) return { pose: "left_out", lane: 0, label: "✋ Vùng A (Ngoài trái)", leanX: sx, leftActive: true, rightActive: false };
      if (sx < 0.50) return { pose: "left_up", lane: 1, label: "✋ Vùng B (Trong trái)", leanX: sx, leftActive: true, rightActive: false };
      if (sx < 0.73) return { pose: "right_up", lane: 2, label: "🤚 Vùng C (Trong phải)", leanX: sx, leftActive: false, rightActive: true };
      return { pose: "right_out", lane: 3, label: "🤚 Vùng D (Ngoài phải)", leanX: sx, leftActive: false, rightActive: true };
    }

    // 3-lane classic (A / B / C): Left half = A, narrow center = B (or raise 2 hands = B!), Right half = C
    if (sx < 0.44) {
      return { pose: "left_out", lane: 0, label: "⬅ Tay TRÁI → Làn A", leanX: sx, leftActive: true, rightActive: false };
    }
    if (sx > 0.56) {
      return { pose: "right_out", lane: 2, label: "➡ Tay PHẢI → Làn C", leanX: sx, leftActive: false, rightActive: true };
    }
    return { pose: "both_up", lane: 1, label: "✋ Tay GIỮA → Làn B", leanX: sx, leftActive: true, rightActive: true };
  }

  // ==================== MODE 2 & 3: FULL-BODY ARMS (TV) & LEAN ====================
  classifyPose(lm) {
    if (!lm || !this.vis(lm[0], 0.3)) {
      return { pose: "neutral", lane: null, label: "Đứng vào giữa khung hình", leanX: 0.5, leftActive: false, rightActive: false };
    }

    const nose = lm[0];
    const lSh = lm[11];
    const rSh = lm[12];
    const lEl = lm[13];
    const rEl = lm[14];
    const lWr = lm[15];
    const rWr = lm[16];
    const lIdx = lm[19];
    const rIdx = lm[20];

    const hasSh = this.vis(lSh, 0.35) && this.vis(rSh, 0.35);
    const centerX = hasSh ? (lSh.x + rSh.x) * 0.5 : nose.x;
    const leanX = this.toScreenX(nose.x * 0.65 + centerX * 0.35);
    const noseScreenX = this.toScreenX(nose.x);
    const s = this.sensitivity;

    const shW = hasSh ? Math.max(0.08, Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y)) : 0.22;
    const scale = Math.max(0.09, Math.min(shW, 0.28));
    const refY = hasSh && lSh.y < 0.92 && rSh.y < 0.92 ? (lSh.y + rSh.y) * 0.5 : Math.min(0.84, nose.y + 0.16);
    const bodyDir = hasSh && lSh.x - rSh.x < 0 ? -1 : 1;

    const getArmPoint = (sh, el, wr, idxPt, outwardSign) => {
      const pts = [wr, idxPt].filter((p) => this.vis(p, 0.35) && p.y > 0.01 && p.y < 0.94);
      if (pts.length === 0) return null;
      const pt = pts.length === 2 && pts[1].y < pts[0].y ? pts[1] : pts[0];
      if (this.vis(el, 0.45) && el.y < 0.92 && pt.y > el.y + 0.14 * scale) return null;

      const up = pt.y < refY - 0.15 * scale * s;
      const shX = this.vis(sh, 0.35) ? sh.x : centerX + outwardSign * scale * 0.5;
      const outScore = ((pt.x - shX) * outwardSign) / scale;
      const out = !up && outScore > 0.52 * s && pt.y < refY + 0.22 * scale;
      if (!up && !out) return null;
      return { up, out, sx: this.toScreenX(pt.x) };
    };

    const activePts = [
      getArmPoint(lSh, lEl, lWr, lIdx, bodyDir),
      getArmPoint(rSh, rEl, rWr, rIdx, -bodyDir)
    ].filter(Boolean);

    const leftPts = activePts.filter((p) => p.sx < noseScreenX - 0.06);
    const rightPts = activePts.filter((p) => p.sx > noseScreenX + 0.06);

    const leftActive = leftPts.length > 0;
    const rightActive = rightPts.length > 0;
    const leftUp = leftPts.some((p) => p.up);
    const rightUp = rightPts.some((p) => p.up);
    const leftOut = leftPts.some((p) => p.out);
    const rightOut = rightPts.some((p) => p.out);
    const bothUp = leftUp && rightUp;

    // LEAN MODE
    if (this.controlMode === "lean") {
      if (bothUp) return { pose: "both_up", lane: 1, label: "🙌 Giơ 2 tay cao!", leanX, leftActive: true, rightActive: true };
      const dz = 0.075 * s;
      const delta = leanX - this.leanCenterX;

      if (this.laneMode === 2) {
        if (delta < -0.04) return { pose: "left_out", lane: 0, label: "⬅ Nghiêng TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false };
        if (delta > 0.04) return { pose: "right_out", lane: 1, label: "➡ Nghiêng PHẢI → SAI", leanX, leftActive: false, rightActive: true };
        return { pose: "neutral", lane: null, label: "Nghiêng trái hoặc phải", leanX, leftActive: false, rightActive: false };
      }
      if (this.laneMode === 4) {
        if (delta < -dz * 1.35) return { pose: "left_out", lane: 0, label: "⬅ Làn A", leanX, leftActive: true, rightActive: false };
        if (delta < 0) return { pose: "left_up", lane: 1, label: "↖ Làn B", leanX, leftActive: true, rightActive: false };
        if (delta < dz * 1.35) return { pose: "right_up", lane: 2, label: "↗ Làn C", leanX, leftActive: false, rightActive: true };
        return { pose: "right_out", lane: 3, label: "➡ Làn D", leanX, leftActive: false, rightActive: true };
      }
      if (delta < -dz) return { pose: "left_out", lane: 0, label: "⬅ Nghiêng TRÁI", leanX, leftActive: true, rightActive: false };
      if (delta > dz) return { pose: "right_out", lane: 2, label: "➡ Nghiêng PHẢI", leanX, leftActive: false, rightActive: true };
      return { pose: "neutral", lane: 1, label: "▲ Làn GIỮA", leanX, leftActive: false, rightActive: false };
    }

    // FAR-RANGE FULL-ARM MODE
    if (bothUp) {
      return { pose: "both_up", lane: this.laneMode === 3 ? 1 : null, label: "🙌 Hai tay giơ cao → Làn B", leanX, leftActive: true, rightActive: true };
    }
    if (this.laneMode === 2) {
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Cánh tay TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false };
      if (rightActive) return { pose: "right_out", lane: 1, label: "➡ Cánh tay PHẢI → SAI", leanX, leftActive: false, rightActive: true };
    } else if (this.laneMode === 4) {
      if (leftOut && !rightActive) return { pose: "left_out", lane: 0, label: "⬅ Tay trái ngang → A", leanX, leftActive: true, rightActive: false };
      if (leftUp && !rightActive) return { pose: "left_up", lane: 1, label: "☝ Tay trái cao → B", leanX, leftActive: true, rightActive: false };
      if (rightUp && !leftActive) return { pose: "right_up", lane: 2, label: "☝ Tay phải cao → C", leanX, leftActive: false, rightActive: true };
      if (rightOut && !leftActive) return { pose: "right_out", lane: 3, label: "➡ Tay phải ngang → D", leanX, leftActive: false, rightActive: true };
    } else {
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Cánh tay TRÁI → Làn A", leanX, leftActive: true, rightActive: false };
      if (rightActive) return { pose: "right_out", lane: 2, label: "➡ Cánh tay PHẢI → Làn C", leanX, leftActive: false, rightActive: true };
    }

    return { pose: "neutral", lane: null, label: "Sẵn sàng", leanX, leftActive: false, rightActive: false };
  }

  processStability(detected, now) {
    const key = `${detected.pose}:${detected.lane}`;
    if (key === this.candidateKey) {
      this.candidateFrames++;
    } else {
      this.candidateKey = key;
      this.candidateFrames = 1;
    }

    const confirmed = this.candidateFrames >= 2;
    if (confirmed) this.stablePose = detected.pose;

    let holdProgress = 0;
    if (this.stablePose === "both_up") {
      if (!this.holdStartMs) this.holdStartMs = now;
      holdProgress = Math.min(1, (now - this.holdStartMs) / 2500);
    } else {
      this.holdStartMs = 0;
    }

    if (typeof this.onPoseChange === "function") {
      this.onPoseChange({
        pose: this.stablePose,
        lane: confirmed ? detected.lane : null,
        label: detected.label,
        holdProgress
      });
    }
  }

  drawToCanvases(hands, poseLm, detected) {
    if (!this.videoEl) return;

    for (const canvas of this.canvasTargets) {
      if (!canvas || canvas.offsetParent === null) continue;
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);

      if (this.cameraHidden) {
        ctx.fillStyle = "#061224";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#38bdf8";
        ctx.font = "700 15px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Camera đang ẩn (AI vẫn hoạt động)", w / 2, h / 2);
        ctx.restore();
        continue;
      }

      ctx.save();
      if (this.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(this.videoEl, 0, 0, w, h);

      // Draw crisp 21-point Hand Skeletons in "hands" mode!
      if (this.controlMode === "hands" && hands.length > 0) {
        for (const hand of hands) {
          ctx.strokeStyle = "#22ff88";
          ctx.lineWidth = 3.5;
          ctx.lineCap = "round";
          for (const [a, b] of HAND_CONNECTIONS) {
            ctx.beginPath();
            ctx.moveTo(hand[a].x * w, hand[a].y * h);
            ctx.lineTo(hand[b].x * w, hand[b].y * h);
            ctx.stroke();
          }
          for (let i = 0; i < hand.length; i++) {
            ctx.fillStyle = i === 9 ? "#fbbf24" : "#ffffff";
            ctx.beginPath();
            ctx.arc(hand[i].x * w, hand[i].y * h, i === 9 ? 6 : 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw Arm Skeleton in "arms" / "lean" mode
      if (this.controlMode !== "hands" && poseLm) {
        ctx.lineCap = "round";
        for (const [a, b] of POSE_UPPER_CONNECTIONS) {
          const p1 = poseLm[a];
          const p2 = poseLm[b];
          if (!this.vis(p1, 0.35) || !this.vis(p2, 0.35)) continue;
          const isLeft = a === 11 || a === 13 || a === 15;
          const isRight = a === 12 || a === 14 || a === 16;
          const active = (isLeft && detected.leftActive) || (isRight && detected.rightActive);
          ctx.strokeStyle = active ? "#22ff88" : isLeft ? "#00f0ff" : isRight ? "#c084fc" : "rgba(186, 230, 253, 0.5)";
          ctx.lineWidth = active ? 6.5 : 4.5;
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Zone guides
      if (this.controlMode === "hands") {
        const divs = this.laneMode === 4 ? [0.27, 0.5, 0.73] : this.laneMode === 2 ? [0.5] : [0.44, 0.56];
        ctx.strokeStyle = "rgba(0, 240, 255, 0.38)";
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.8;
        divs.forEach((f) => {
          ctx.beginPath();
          ctx.moveTo(f * w, 0);
          ctx.lineTo(f * w, h);
          ctx.stroke();
        });
        ctx.setLineDash([]);
      } else if (this.controlMode === "lean") {
        const dz = 0.075 * this.sensitivity;
        const leftLine = Math.max(0.12, this.leanCenterX - dz) * w;
        const rightLine = Math.min(0.88, this.leanCenterX + dz) * w;

        if (detected.lane === 0) {
          ctx.fillStyle = "rgba(0, 240, 255, 0.2)";
          ctx.fillRect(0, 0, leftLine, h);
        } else if (detected.lane === 2) {
          ctx.fillStyle = "rgba(168, 85, 247, 0.2)";
          ctx.fillRect(rightLine, 0, w - rightLine, h);
        } else {
          ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
          ctx.fillRect(leftLine, 0, rightLine - leftLine, h);
        }

        ctx.strokeStyle = "rgba(0, 240, 255, 0.72)";
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(leftLine, 0);
        ctx.lineTo(leftLine, h);
        ctx.moveTo(rightLine, 0);
        ctx.lineTo(rightLine, h);
        ctx.stroke();
        ctx.setLineDash([]);

        const px = Math.max(12, Math.min(w - 12, (detected.leanX ?? 0.5) * w));
        ctx.fillStyle = "#22ff88";
        ctx.beginPath();
        ctx.arc(px, 24, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      if (detected && detected.pose !== "neutral") {
        ctx.fillStyle = "rgba(4, 24, 42, 0.9)";
        ctx.fillRect(8, 8, Math.min(w - 16, 260), 28);
        ctx.strokeStyle = "#22ff88";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(8, 8, Math.min(w - 16, 260), 28);
        ctx.fillStyle = "#22ff88";
        ctx.font = "800 13.5px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(detected.label, 15, 27);
      }

      ctx.restore();
    }
  }
}
