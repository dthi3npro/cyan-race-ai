// Accurate Single-Model Arm CV Controller v7 (MediaPipe PoseLandmarker FULL on WASM CPU)
// - Uses ONLY 1 accurate model (pose_landmarker_full.task) at ~16 FPS -> light CPU, ZERO flicker, finds wrists even in baggy hoodies!
// - Strictly rejects downward-hanging arms/elbows (fixes false triggers completely!).
// - Cleanly detects: Left Arm (up or out) = A, Both Arms Up (shoulder/head level) = B, Right Arm (up or out) = C.

const POSE_UPPER_CONNECTIONS = [
  [11, 12], // shoulders
  [11, 13], [13, 15], [15, 19], // left arm + hand
  [12, 14], [14, 16], [16, 20]  // right arm + hand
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
    this.sensitivity = 1.0; // 0.7 (easier) .. 1.3 (stricter)
    this.leanCenterX = 0.5;

    this.laneMode = 3; // 2, 3, or 4
    this.running = false;
    this.rafId = null;

    this.lastInferMs = 0;
    this.lastPoseTs = 0;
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

  async initModels() {
    if (this.poseLandmarker) return true;
    this.emitStatus("loading", "Đang nạp AI nhận diện Cánh Tay (Pose Full chính xác cao)...");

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

      const opts = (url) => ({
        baseOptions: { modelAssetPath: url, delegate: "CPU" },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.4,
        minPosePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4
      });

      const urls = [
        "./vendor/mediapipe/pose_landmarker_full.task",
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
        "./vendor/mediapipe/pose_landmarker_lite.task"
      ];

      for (const u of urls) {
        try {
          this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, opts(u));
          break;
        } catch {
          // try fallback
        }
      }

      if (!this.poseLandmarker) throw new Error("Could not load PoseLandmarker");

      this.emitStatus("ready", "AI Pose Full sẵn sàng — Nhận diện cánh tay siêu chuẩn!");
      return true;
    } catch (err) {
      console.error("[PoseController] Model init error:", err);
      this.emitStatus("error", "Không nạp được model AI — dùng phím A/W/D hoặc ← ↑ →");
      return false;
    }
  }

  async startCamera(videoEl) {
    this.videoEl = videoEl;
    this.emitStatus("loading", "Đang mở webcam & nạp AI Pose Full...");

    const modelPromise = this.initModels();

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
      this.cachedPose = null;
      this.startLoop();
      if (modelOk) {
        this.emitStatus("ready", "Sẵn sàng — Giơ tay trái / Giơ 2 tay / Giơ tay phải!");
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

      // 16 FPS Pose Full inference (every 60ms) -> super light CPU + crisp accuracy!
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

  vis(pt, min = 0.38) {
    return pt && (pt.visibility === undefined || pt.visibility >= min);
  }

  classify(lm) {
    if (!lm || !this.vis(lm[11], 0.35) || !this.vis(lm[12], 0.35)) {
      return { pose: "neutral", lane: null, label: "Lùi nhẹ để thấy rõ 2 vai", leanX: 0.5, leftActive: false, rightActive: false };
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

    const rawDx = lSh.x - rSh.x;
    const bodyDir = rawDx >= 0 ? 1 : -1;
    const shW = Math.max(0.08, Math.hypot(rawDx, lSh.y - rSh.y));
    const scale = Math.max(0.09, Math.min(shW, 0.30));
    const s = this.sensitivity;

    const rawCenter = nose && this.vis(nose, 0.4)
      ? nose.x * 0.55 + ((lSh.x + rSh.x) / 2) * 0.45
      : (lSh.x + rSh.x) / 2;
    const leanX = this.toScreenX(rawCenter);

    // STRICT WRIST/HAND-BASED ARM EVALUATOR:
    // - NEVER triggers on drooping/downward-pointing elbows!
    // - Uses wrist (15/16) & index finger (19/20) from Pose Full.
    const evalArm = (sh, el, wr, idxPt, outwardSign) => {
      const wrOk = this.vis(wr, 0.4) && wr.y < 0.97;
      const idxOk = this.vis(idxPt, 0.4) && idxPt.y < 0.97;
      if (!wrOk && !idxOk) {
        return { up: false, out: false, active: false, upScore: -1, outScore: 0 };
      }

      // Take the higher (smaller y) of wrist or index finger — catches hands raised next to face reliably!
      const handPt = wrOk && idxOk ? (idxPt.y < wr.y ? idxPt : wr) : wrOk ? wr : idxPt;
      const elOk = this.vis(el, 0.4);

      // Guard: if hand is clearly BELOW elbow (arm hanging down), it is NEVER raised or stretched!
      if (elOk && handPt.y > el.y + 0.12 * scale) {
        return { up: false, out: false, active: false, upScore: -1, outScore: 0 };
      }

      const upScore = (sh.y - handPt.y) / scale; // > 0 means ABOVE shoulder!
      const outScore = ((handPt.x - sh.x) * outwardSign) / scale; // > 0 means OUTWARD!

      // Raised UP: hand clearly above shoulder line (e.g., at neck/chin/face/head level!)
      const up = upScore > 0.18 * s;

      // Stretched OUT sideways: hand extended well past shoulder at roughly shoulder height
      const out = !up && outScore > 0.55 * s && upScore > -0.22 && upScore <= 0.25;

      return { up, out, active: up || out, upScore, outScore };
    };

    const anatL = evalArm(lSh, lEl, lWr, lIdx, bodyDir);
    const anatR = evalArm(rSh, rEl, rWr, rIdx, -bodyDir);

    const L = this.swapLR ? anatR : anatL;
    const R = this.swapLR ? anatL : anatR;
    const bothUp = L.up && R.up;

    // ---- MODE 2: LEAN ----
    if (this.controlMode === "lean") {
      if (bothUp) {
        return { pose: "both_up", lane: 1, label: "🙌 Hai tay giơ lên!", leanX, leftActive: true, rightActive: true };
      }
      const dz = 0.08 * s;
      const delta = leanX - this.leanCenterX;

      if (this.laneMode === 2) {
        if (delta < -0.045) return { pose: "left_out", lane: 0, label: "⬅ Nghiêng TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false };
        if (delta > 0.045) return { pose: "right_out", lane: 1, label: "➡ Nghiêng PHẢI → SAI", leanX, leftActive: false, rightActive: true };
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

    // ---- MODE 1: FULL ARM GESTURES ----
    if (bothUp) {
      return {
        pose: "both_up",
        lane: this.laneMode === 3 ? 1 : null,
        label: "🙌 Hai tay giơ lên → Làn B",
        leanX,
        leftActive: true,
        rightActive: true
      };
    }

    if (this.laneMode === 2) {
      if (L.active && !R.active) return { pose: "left_out", lane: 0, label: "⬅ Tay TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false };
      if (R.active && !L.active) return { pose: "right_out", lane: 1, label: "➡ Tay PHẢI → SAI", leanX, leftActive: false, rightActive: true };
    } else if (this.laneMode === 4) {
      if (L.out && !R.active) return { pose: "left_out", lane: 0, label: "⬅ Tay trái ngang → A", leanX, leftActive: true, rightActive: false };
      if (L.up && !R.active) return { pose: "left_up", lane: 1, label: "☝ Tay trái giơ lên → B", leanX, leftActive: true, rightActive: false };
      if (R.up && !L.active) return { pose: "right_up", lane: 2, label: "☝ Tay phải giơ lên → C", leanX, leftActive: false, rightActive: true };
      if (R.out && !L.active) return { pose: "right_out", lane: 3, label: "➡ Tay phải ngang → D", leanX, leftActive: false, rightActive: true };
    } else {
      // 3-lane classic (A / B / C): 1 left arm raised/out = A, both arms raised = B, 1 right arm raised/out = C!
      if (L.active && !R.active) return { pose: "left_out", lane: 0, label: "⬅ Tay TRÁI → Làn A", leanX, leftActive: true, rightActive: false };
      if (R.active && !L.active) return { pose: "right_out", lane: 2, label: "➡ Tay PHẢI → Làn C", leanX, leftActive: false, rightActive: true };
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

      // Draw crisp Arm + Hand Skeleton (Left = Cyan, Right = Purple, Active = Bright Neon Green!)
      if (poseLm) {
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

        [11, 12, 13, 14, 15, 16, 19, 20].forEach((idx) => {
          const p = poseLm[idx];
          if (!this.vis(p, 0.38)) return;
          const isHand = idx === 15 || idx === 16 || idx === 19 || idx === 20;
          ctx.fillStyle = isHand ? "#fbbf24" : "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, isHand ? 6 : 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = idx % 2 === 1 ? "#00f0ff" : "#c084fc";
          ctx.lineWidth = 2;
          ctx.stroke();
        });
      }
      ctx.restore();

      if (this.controlMode === "lean") {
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
