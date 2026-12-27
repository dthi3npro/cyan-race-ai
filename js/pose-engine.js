// Dual-AI Computer Vision Controller v4 (HandLandmarker + PoseLandmarker Co-Fusion)
// - Runs on WASM SIMD (CPU) so Three.js owns WebGL GPU with ZERO flicker.
// - Fuses HandLandmarker (21-pt palm/fingers) AND PoseLandmarker (wrists/shoulders/nose) simultaneously:
//   * Even if 1 hand is motion-blurred in dim light, Pose wrist co-fusion catches BOTH hands raised!
//   * Works effortlessly both seated close to a school laptop webcam AND standing 2-3m away at a booth TV!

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
  [11, 13], [13, 15],
  [12, 14], [14, 16]
];

export class PoseController {
  constructor() {
    this.handLandmarker = null;
    this.poseLandmarker = null;
    this.stream = null;
    this.videoEl = null;
    this.devices = [];
    this.deviceIdx = 0;
    this.mirror = true;
    this.swapLR = false;
    this.cameraHidden = false;
    this.controlMode = "arms"; // "arms" (Dual Hand+Pose) | "lean" (Head/Shoulder Lean)
    this.sensitivity = 0.9; // 0.65 (super easy) .. 1.25 (strict)
    this.leanCenterX = 0.5;

    this.laneMode = 3; // 2, 3, or 4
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
    this.lastDetected = { pose: "neutral", lane: null, label: "Giơ tay lên trước camera!", leanX: 0.5, leftActive: false, rightActive: false };
    this.stablePose = "neutral";
    this.candidateKey = "neutral:null";
    this.candidateFrames = 0;
    this.holdStartMs = 0;

    this.onStatus = null;
    this.onPoseChange = null;
  }

