// Pure Arm-Only Computer Vision Controller v11 (MediaPipe PoseLandmarker Full, 1:1 Pixel-Aligned!)
// - FIXES skeleton offset bug completely: dynamically syncs canvas.width/height to exact video.videoWidth x video.videoHeight!
// - Uses ONLY 1 model (pose_landmarker_full.task) for Full Arm tracking (Left Arm / Both Arms / Right Arm) + optional Lean mode.
// - Spatial nose-side filter guarantees 1 raised arm NEVER falsely triggers Both Arms!

const POSE_UPPER_CONNECTIONS = [
  [11, 12], // shoulders
  [11, 13], [13, 15], [15, 19], // left arm
  [12, 14], [14, 16], [16, 20]  // right arm
];

export class PoseController {
  constructor() {
    this.poseLandmarker = null;
    this.stream = null;
    this.videoEl = null;
    this.devices = [];
    this.deviceIdx = 0;
    this.mirror = true;
    this.swapLR = false;
    this.cameraHidden = false;
    this.controlMode = "arms"; // "arms" | "lean"
    this.sensitivity = 1.0;
    this.leanCenterX = 0.5;

    this.laneMode = 3;
    this.running = false;
    this.rafId = null;

    this.lastInferMs = 0;
    this.lastPoseTs = 0;
    this.cachedPose = null;
    this.cachedPoseAt = 0;

    this.canvasTargets = [];
    this.lastDetected = {
      pose: "neutral",
      lane: null,
      label: "Sẵn sàng",
      leanX: 0.5,
      leftActive: false,
      rightActive: false,
      triggerLineY: 0.72
    };
    this.stablePose = "neutral";
    this.candidateKey = "neutral:null";
    this.candidateFrames = 0;
    this.holdStartMs = 0;

    this.onStatus = null;
    this.onPoseChange = null;
  }