  async initModels() {
    if (this.handLandmarker && this.poseLandmarker) return true;
    this.emitStatus("loading", "Đang nạp AI Bàn Tay + Khung Xương (100% offline)...");

    try {
      let visionModule;
      try {
        visionModule = await import("../vendor/mediapipe/vision_bundle.mjs");
      } catch {
        visionModule = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      }

      const { FilesetResolver, HandLandmarker, PoseLandmarker } = visionModule;

      let vision;
      try {
        vision = await FilesetResolver.forVisionTasks("./vendor/mediapipe/wasm");
      } catch {
        vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );
      }

      // Low confidence thresholds (0.25) dramatically improve dim-light & slightly motion-blurred laptop webcams!
      if (!this.handLandmarker) {
        try {
          this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: "./vendor/mediapipe/hand_landmarker.task", delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.25,
            minHandPresenceConfidence: 0.25,
            minTrackingConfidence: 0.25
          });
        } catch (e) {
          console.warn("[CV] Local hand_landmarker failed, trying CDN:", e);
          this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
              delegate: "CPU"
            },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.25,
            minHandPresenceConfidence: 0.25,
            minTrackingConfidence: 0.25
          });
        }
      }

      if (!this.poseLandmarker) {
        try {
          this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: "./vendor/mediapipe/pose_landmarker_lite.task", delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.3,
            minPosePresenceConfidence: 0.3,
            minTrackingConfidence: 0.3
          });
        } catch (e) {
          console.warn("[CV] Pose model load skipped:", e);
        }
      }

      this.emitStatus("ready", "AI Bàn Tay & Khung Xương sẵn sàng!");
      return true;
    } catch (err) {
      console.error("[PoseController] Model init error:", err);
      this.emitStatus("error", "Không nạp được model AI — dùng phím A/W/D hoặc ← ↑ →");
      return false;
    }
  }

  async startCamera(videoEl) {
    this.videoEl = videoEl;
    this.emitStatus("loading", "Đang mở webcam & nạp AI nhận diện...");

    const modelPromise = this.initModels();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Trình duyệt không hỗ trợ webcam");
      }
      await this.stopCameraStream();

      const constraints = {
        video: this.devices[this.deviceIdx]
          ? { deviceId: { exact: this.devices[this.deviceIdx].deviceId }, width: 640, height: 480 }
          : { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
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
        this.emitStatus("ready", "Sẵn sàng (Dual AI v4) — Giơ 1 tay trái/phải hoặc 2 tay!");
      }
      return true;
    } catch (err) {
      await modelPromise;
      console.warn("[PoseController] Camera error:", err);
      this.emitStatus("error", "Webcam đang bận ở tab khác hoặc chưa bật — dùng phím A/W/D");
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
    this.sensitivity = Math.max(0.65, Math.min(1.3, Number(val) || 0.9));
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

      // Run Dual AI every 48ms (~21 FPS) while drawing smoothly at 60 FPS -> ZERO flicker!
      if (now - this.lastInferMs >= 48) {
        this.lastInferMs = now;
        this.runInference(now);
      }

      // 300ms grace persistence prevents single-frame dropouts in dim rooms
      const activeHands = now - this.cachedHandsAt <= 300 ? this.cachedHands : [];
      const activePose = now - this.cachedPoseAt <= 300 ? this.cachedPose : null;

      const detected = this.classify(activeHands, activePose);
      this.lastDetected = detected;
      this.processStability(detected, now);
      this.drawToCanvases(activeHands, activePose, detected);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  runInference(now) {
    const ts = Math.round(now);

    if (this.handLandmarker) {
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
    }

    // ALWAYS run PoseLandmarker Lite as co-pilot so blurred hands in dim light are caught via wrist position!
    if (this.poseLandmarker) {
      this.lastPoseTs = Math.max(this.lastPoseTs + 1, ts);
      try {
        const res = this.poseLandmarker.detectForVideo(this.videoEl, this.lastPoseTs);
        if (res && res.landmarks && res.landmarks.length > 0) {
          this.cachedPose = this.smoothPose(res.landmarks[0]);
          this.cachedPoseAt = now;
        }
      } catch {
        // ignore
      }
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

  classify(hands, poseLm) {
    // Player horizontal center for Lean mode
    let leanX = 0.5;
    if (poseLm && poseLm[0]) {
      const nose = poseLm[0];
      const lSh = poseLm[11];
      const rSh = poseLm[12];
      const rawCenter =
        lSh && rSh && (lSh.visibility ?? 1) > 0.3 && (rSh.visibility ?? 1) > 0.3
          ? nose.x * 0.6 + ((lSh.x + rSh.x) / 2) * 0.4
          : nose.x;
      leanX = this.toScreenX(rawCenter);
    }

    // Evaluate Pose wrists co-pilot (works even when hand is motion-blurred in dim lighting!)
    let poseLeftRaised = false;
    let poseRightRaised = false;
    let poseLeftSx = 0.25;
    let poseRightSx = 0.75;

    if (poseLm && poseLm[11] && poseLm[12] && poseLm[15] && poseLm[16]) {
      const lSh = poseLm[11];
      const rSh = poseLm[12];
      const lWr = poseLm[15];
      const rWr = poseLm[16];
      const shW = Math.max(0.08, Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y));
      const scale = Math.min(shW, 0.26);
      const bodyDir = lSh.x - rSh.x >= 0 ? 1 : -1;
      const s = this.sensitivity;

      // A wrist is "raised/active" if it is near/above shoulder line OR extended outward!
      // Margin +0.12*scale lets wrists right at shoulder height (casual seated posture!) trigger reliably!
      const lVis = (lWr.visibility ?? 0) >= 0.32 && lWr.y < 0.96;
      const rVis = (rWr.visibility ?? 0) >= 0.32 && rWr.y < 0.96;

      const lUp = lVis && lWr.y < lSh.y + (0.14 / s) * scale;
      const rUp = rVis && rWr.y < rSh.y + (0.14 / s) * scale;

      const lOut = lVis && ((lWr.x - lSh.x) * bodyDir) / scale > 0.42 * s && lWr.y < lSh.y + 0.55 * scale;
      const rOut = rVis && ((rSh.x - rWr.x) * bodyDir) / scale > 0.42 * s && rWr.y < rSh.y + 0.55 * scale;

      const anatLeft = lUp || lOut;
      const anatRight = rUp || rOut;

      poseLeftRaised = this.swapLR ? anatRight : anatLeft;
      poseRightRaised = this.swapLR ? anatLeft : anatRight;
      poseLeftSx = this.toScreenX(this.swapLR ? rWr.x : lWr.x);
      poseRightSx = this.toScreenX(this.swapLR ? lWr.x : rWr.x);
    }

    // Also inspect HandLandmarker detections (screen-space X of each hand)
    let handLeft = false;
    let handRight = false;
    let handCenter = false;
    const handXs = hands.map((h) => this.toScreenX((h[0].x + h[9].x) * 0.5));
    for (const sx of handXs) {
      if (sx < 0.43) handLeft = true;
      else if (sx > 0.57) handRight = true;
      else handCenter = true;
    }

    // FUSED left/right/both signals (HandLandmarker + PoseLandmarker working together!)
    const leftActive = handLeft || poseLeftRaised;
    const rightActive = handRight || poseRightRaised;
    const bothActive = hands.length >= 2 || (leftActive && rightActive);

    // ---- MODE 2: LEAN (Head / Shoulder Zones) ----
    if (this.controlMode === "lean") {
      if (bothActive) {
        return { pose: "both_up", lane: 1, label: "🙌 Hai tay giơ lên!", leanX, leftActive: true, rightActive: true };
      }
      if (!poseLm) {
        return { pose: "neutral", lane: null, label: "Ngồi/đứng rõ mặt trong khung hình", leanX, leftActive: false, rightActive: false };
      }
      const dz = 0.075 * this.sensitivity;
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

    // ---- MODE 1: DUAL-AI HANDS + ARMS ----
    if (bothActive) {
      if (this.laneMode === 3) {
        return { pose: "both_up", lane: 1, label: "🙌 Hai tay → Làn GIỮA (B)", leanX, leftActive: true, rightActive: true };
      }
      return { pose: "both_up", lane: null, label: "🙌 Đang giơ hai tay!", leanX, leftActive: true, rightActive: true };
    }

    if (this.laneMode === 4) {
      const sx = handXs.length > 0 ? handXs[0] : leftActive ? poseLeftSx : rightActive ? poseRightSx : null;
      if (sx !== null) {
        if (sx < 0.27) return { pose: "left_out", lane: 0, label: "✋ Vùng A (Trái ngoài)", leanX, leftActive: true, rightActive: false };
        if (sx < 0.50) return { pose: "left_up", lane: 1, label: "✋ Vùng B (Trái trong)", leanX, leftActive: true, rightActive: false };
        if (sx < 0.73) return { pose: "right_up", lane: 2, label: "✋ Vùng C (Phải trong)", leanX, leftActive: false, rightActive: true };
        return { pose: "right_out", lane: 3, label: "✋ Vùng D (Phải ngoài)", leanX, leftActive: false, rightActive: true };
      }
    } else if (this.laneMode === 2) {
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Tay TRÁI → ĐÚNG", leanX, leftActive: true, rightActive: false };
      if (rightActive) return { pose: "right_out", lane: 1, label: "➡ Tay PHẢI → SAI", leanX, leftActive: false, rightActive: true };
    } else {
      // 3-lane classic & Free-Drive
      if (handCenter && !leftActive && !rightActive) {
        return { pose: "both_up", lane: 1, label: "✋ Tay GIỮA → Làn B", leanX, leftActive: true, rightActive: true };
      }
      if (leftActive) return { pose: "left_out", lane: 0, label: "⬅ Tay TRÁI → Làn A", leanX, leftActive: true, rightActive: false };
      if (rightActive) return { pose: "right_out", lane: 2, label: "➡ Tay PHẢI → Làn C", leanX, leftActive: false, rightActive: true };
    }

    return { pose: "neutral", lane: null, label: "Sẵn sàng — giơ tay trái / phải / 2 tay", leanX, leftActive: false, rightActive: false };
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
      holdProgress = Math.min(1, (now - this.holdStartMs) / 2000);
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

      // Draw video + skeletons inside mirrored transform
      ctx.save();
      if (this.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(this.videoEl, 0, 0, w, h);

      // Draw Pose upper skeleton (lights up neon green when arm raised!)
      if (poseLm) {
        ctx.lineCap = "round";
        for (const [a, b] of POSE_UPPER_CONNECTIONS) {
          const p1 = poseLm[a];
          const p2 = poseLm[b];
          if (!p1 || !p2 || (p1.visibility ?? 1) < 0.3 || (p2.visibility ?? 1) < 0.3) continue;
          const isLeft = a === 11 && b === 13 || a === 13 && b === 15;
          const isRight = a === 12 && b === 14 || a === 14 && b === 16;
          const active = (isLeft && detected.leftActive) || (isRight && detected.rightActive);
          ctx.strokeStyle = active ? "#22ff88" : isRight ? "#a855f7" : "#00f0ff";
          ctx.lineWidth = active ? 6 : 3.5;
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }
        [11, 12, 15, 16].forEach((idx) => {
          const p = poseLm[idx];
          if (!p || (p.visibility ?? 1) < 0.3) return;
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Draw crisp glowing 21-point Hand Skeletons (neon green!)
      for (const hand of hands) {
        ctx.strokeStyle = "#22ff88";
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        for (const [a, b] of HAND_CONNECTIONS) {
          const p1 = hand[a];
          const p2 = hand[b];
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }
        for (let i = 0; i < hand.length; i++) {
          const p = hand[i];
          ctx.fillStyle = i === 9 ? "#fbbf24" : "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, i === 9 ? 6 : 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Unmirrored zone overlays
      if (this.controlMode === "lean") {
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
      } else {
        const dividers = this.laneMode === 4 ? [0.27, 0.5, 0.73] : this.laneMode === 2 ? [0.5] : [0.43, 0.57];
        ctx.strokeStyle = "rgba(0, 240, 255, 0.32)";
        ctx.setLineDash([5, 7]);
        ctx.lineWidth = 1.5;
        dividers.forEach((f) => {
          ctx.beginPath();
          ctx.moveTo(f * w, 0);
          ctx.lineTo(f * w, h);
          ctx.stroke();
        });
        ctx.setLineDash([]);
      }

      // Live green detection badge at top-left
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