  async initModel() {
    if (this.poseLandmarker) return true;
    this.emitStatus("loading", "Đang nạp AI Cánh Tay (v11)...");

    try {
      let visionModule;
      try {
        visionModule = await import("../vendor/mediapipe/vision_bundle.mjs");
      } catch {
        visionModule = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      }

      const { FilesetResolver, PoseLandmarker } = visionModule;

      let vision;
      try {
        vision = await FilesetResolver.forVisionTasks("./vendor/mediapipe/wasm");
      } catch {
        vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );
      }

      const urls = [
        "./vendor/mediapipe/pose_landmarker_full.task",
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task"
      ];

      for (const u of urls) {
        try {
          this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: u, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.38,
            minPosePresenceConfidence: 0.38,
            minTrackingConfidence: 0.38
          });
          break;
        } catch {
          // try fallback
        }
      }

      if (!this.poseLandmarker) throw new Error("Could not load PoseLandmarker");
      this.emitStatus("ready", "Sẵn sàng (v11) — Đã căn chuẩn khung xương 1:1!");
      return true;
    } catch (err) {
      console.error("[PoseController] Model init error:", err);
      this.emitStatus("error", "Không nạp được AI — dùng phím A/W/D hoặc ← ↑ →");
      return false;
    }
  }

  syncCanvasDimensions() {
    if (!this.videoEl || !this.videoEl.videoWidth || !this.videoEl.videoHeight) return;
    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;

    // Match video element's intrinsic attributes to actual stream dimensions (prevents MediaPipe coordinate offset!)
    if (this.videoEl.width !== vw) this.videoEl.width = vw;
    if (this.videoEl.height !== vh) this.videoEl.height = vh;

    for (const c of this.canvasTargets) {
      if (!c) continue;
      if (c.width !== vw || c.height !== vh) {
        c.width = vw;
        c.height = vh;
      }
    }
  }

  async startCamera(videoEl) {
    this.videoEl = videoEl;
    this.emitStatus("loading", "Đang mở webcam & nạp AI Cánh Tay (v11)...");

    const modelPromise = this.initModel();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Trình duyệt không hỗ trợ webcam");
      }
      await this.stopCameraStream();

      const constraints = {
        video: this.devices[this.deviceIdx]
          ? { deviceId: { exact: this.devices[this.deviceIdx].deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
      this.syncCanvasDimensions();

      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter((d) => d.kind === "videoinput");

      const modelOk = await modelPromise;
      this.cachedPose = null;
      this.startLoop();
      if (modelOk) {
        this.emitStatus("ready", "Sẵn sàng (v11) — Giơ cánh tay Trái / 2 tay / Phải!");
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
    this.syncCanvasDimensions();
  }

  setLaneMode(mode) {
    this.laneMode = mode;
  }

  setControlMode(mode) {
    this.controlMode = mode === "lean" ? "lean" : "arms";
    this.candidateFrames = 0;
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

      this.syncCanvasDimensions();

      // Single Pose Full model at ~16 FPS (every 60ms) -> smooth 60 FPS video + crisp 1:1 skeleton!
      if (now - this.lastInferMs >= 60) {
        this.lastInferMs = now;
        this.runInference(now);
      }

      const activePose = now - this.cachedPoseAt <= 300 ? this.cachedPose : null;
      const detected = this.classify(activePose);
      this.lastDetected = detected;
      this.processStability(detected, now);
      this.drawToCanvases(activePose, detected);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  runInference(now) {
    if (!this.poseLandmarker) return;
    this.lastPoseTs = Math.max(this.lastPoseTs + 1, Math.round(now));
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
    const alpha = 0.55;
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

  vis(pt, min = 0.28) {
    return pt && (pt.visibility === undefined || pt.visibility >= min);
  }

  classify(lm) {
    if (!lm) {
      return { pose: "neutral", lane: null, label: "Đứng/ngồi vào khung hình", leanX: 0.5, leftActive: false, rightActive: false, triggerLineY: 0.72 };
    }

    const nose = lm[0];
    const lEar = lm[7];
    const rEar = lm[8];
    const lSh = lm[11];
    const rSh = lm[12];
    const lEl = lm[13];
    const rEl = lm[14];
    const lWr = lm[15];
    const rWr = lm[16];
    const lPnk = lm[17];
    const rPnk = lm[18];
    const lIdx = lm[19];
    const rIdx = lm[20];

    const hasNose = this.vis(nose, 0.35);
    const hasLSh = this.vis(lSh, 0.35) && lSh.y < 0.94;
    const hasRSh = this.vis(rSh, 0.35) && rSh.y < 0.94;

    if (!hasNose && !hasLSh && !hasRSh) {
      return { pose: "neutral", lane: null, label: "Đưa mặt & cánh tay vào khung hình", leanX: 0.5, leftActive: false, rightActive: false, triggerLineY: 0.72 };
    }

    let centerX = 0.5;
    let refY = 0.8;
    let scale = 0.22;
    let bodyDir = 1;

    if (hasLSh && hasRSh) {
      const rawDx = lSh.x - rSh.x;
      bodyDir = rawDx >= 0 ? 1 : -1;
      const shW = Math.max(0.08, Math.hypot(rawDx, lSh.y - rSh.y));
      centerX = (lSh.x + rSh.x) * 0.5;
      refY = (lSh.y + rSh.y) * 0.5;
      scale = Math.max(0.09, Math.min(shW, 0.28));
    } else if (hasNose) {
      centerX = nose.x;
      const earW = this.vis(lEar, 0.3) && this.vis(rEar, 0.3)
        ? Math.max(0.08, Math.hypot(lEar.x - rEar.x, lEar.y - rEar.y))
        : 0.16;
      refY = Math.min(0.84, nose.y + earW * 0.95);
      scale = Math.max(0.14, earW * 1.4);
      if (this.vis(lEar, 0.3) && this.vis(rEar, 0.3)) {
        bodyDir = lEar.x - rEar.x >= 0 ? 1 : -1;
      }
    }

    const leanX = this.toScreenX(hasNose ? nose.x * 0.65 + centerX * 0.35 : centerX);
    const noseScreenX = this.toScreenX(hasNose ? nose.x : centerX);
    const s = this.sensitivity;
    const triggerLineY = Math.max(0.25, Math.min(0.84, refY - 0.05 * scale * s));

    const collectRaisedPoint = (sh, el, wr, idxPt, pnkPt, outwardSign) => {
      const pts = [wr, idxPt, pnkPt].filter((p) => this.vis(p, 0.28) && p.y > 0.01 && p.y < 0.94);
      if (pts.length === 0) return null;

      let handPt = pts[0];
      for (const p of pts) {
        if (p.y < handPt.y) handPt = p;
      }

      // Reject downward-hanging arms
      if (this.vis(el, 0.45) && el.y < 0.92 && handPt.y > el.y + 0.14 * scale) {
        return null;
      }

      const up = handPt.y < triggerLineY;
      const shX = this.vis(sh, 0.3) ? sh.x : centerX + outwardSign * scale * 0.5;
      const outScore = ((handPt.x - shX) * outwardSign) / scale;
      const out = !up && outScore > 0.48 * s && handPt.y < refY + 0.18 * scale;

      if (!up && !out) return null;
      return { up, out, sx: this.toScreenX(handPt.x) };
    };

    const activePts = [
      collectRaisedPoint(lSh, lEl, lWr, lIdx, lPnk, bodyDir),
      collectRaisedPoint(rSh, rEl, rWr, rIdx, rPnk, -bodyDir)
    ].filter(Boolean);

    // Spatial nose-side filter: 1 raised arm on LEFT can NEVER falsely trigger BOTH ARMS!
    const leftSidePts = activePts.filter((p) => p.sx < noseScreenX - 0.05);
    const rightSidePts = activePts.filter((p) => p.sx > noseScreenX + 0.05);

    const leftActive = leftSidePts.length > 0;
    const rightActive = rightSidePts.length > 0;
    const leftUp = leftSidePts.some((p) => p.up);
    const rightUp = rightSidePts.some((p) => p.up);
    const leftOut = leftSidePts.some((p) => p.out);
    const rightOut = rightSidePts.some((p) => p.out);

    let bothUp = false;
    if (leftUp && rightUp) {
      const minLeftX = Math.min(...leftSidePts.map((p) => p.sx));
      const maxRightX = Math.max(...rightSidePts.map((p) => p.sx));
      if (maxRightX - minLeftX >= 0.18) bothUp = true;
    }

    // ---- MODE 2: LEAN ----
    if (this.controlMode === "lean") {
      if (bothUp) return { pose: "both_up", lane: 1, label: "🙌 Hai tay giơ lên!", leanX, leftActive: true, rightActive: true, triggerLineY };
      const dz = 0.08 * s;
      const delta = leanX - this.leanCenterX;

      if (this.laneMode === 2) {
        if (delta < -0.045) return { pose: "left_out", lane: 0, label: "⬅ Nghiêng TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false, triggerLineY };
        if (delta > 0.045) return { pose: "right_out", lane: 1, label: "➡ Nghiêng PHẢI → SAI", leanX, leftActive: false, rightActive: true, triggerLineY };
        return { pose: "neutral", lane: null, label: "Nghiêng trái hoặc phải", leanX, leftActive: false, rightActive: false, triggerLineY };
      }
      if (this.laneMode === 4) {
        if (delta < -dz * 1.35) return { pose: "left_out", lane: 0, label: "⬅ Làn A", leanX, leftActive: true, rightActive: false, triggerLineY };
        if (delta < 0) return { pose: "left_up", lane: 1, label: "↖ Làn B", leanX, leftActive: true, rightActive: false, triggerLineY };
        if (delta < dz * 1.35) return { pose: "right_up", lane: 2, label: "↗ Làn C", leanX, leftActive: false, rightActive: true, triggerLineY };
        return { pose: "right_out", lane: 3, label: "➡ Làn D", leanX, leftActive: false, rightActive: true, triggerLineY };
      }
      if (delta < -dz) return { pose: "left_out", lane: 0, label: "⬅ Nghiêng TRÁI", leanX, leftActive: true, rightActive: false, triggerLineY };
      if (delta > dz) return { pose: "right_out", lane: 2, label: "➡ Nghiêng PHẢI", leanX, leftActive: false, rightActive: true, triggerLineY };
      return { pose: "neutral", lane: 1, label: "▲ Làn GIỮA", leanX, leftActive: false, rightActive: false, triggerLineY };
    }

    // ---- MODE 1: PURE ARM GESTURES ----
    if (bothUp) {
      return { pose: "both_up", lane: this.laneMode === 3 ? 1 : null, label: "🙌 Hai tay giơ lên → Làn B", leanX, leftActive: true, rightActive: true, triggerLineY };
    }
    if (this.laneMode === 2) {
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Cánh tay TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false, triggerLineY };
      if (rightActive) return { pose: "right_out", lane: 1, label: "➡ Cánh tay PHẢI → SAI", leanX, leftActive: false, rightActive: true, triggerLineY };
    } else if (this.laneMode === 4) {
      if (leftOut && !rightActive) return { pose: "left_out", lane: 0, label: "⬅ Tay trái ngang → A", leanX, leftActive: true, rightActive: false, triggerLineY };
      if (leftUp && !rightActive) return { pose: "left_up", lane: 1, label: "☝ Tay trái giơ lên → B", leanX, leftActive: true, rightActive: false, triggerLineY };
      if (rightUp && !leftActive) return { pose: "right_up", lane: 2, label: "☝ Tay phải giơ lên → C", leanX, leftActive: false, rightActive: true, triggerLineY };
      if (rightOut && !leftActive) return { pose: "right_out", lane: 3, label: "➡ Tay phải ngang → D", leanX, leftActive: false, rightActive: true, triggerLineY };
    } else {
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Cánh tay TRÁI → Làn A", leanX, leftActive: true, rightActive: false, triggerLineY };
      if (rightActive) return { pose: "right_out", lane: 2, label: "➡ Cánh tay PHẢI → Làn C", leanX, leftActive: false, rightActive: true, triggerLineY };
    }

    return { pose: "neutral", lane: null, label: "Sẵn sàng", leanX, leftActive: false, rightActive: false, triggerLineY };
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

  drawToCanvases(poseLm, detected) {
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
        ctx.font = "700 18px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Camera đang ẩn (AI vẫn hoạt động)", w / 2, h / 2);
        ctx.restore();
        continue;
      }

      // 1:1 exact video + skeleton inside mirrored transform
      ctx.save();
      if (this.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(this.videoEl, 0, 0, w, h);

      if (poseLm) {
        ctx.lineCap = "round";
        for (const [a, b] of POSE_UPPER_CONNECTIONS) {
          const p1 = poseLm[a];
          const p2 = poseLm[b];
          if (!this.vis(p1, 0.25) || !this.vis(p2, 0.25)) continue;
          const isLeft = a === 11 || a === 13 || a === 15;
          const isRight = a === 12 || a === 14 || a === 16;
          const active = (isLeft && detected.leftActive) || (isRight && detected.rightActive);

          ctx.strokeStyle = active ? "#22ff88" : isLeft ? "#00f0ff" : isRight ? "#c084fc" : "rgba(186, 230, 253, 0.55)";
          ctx.lineWidth = active ? 7 : 5;
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }

        [11, 12, 13, 14, 15, 16, 19, 20].forEach((idx) => {
          const p = poseLm[idx];
          if (!this.vis(p, 0.26)) return;
          const isHand = idx === 15 || idx === 16 || idx === 19 || idx === 20;
          ctx.fillStyle = isHand ? "#fbbf24" : "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, isHand ? 7 : 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = idx % 2 === 1 ? "#00f0ff" : "#c084fc";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        });
      }
      ctx.restore();

      if (this.controlMode === "arms" && detected && typeof detected.triggerLineY === "number") {
        const ly = detected.triggerLineY * h;
        ctx.strokeStyle = "rgba(34, 255, 136, 0.55)";
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(w, ly);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (this.controlMode === "lean") {
        const dz = 0.08 * this.sensitivity;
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
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(leftLine, 0);
        ctx.lineTo(leftLine, h);
        ctx.moveTo(rightLine, 0);
        ctx.lineTo(rightLine, h);
        ctx.stroke();
        ctx.setLineDash([]);

        const px = Math.max(14, Math.min(w - 14, (detected.leanX ?? 0.5) * w));
        ctx.fillStyle = "#22ff88";
        ctx.beginPath();
        ctx.arc(px, 28, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      if (detected && detected.pose !== "neutral") {
        const padX = Math.round(w * 0.02);
        const boxH = Math.max(30, Math.round(h * 0.085));
        ctx.fillStyle = "rgba(4, 24, 42, 0.9)";
        ctx.fillRect(padX, padX, Math.min(w - padX * 2, Math.round(w * 0.72)), boxH);
        ctx.strokeStyle = "#22ff88";
        ctx.lineWidth = 2;
        ctx.strokeRect(padX, padX, Math.min(w - padX * 2, Math.round(w * 0.72)), boxH);
        ctx.fillStyle = "#22ff88";
        ctx.font = `800 ${Math.max(14, Math.round(h * 0.044))}px sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(detected.label, padX + 10, padX + boxH / 2);
      }

      ctx.restore();
    }
  }
}
