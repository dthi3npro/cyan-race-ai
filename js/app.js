import {
  QUESTION_TYPES,
  getAllDecks,
  saveCustomDeck,
  deleteCustomDeck,
  loadLeaderboard,
  addLeaderboardEntry,
  clearLeaderboard
} from "./decks.js?v=10";
import { SoundFX } from "./sound.js?v=10";
import { Race3DEngine, getGatePalette } from "./race3d.js?v=10";
import { PoseController } from "./pose-engine.js?v=10";
import { buildGeminiPrompt, parseGeminiOutput, SAMPLE_GEMINI_JSON } from "./prompt-studio.js?v=10";

// ==================== DIFFICULTY PRESETS (Easy / Normal / Hard) ====================
const DIFFICULTY_PRESETS = {
  easy: {
    id: "easy",
    label: "Dễ",
    hearts: 5,
    quizTime: 28,
    quizSpeed: 24,
    scoreMult: 1.0,
    arcadeStartSpeed: 28,
    arcadeMaxSpeed: 48,
    arcadeDoubleChance: 0.2,
    quizDesc: "Dễ: 28s/câu • 5 Tim • Cổng chờ thong thả, dễ đọc kỹ",
    arcadeDesc: "Dễ: Tốc độ nhẹ (105–180 km/h) • 5 Tim • Ít rào cản đôi"
  },
  normal: {
    id: "normal",
    label: "Bình thường",
    hearts: 3,
    quizTime: 20,
    quizSpeed: 30,
    scoreMult: 1.0,
    arcadeStartSpeed: 36,
    arcadeMaxSpeed: 62,
    arcadeDoubleChance: 0.42,
    quizDesc: "Bình thường: 20s/câu • 3 Tim • Cổng đứng chờ chọn thoải mái",
    arcadeDesc: "Bình thường: Tốc độ chuẩn (135–235 km/h) • 3 Tim • Cân bằng"
  },
  hard: {
    id: "hard",
    label: "Khó",
    hearts: 2,
    quizTime: 12,
    quizSpeed: 38,
    scoreMult: 1.5,
    arcadeStartSpeed: 46,
    arcadeMaxSpeed: 76,
    arcadeDoubleChance: 0.62,
    quizDesc: "Khó: 12s/câu • 2 Tim • Thưởng điểm x1.5 cực kịch tính!",
    arcadeDesc: "Khó: Siêu tốc (175–285 km/h) • 2 Tim • Thưởng điểm x1.5!"
  }
};

// ==================== GLOBAL STATE ====================
const sound = new SoundFX();
const pose = new PoseController();
let race3d = null;

const state = {
  screen: "lobby",
  gameMode: "quiz", // "quiz" | "arcade"
  difficulty: "normal", // "easy" | "normal" | "hard"
  selectedDeckId: "stem-ai-robotics-cyan",
  playerName: "Tay Đua Thanh Hỏa",
  maxHearts: 3,
  speedSetting: "auto",
  arcadeStartSpeed: 36,
  autoLockGesture: true,
  enableChests: true,
  keyboardOnly: false,

  // Quiz run state
  runItems: [],
  itemIndex: 0,
  questionNumber: 0,
  totalQuestions: 0,
  score: 0,
  hearts: 3,
  streak: 0,
  maxStreak: 0,
  correctCount: 0,
  hasShield: false,
  doubleNext: false,
  reviewLog: [],
  raceStartMs: 0,

  // Calm 3-second Hold-to-Confirm Lock state (hold raised arm for 3.0s to lock & dash!)
  gestureLockLane: null,
  gestureLockStartMs: 0,
  gestureLockBeepStep: -1,
  questionReadyMs: 0,

  // Arcade Free-Drive state
  arcadeCoins: 0,
  arcadeCombo: 1,
  arcadeDistance: 0,
  arcadeMaxKmh: 0,
  arcadeMagnetLeft: 0,
  arcadeTurboLeft: 0,
  arcadeBannerTimer: null,

  // Per-gate timer
  phase: "idle", // idle | approaching | dashing | feedback | finishing | arcade
  timeLeft: 0,
  timeMax: 20,
  lastTickSec: -1,
  timerInterval: null,
  nextTimeout: null,
  holdTriggered: false,
  lastHoldStep: -1,

  // Prompt Studio state
  studioHasFile: false,
  studioAutoMix: true,
  studioSelectedTypes: Object.keys(QUESTION_TYPES),
  parsedDeck: null
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function showScreen(name) {
  state.screen = name;
  ["lobby", "calibrate", "race", "finish"].forEach((s) => {
    const el = $(`screen-${s}`);
    if (el) el.classList.toggle("active", s === name);
  });
  if (name === "race" && race3d) {
    setTimeout(() => race3d.resize(), 30);
  }
}

function getSelectedDeck() {
  const all = getAllDecks();
  return all.find((d) => d.id === state.selectedDeckId) || all[0];
}

// ==================== DIFFICULTY & MODE SWITCHING ====================
function setDifficulty(diffId, syncControls = true) {
  const preset = DIFFICULTY_PRESETS[diffId] || DIFFICULTY_PRESETS.normal;
  state.difficulty = preset.id;

  document.querySelectorAll(".diff-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.diff === preset.id);
  });

  if (syncControls) {
    $("sel-hearts").value = String(preset.hearts);
    $("sel-arcade-speed").value = String(preset.arcadeStartSpeed);
    $("sel-speed").value = "auto";
  }

  $("diff-summary").textContent =
    state.gameMode === "arcade" ? preset.arcadeDesc : preset.quizDesc;
}

function setGameMode(mode) {
  state.gameMode = mode === "arcade" ? "arcade" : "quiz";
  const isArcade = state.gameMode === "arcade";

  $("mode-btn-quiz").classList.toggle("active", !isArcade);
  $("mode-btn-arcade").classList.toggle("active", isArcade);

  $("quiz-panel-head").style.display = isArcade ? "none" : "flex";
  $("deck-list").style.display = isArcade ? "none" : "grid";
  $("arcade-hero-panel").style.display = isArcade ? "flex" : "none";

  $("field-quiz-speed").style.display = isArcade ? "none" : "flex";
  $("field-arcade-speed").style.display = isArcade ? "flex" : "none";
  $("row-chests").style.display = isArcade ? "none" : "flex";
  $("row-auto-lock").style.display = isArcade ? "none" : "flex";

  $("lb-panel-title").textContent = isArcade ? "🏆 Bảng Xếp Hạng (Lái Tự Do)" : "🏆 Bảng Xếp Hạng (Đố Vui)";
  $("btn-goto-calibrate").textContent = isArcade
    ? "🏎️ VÀO CĂN CHỈNH CAMERA & LÁI TỰ DO"
    : "🏁 VÀO CĂN CHỈNH CAMERA & ĐUA ĐỐ VUI";

  setDifficulty(state.difficulty, false);
  renderLeaderboard();
}

function renderDecks() {
  const container = $("deck-list");
  const all = getAllDecks();
  if (!all.find((d) => d.id === state.selectedDeckId) && all.length > 0) {
    state.selectedDeckId = all[0].id;
  }

  container.innerHTML = "";
  all.forEach((deck) => {
    const isSel = deck.id === state.selectedDeckId;
    const typeCounts = {};
    (deck.questions || []).forEach((q) => {
      typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
    });

    const card = document.createElement("div");
    card.className = `deck-card${isSel ? " selected" : ""}`;
    card.innerHTML = `
      <div class="deck-top">
        <span class="deck-badge ${deck.isCustom ? "ai" : ""}">${deck.badge || deck.category || "QUIZ"}</span>
        <span class="deck-count">${deck.questions.length} câu hỏi</span>
      </div>
      <div class="deck-title">${escapeHtml(deck.title)}</div>
      <div class="deck-sub">${escapeHtml(deck.subtitle || "")}</div>
      <div class="type-chips">
        ${Object.entries(typeCounts)
          .slice(0, 5)
          .map(([t, c]) => {
            const info = QUESTION_TYPES[t] || QUESTION_TYPES.mcq3;
            return `<span class="type-chip">${info.icon} ${info.short} ×${c}</span>`;
          })
          .join("")}
      </div>
      <div class="deck-footer">
        <span style="font-size:11.5px; color:${isSel ? "#00f0ff" : "#64748b"}; font-weight:800;">
          ${isSel ? "✔ ĐANG CHỌN" : "Nhấn để chọn"}
        </span>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-sm btn-export-deck" title="Xuất file JSON">⬇</button>
          ${deck.isCustom ? `<button class="btn btn-sm btn-danger btn-del-deck" title="Xóa bộ này">🗑</button>` : ""}
        </div>
      </div>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest(".btn-del-deck")) {
        e.stopPropagation();
        deleteCustomDeck(deck.id);
        renderDecks();
        showToast("Đã xóa bộ câu hỏi.");
        return;
      }
      if (e.target.closest(".btn-export-deck")) {
        e.stopPropagation();
        downloadJson(deck, `${deck.id}.json`);
        showToast("Đã tải xuống file JSON!");
        return;
      }
      state.selectedDeckId = deck.id;
      renderDecks();
    });

    container.appendChild(card);
  });
}

function renderLeaderboard() {
  const el = $("lobby-leaderboard");
  const mode = state.gameMode;
  const list = loadLeaderboard(mode);
  if (list.length === 0) {
    el.innerHTML = `<div style="font-size:13px; color:#64748b; text-align:center; padding:18px 8px;">Chưa có tay đua nào trên bảng vàng.<br/>Hãy hoàn thành chặng đua đầu tiên!</div>`;
    return;
  }
  el.innerHTML = list
    .slice(0, 8)
    .map((item, i) => {
      const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
      const detail =
        mode === "arcade"
          ? `${item.distance || 0}m • ${item.coins || 0} xu • ${item.maxKmh || 0} km/h`
          : `${escapeHtml(item.deckTitle || "")} • ${item.correct}/${item.total} đúng • ${item.timeSec}s`;
      return `
        <div class="lb-row">
          <span class="lb-rank">${medal}</span>
          <div>
            <div style="font-weight:800; color:#fff;">${escapeHtml(item.name)}</div>
            <div style="font-size:11px; color:#7ea0c4;">${detail}</div>
          </div>
          <span class="lb-score">${item.score}</span>
        </div>
      `;
    })
    .join("");
}

// ==================== CALIBRATION & POSE HOOKS ====================
function setCalibrationControlMode(ctrlMode) {
  pose.setControlMode(ctrlMode);
  $("ctrl-mode-hands").classList.toggle("active", ctrlMode === "hands");
  $("ctrl-mode-arms").classList.toggle("active", ctrlMode === "arms");
  $("ctrl-mode-lean").classList.toggle("active", ctrlMode === "lean");
  $("guide-hands").style.display = ctrlMode === "hands" ? "flex" : "none";
  $("guide-arms").style.display = ctrlMode === "arms" ? "flex" : "none";
  $("guide-lean").style.display = ctrlMode === "lean" ? "flex" : "none";
  $("btn-recenter-lean").style.display = ctrlMode === "lean" ? "inline-flex" : "none";
}

async function enterCalibration() {
  state.playerName = $("inp-player-name").value.trim() || "Tay Đua Thanh Hỏa";
  state.maxHearts = parseInt($("sel-hearts").value, 10) || 3;
  state.speedSetting = $("sel-speed").value;
  state.arcadeStartSpeed = parseInt($("sel-arcade-speed").value, 10) || 36;
  state.autoLockGesture = $("chk-auto-lock").checked;
  state.enableChests = $("chk-chests").checked;
  sound.setEnabled($("chk-sound").checked);
  state.keyboardOnly = false;
  state.holdTriggered = false;
  state.lastHoldStep = -1;

  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;
  if (state.gameMode === "arcade") {
    $("cal-deck-label").textContent = `Chế độ: 🏎️ Lái Xe Tự Do (${preset.label}) — Né Chướng Ngại Vật & Ăn Xu`;
    setCalibrationControlMode("lean");
  } else {
    const deck = getSelectedDeck();
    $("cal-deck-label").textContent = `Chế độ Đố Vui (${preset.label}): ${deck.title} (${deck.questions.length} câu)`;
    setCalibrationControlMode("hands");
  }

  $("hold-start-fill").style.width = "0%";
  $("hold-pct").textContent = "0%";

  showScreen("calibrate");

  pose.setSensitivity(parseFloat($("inp-sensitivity").value) || 0.9);
  pose.setLaneMode(3);
  pose.setTargets([$("cal-cam-canvas"), $("pip-cam-canvas")]);
  await pose.startCamera($("webcam-video"));
}

pose.onStatus = (status, text) => {
  const dot = $("cal-status-dot");
  const label = $("cal-status-text");
  if (dot) {
    dot.className = "status-dot" + (status === "ready" ? " ready" : status === "error" ? " error" : "");
  }
  if (label) label.textContent = text;
};

pose.onPoseChange = ({ pose: poseId, lane, label, holdProgress }) => {
  if (state.screen === "calibrate") {
    document.querySelectorAll(".gesture-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.pose === poseId);
    });
    const pct = Math.round(holdProgress * 100);
    $("hold-start-fill").style.width = `${pct}%`;
    $("hold-pct").textContent = `${pct}%`;

    if (holdProgress > 0.05) {
      const step = Math.floor(holdProgress * 3);
      if (step > state.lastHoldStep) {
        state.lastHoldStep = step;
        sound.playHoldBeep(step);
      }
    } else {
      state.lastHoldStep = -1;
    }

    if (holdProgress >= 1 && !state.holdTriggered) {
      state.holdTriggered = true;
      startRace();
    }
  }

  if (state.screen === "race") {
    $("pip-pose-label").textContent = `● ${label}`;

    if (state.phase === "arcade" && lane !== null && race3d) {
      selectLane(lane);
      return;
    }

    // Calm Quizizz steering + optional Hold-to-Lock confirmation!
    if (state.phase === "approaching" && race3d) {
      const now = performance.now();
      if (lane !== null) {
        selectLane(lane);

        // 3.0-second Hold-to-Confirm Timer: only runs while actively holding a raised arm pose!
        // Dropping arms or switching lanes immediately resets the 3s timer.
        if (state.autoLockGesture && poseId !== "neutral" && now - state.questionReadyMs > 1000) {
          const LOCK_MS = 3000;
          const laneNames = race3d.laneCount === 2 ? ["ĐÚNG", "SAI"] : ["A", "B", "C", "D"];
          if (state.gestureLockLane === lane) {
            const heldMs = now - state.gestureLockStartMs;
            const remainSec = Math.max(0, (LOCK_MS - heldMs) / 1000);
            const pct = Math.min(100, Math.round((heldMs / LOCK_MS) * 100));
            $("lock-bar-wrap").classList.add("show");
            $("lock-bar-label").textContent = `⏱️ Đang chốt cổng ${laneNames[lane] || lane + 1}: giữ thêm ${remainSec.toFixed(1)}s`;
            $("lock-bar-fill").style.width = `${pct}%`;

            const beepStep = Math.floor(heldMs / 1000);
            if (beepStep > state.gestureLockBeepStep && beepStep < 3) {
              state.gestureLockBeepStep = beepStep;
              sound.playHoldBeep(beepStep);
            }

            if (heldMs >= LOCK_MS) {
              triggerQuizDashThrough();
            }
          } else {
            state.gestureLockLane = lane;
            state.gestureLockStartMs = now;
            state.gestureLockBeepStep = 0;
            $("lock-bar-wrap").classList.add("show");
            $("lock-bar-label").textContent = `⏱️ Đang chốt cổng ${laneNames[lane] || lane + 1}: giữ thêm 3.0s`;
            $("lock-bar-fill").style.width = "3%";
          }
        }
      } else {
        resetGestureLock();
      }
    }
  }
};

function resetGestureLock() {
  state.gestureLockLane = null;
  state.gestureLockStartMs = 0;
  state.gestureLockBeepStep = -1;
  $("lock-bar-wrap").classList.remove("show");
  $("lock-bar-fill").style.width = "0%";
}

function triggerQuizDashThrough() {
  if (state.phase !== "approaching" || !race3d) return;
  state.phase = "dashing";
  clearInterval(state.timerInterval);
  state.timerInterval = null;
  resetGestureLock();
  sound.playLaneSwitch();
  race3d.dashThroughGate();
}

// ==================== RACE START DISPATCHER ====================
function ensureRace3D() {
  if (!race3d) {
    race3d = new Race3DEngine($("race-canvas"));
    race3d.onGateCross = handleGateCross;
    race3d.onArcadeEvent = handleArcadeEvent;
  }
  race3d.resize();
  race3d.start();
  race3d.setPaused(false);
  race3d.setFeverLevel(0);
  race3d.setShield(false);
}

function startRace() {
  if (state.gameMode === "arcade") startFreeDriveRace();
  else startQuizRace();
}

// ==================== MODE 2: FREE-DRIVE ARCADE RACE ====================
function startFreeDriveRace() {
  clearTimers();
  showScreen("race");
  ensureRace3D();

  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;
  state.phase = "arcade";
  state.score = 0;
  state.hearts = state.maxHearts;
  state.hasShield = false;
  state.doubleNext = false;
  state.streak = 0;
  state.arcadeCoins = 0;
  state.arcadeCombo = 1;
  state.arcadeDistance = 0;
  state.arcadeMaxKmh = 0;
  state.arcadeMagnetLeft = 0;
  state.arcadeTurboLeft = 0;
  state.raceStartMs = performance.now();

  $("hud-quiz-content").style.display = "none";
  $("hud-arcade-content").style.display = "block";
  $("hud-question-card").classList.remove("boss", "chest");
  $("hud-timer-lbl").textContent = `LÁI TỰ DO (${preset.label.toUpperCase()})`;
  $("hud-timer-num").textContent = "0s";
  $("hud-timer-num").classList.remove("urgent");
  $("hud-timer-fill").style.width = "100%";
  $("btn-dash-now").style.display = "none";
  hideFeedback();

  pose.setLaneMode(3);
  const ctrlText = pose.controlMode === "lean"
    ? ["↖ Nghiêng TRÁI", "▲ Ở GIỮA", "Nghiêng PHẢI ↗"]
    : ["✋ Tay TRÁI", "🙌 Hai tay (GIỮA)", "Tay PHẢI 🤚"];
  renderLaneDock(3, ctrlText, false);

  race3d.startArcadeMode({
    startSpeed: state.arcadeStartSpeed,
    maxSpeed: preset.arcadeMaxSpeed,
    doubleChance: preset.arcadeDoubleChance
  });
  selectLane(1, true);
  updateHudStats();
  sound.playRaceStart();

  state.timerInterval = setInterval(() => {
    if (state.phase !== "arcade") return;
    const sec = Math.floor((performance.now() - state.raceStartMs) / 1000);
    $("hud-timer-num").textContent = `${sec}s`;
  }, 250);
}

function showArcadeBanner(kind, text) {
  showFeedback(kind, text);
  clearTimeout(state.arcadeBannerTimer);
  state.arcadeBannerTimer = setTimeout(() => {
    if (state.phase === "arcade") hideFeedback();
  }, 1900);
}

function handleArcadeEvent(ev) {
  if (state.phase !== "arcade") return;
  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;

  if (ev.kind === "tick") {
    state.arcadeDistance = ev.distance;
    state.arcadeMaxKmh = Math.max(state.arcadeMaxKmh, ev.kmh);
    state.arcadeMagnetLeft = ev.magnetLeft;
    state.arcadeTurboLeft = ev.turboLeft;
    $("tele-dist").textContent = `${ev.distance}m`;
    $("tele-kmh").textContent = `${ev.kmh}`;
    $("tele-coins").textContent = `${state.arcadeCoins}`;
    $("tele-combo").textContent = `x${state.arcadeCombo}`;
    updateHudStats();
    return;
  }

  if (ev.kind === "coin") {
    state.arcadeCoins++;
    state.streak++;
    state.arcadeCombo = state.streak >= 15 ? 4 : state.streak >= 8 ? 3 : state.streak >= 4 ? 2 : 1;
    state.score += Math.round(20 * state.arcadeCombo * preset.scoreMult);
    sound.playCoin(state.streak);
    updateHudStats();
    return;
  }

  if (ev.kind === "powerup") {
    sound.playPowerup();
    if (ev.powerId === "shield") {
      state.hasShield = true;
      race3d.setShield(true);
      showArcadeBanner("correct", "🛡️ KHIÊN BẢO VỆ! Đỡ 1 cú va chạm rào cản!");
    } else if (ev.powerId === "magnet") {
      showArcadeBanner("chest", "🧲 NAM CHÂM HÚT XU! Tự động hút toàn bộ xu trong 9 giây!");
    } else if (ev.powerId === "turbo") {
      showArcadeBanner("chest", "⚡ NITRO TURBO! Bất tử & húc bay mọi rào cản trong 6 giây!");
    }
    updateHudStats();
    return;
  }

  if (ev.kind === "smash") {
    state.score += Math.round(80 * preset.scoreMult);
    sound.playSmash();
    showArcadeBanner("correct", "💥 HÚC BAY RÀO CẢN! +80 điểm Turbo!");
    updateHudStats();
    return;
  }

  if (ev.kind === "hit") {
    if (state.hasShield) {
      state.hasShield = false;
      race3d.setShield(false);
      sound.playShieldBlock();
      showArcadeBanner("chest", "🛡️ KHIÊN ĐÃ ĐỠ VA CHẠM! Tiếp tục tăng tốc!");
      updateHudStats();
      return;
    }

    state.streak = 0;
    state.arcadeCombo = 1;
    if (state.maxHearts < 90) state.hearts = Math.max(0, state.hearts - 1);
    sound.playWrong();
    showArcadeBanner("wrong", `💥 VA CHẠM RÀO CẢN!${state.maxHearts < 90 ? " (-1 tim)" : ""}`);
    updateHudStats();

    if (state.hearts <= 0) finishFreeDriveRace();
  }
}

function finishFreeDriveRace() {
  clearTimers();
  if (race3d) {
    race3d.stopArcadeMode();
    race3d.stop();
  }

  const totalSec = Math.max(1, Math.round((performance.now() - state.raceStartMs) / 1000));
  const finalScore = state.score + Math.floor(state.arcadeDistance / 2);
  state.score = finalScore;

  sound.playVictory();
  addLeaderboardEntry(
    {
      name: state.playerName,
      score: finalScore,
      distance: state.arcadeDistance,
      coins: state.arcadeCoins,
      maxKmh: state.arcadeMaxKmh,
      timeSec: totalSec
    },
    "arcade"
  );
  renderLeaderboard();

  let rankTitle = "🌱 TÂN BINH ĐƯỜNG ĐUA";
  if (finalScore >= 2500) rankTitle = "🔥 QUÁI VẬT TỐC ĐỘ THANH HỎA";
  else if (finalScore >= 1400) rankTitle = "⚡ SIÊU TAY LÁI AI VISION";
  else if (finalScore >= 700) rankTitle = "🛡️ TAY ĐUA CHUYÊN NGHIỆP";

  $("finish-trophy").textContent = "🏎️";
  $("finish-title").textContent = "KẾT THÚC CHẶNG LÁI TỰ DO!";
  $("finish-rank").textContent = rankTitle;
  $("stat-score").textContent = `${finalScore}`;
  $("stat-box-2").textContent = `${state.arcadeDistance}m`;
  $("stat-lbl-2").textContent = "Quãng Đường";
  $("stat-box-3").textContent = `${state.arcadeCoins} xu`;
  $("stat-lbl-3").textContent = "Xu Năng Lượng";
  $("stat-box-4").textContent = `${state.arcadeMaxKmh} km/h`;
  $("stat-lbl-4").textContent = "Tốc Độ Đỉnh";
  $("finish-review-wrap").style.display = "none";
  showScreen("finish");
}

// ==================== MODE 1: CALM QUIZIZZ-STYLE QUIZ RACE ====================
function buildRunQueue(deck) {
  const items = [];
  const qs = deck.questions || [];
  const allowChest = state.enableChests && deck.enableChests !== false && qs.length >= 4;

  qs.forEach((q, idx) => {
    items.push({ kind: "question", data: q });
    if (allowChest && (idx + 1) % 3 === 0 && idx < qs.length - 1) {
      items.push({ kind: "chest", data: { title: "🎁 RƯƠNG BÍ ẨN — Chọn 1 trong 3 rương!" } });
    }
  });
  return items;
}

function startQuizRace() {
  const deck = getSelectedDeck();
  if (!deck || !deck.questions || deck.questions.length === 0) {
    showToast("Bộ câu hỏi chưa có câu nào!");
    return;
  }

  clearTimers();
  showScreen("race");
  ensureRace3D();
  race3d.stopArcadeMode();

  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;
  race3d.setBaseSpeed(preset.quizSpeed);

  $("hud-quiz-content").style.display = "block";
  $("hud-arcade-content").style.display = "none";
  $("hud-timer-lbl").textContent = `THỜI GIAN (${preset.label.toUpperCase()})`;
  $("btn-dash-now").style.display = "inline-flex";
  resetGestureLock();

  state.runItems = buildRunQueue(deck);
  state.itemIndex = 0;
  state.questionNumber = 0;
  state.totalQuestions = deck.questions.length;
  state.score = 0;
  state.hearts = state.maxHearts;
  state.streak = 0;
  state.maxStreak = 0;
  state.correctCount = 0;
  state.hasShield = false;
  state.doubleNext = false;
  state.reviewLog = [];
  state.raceStartMs = performance.now();

  updateHudStats();
  sound.playRaceStart();

  $("hud-q-counter").textContent = "XUẤT PHÁT!";
  $("hud-q-type").textContent = `🔥 MỨC ${preset.label.toUpperCase()}`;
  $("hud-q-text").textContent = deck.title;
  hideFeedback();
  renderLaneDock(3, ["Chuẩn bị...", "Tăng tốc...", "Sẵn sàng!"], false);

  state.nextTimeout = setTimeout(() => {
    launchNextItem();
  }, 1300);
}

function launchNextItem() {
  clearTimers();
  hideFeedback();
  resetGestureLock();

  if (state.hearts <= 0 || state.itemIndex >= state.runItems.length) {
    launchFinishSequence();
    return;
  }

  const item = state.runItems[state.itemIndex];
  const card = $("hud-question-card");
  card.classList.remove("boss", "chest");
  state.questionReadyMs = performance.now();

  if (item.kind === "chest") {
    state.phase = "approaching";
    card.classList.add("chest");
    pose.setLaneMode(3);
    const dur = 10;
    $("hud-q-counter").textContent = "BLOOKET BONUS";
    $("hud-q-type").textContent = "🎁 RƯƠNG BÍ ẨN";
    $("hud-q-text").textContent = "Chọn 1 trong 3 Rương rồi giữ tay ~1.5s (hoặc bấm Chốt) để mở!";
    renderLaneDock(3, ["Rương Bí Ẩn #1", "Rương Bí Ẩn #2", "Rương Bí Ẩn #3"], false);
    race3d.spawnMysteryChests();
    selectLane(1, true);
    startCountdown(dur);
    return;
  }

  const q = item.data;
  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;
  state.questionNumber++;
  state.phase = "approaching";
  const tInfo = QUESTION_TYPES[q.type] || QUESTION_TYPES.mcq3;
  const laneCount = Math.min(4, Math.max(2, q.options.length));

  if (q.type === "boss") {
    card.classList.add("boss");
    sound.playBossWarning();
  }

  pose.setLaneMode(laneCount);
  $("hud-q-counter").textContent = `Câu ${state.questionNumber} / ${state.totalQuestions}`;
  $("hud-q-type").textContent = `${tInfo.icon} ${tInfo.label}`;
  $("hud-q-type").style.borderColor = tInfo.color;
  $("hud-q-text").innerHTML = formatQuestionHtml(q.question);

  // Calm Quizizz-style time calculation!
  let dur = preset.quizTime;
  if (state.speedSetting === "0") {
    dur = 0; // No timer — waits calmly until player locks gesture or clicks/presses Space!
  } else if (state.speedSetting !== "auto") {
    dur = parseInt(state.speedSetting, 10) || 20;
  } else {
    if (q.type === "speed_blitz") dur = Math.max(10, Math.round(preset.quizTime * 0.65));
    else if (q.type === "true_false") dur = Math.max(12, Math.round(preset.quizTime * 0.8));
    else if (q.type === "boss") dur = preset.quizTime + 6;
  }

  renderLaneDock(laneCount, q.options, q.type === "boss");
  race3d.spawnQuestionGates(q);
  selectLane(laneCount === 3 ? 1 : 0, true);
  startCountdown(dur);
}

function formatQuestionHtml(text) {
  const safe = escapeHtml(text);
  return safe.replace(/_{2,}/g, `<span class="q-blank">_____</span>`);
}

function renderLaneDock(laneCount, options, isBoss) {
  const dock = $("lane-dock");
  dock.className = `lane-dock lanes-${laneCount}`;
  const palette = getGatePalette(laneCount);
  const kbdHints =
    laneCount === 2 ? ["A / 1", "D / 2"] : laneCount === 4 ? ["1", "2", "3", "4"] : ["A / 1", "W / 2", "D / 3"];

  dock.innerHTML = "";
  options.slice(0, laneCount).forEach((opt, i) => {
    const p = palette[i];
    const btn = document.createElement("button");
    btn.className = "lane-btn";
    btn.dataset.lane = String(i);
    btn.innerHTML = `
      <div class="lane-btn-top">
        <span class="lane-letter" style="background:${isBoss ? "#ef4444" : p.css}; color:#fff;">${p.badge}</span>
        <span>${p.gesture}</span>
        <span style="opacity:0.75;">[${kbdHints[i]}]</span>
      </div>
      <div class="lane-answer-text">${escapeHtml(opt)}</div>
    `;
    btn.addEventListener("click", () => {
      if (state.phase === "arcade") {
        selectLane(i);
      } else if (state.phase === "approaching") {
        // Click once to move car into lane; click again on active lane to dash straight through!
        if (race3d && race3d.targetLane === i) {
          triggerQuizDashThrough();
        } else {
          selectLane(i);
        }
      }
    });
    dock.appendChild(btn);
  });
}

function selectLane(laneIdx, silent = false) {
  if (!race3d) return;
  const changed = race3d.targetLane !== laneIdx;
  race3d.setTargetLane(laneIdx);
  document.querySelectorAll("#lane-dock .lane-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.lane) === race3d.targetLane);
  });
  if (changed && !silent) sound.playLaneSwitch();
}

function startCountdown(seconds) {
  if (seconds <= 0) {
    state.timeMax = 1;
    state.timeLeft = 1;
    $("hud-timer-num").textContent = "∞";
    $("hud-timer-num").classList.remove("urgent");
    $("hud-timer-fill").style.width = "100%";
    return;
  }

  state.timeMax = seconds;
  state.timeLeft = seconds;
  state.lastTickSec = Math.ceil(seconds);
  updateTimerUI();

  const startedAt = performance.now();
  state.timerInterval = setInterval(() => {
    if (state.phase !== "approaching") return;
    const elapsed = (performance.now() - startedAt) / 1000;
    state.timeLeft = Math.max(0, seconds - elapsed);
    updateTimerUI();

    const secInt = Math.ceil(state.timeLeft);
    if (secInt !== state.lastTickSec && secInt <= 5 && secInt > 0) {
      state.lastTickSec = secInt;
      sound.playTick(secInt <= 3);
    }

    if (state.timeLeft <= 0) {
      triggerQuizDashThrough();
    }
  }, 80);
}

function updateTimerUI() {
  const num = $("hud-timer-num");
  const fill = $("hud-timer-fill");
  const sec = Math.ceil(state.timeLeft);
  num.textContent = `${sec}s`;
  num.classList.toggle("urgent", sec <= 4 && state.phase === "approaching");
  const pct = Math.max(0, Math.min(100, (state.timeLeft / Math.max(1, state.timeMax)) * 100));
  fill.style.width = `${pct}%`;
}

function handleGateCross(chosenLane, gateType) {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
  resetGestureLock();

  if (gateType === "finish") {
    finishQuizRace();
    return;
  }

  state.phase = "feedback";
  const item = state.runItems[state.itemIndex];

  if (gateType === "chest") {
    resolveMysteryChest();
    state.itemIndex++;
    state.nextTimeout = setTimeout(() => launchNextItem(), 2200);
    return;
  }

  const q = item.data;
  const tInfo = QUESTION_TYPES[q.type] || QUESTION_TYPES.mcq3;
  const preset = DIFFICULTY_PRESETS[state.difficulty] || DIFFICULTY_PRESETS.normal;
  const isCorrect = chosenLane === q.correctIndex;
  const correctText = q.options[q.correctIndex] || "";

  state.reviewLog.push({
    question: q.question,
    chosen: q.options[chosenLane] || "?",
    correctText,
    isCorrect,
    explanation: q.explanation || ""
  });

  if (isCorrect) {
    state.correctCount++;
    state.streak++;
    state.maxStreak = Math.max(state.maxStreak, state.streak);

    const streakMult = state.streak >= 5 ? 2.0 : state.streak >= 3 ? 1.5 : 1.0;
    const speedBonus = Math.round((state.timeLeft / Math.max(1, state.timeMax)) * 40);
    let earned = Math.round((tInfo.points + speedBonus) * streakMult * preset.scoreMult);
    if (state.doubleNext) {
      earned *= 2;
      state.doubleNext = false;
    }

    state.score += earned;
    race3d.setFeverLevel(state.streak >= 5 ? 2 : state.streak >= 3 ? 1 : 0);
    race3d.triggerBurst(state.streak >= 5 ? 0xfbbf24 : 0x38bdf8, 46);
    sound.playCorrect(state.streak);

    const feverTag = state.streak >= 5 ? " 🔥 FEVER x2!" : state.streak >= 3 ? " ⚡ STREAK x1.5!" : "";
    showFeedback(
      "correct",
      `✅ CHÍNH XÁC +${earned} điểm!${feverTag}` + (q.explanation ? ` — ${q.explanation}` : "")
    );
  } else if (state.hasShield) {
    state.hasShield = false;
    race3d.setShield(false);
    race3d.triggerBurst(0x38bdf8, 30);
    sound.playShieldBlock();
    showFeedback(
      "chest",
      `🛡️ KHIÊN BẢO VỆ ĐÃ ĐỠ ĐÒN! Đáp án đúng: "${correctText}"` +
        (q.explanation ? ` — ${q.explanation}` : "")
    );
  } else {
    state.streak = 0;
    race3d.setFeverLevel(0);
    if (state.maxHearts < 90) state.hearts = Math.max(0, state.hearts - 1);
    race3d.triggerBurst(0xef4444, 32);
    race3d.triggerShake(0.6, 0.35);
    sound.playWrong();
    showFeedback(
      "wrong",
      `❌ SAI RỒI${state.maxHearts < 90 ? " (-1 tim)" : ""}! Đáp án đúng: "${correctText}"` +
        (q.explanation ? ` — ${q.explanation}` : "")
    );
  }

  updateHudStats();
  state.itemIndex++;

  state.nextTimeout = setTimeout(() => {
    launchNextItem();
  }, 2400);
}

function resolveMysteryChest() {
  sound.playChestOpen();
  race3d.triggerBurst(0xfbbf24, 54);

  const pool = [
    { text: "💰 TRÚNG KHO BÁU: +250 điểm thưởng!", apply: () => { state.score += 250; } },
    { text: "⚡ NĂNG LƯỢNG x2: Nhân đôi điểm cho câu hỏi tiếp theo!", apply: () => { state.doubleNext = true; } },
    {
      text: "🛡️ KHIÊN BẢO VỆ: Đỡ 1 lần chọn sai không mất tim!",
      apply: () => {
        state.hasShield = true;
        race3d.setShield(true);
      }
    }
  ];

  if (state.maxHearts < 90 && state.hearts < state.maxHearts) {
    pool.push({
      text: "💚 HỒI SINH: Phục hồi +1 Tim ngay lập tức!",
      apply: () => { state.hearts = Math.min(state.maxHearts, state.hearts + 1); }
    });
  }

  const pick = pool[Math.floor(Math.random() * pool.length)];
  pick.apply();
  updateHudStats();
  showFeedback("chest", `🎁 ${pick.text}`);
}

function launchFinishSequence() {
  state.phase = "finishing";
  hideFeedback();
  resetGestureLock();
  $("hud-q-counter").textContent = state.hearts <= 0 ? "HẾT TIM!" : "CHẶNG CUỐI!";
  $("hud-q-type").textContent = "🏁 VỀ ĐÍCH";
  $("hud-q-text").textContent = state.hearts <= 0 ? "Đang tổng kết kết quả chặng đua..." : "Tăng tốc lao qua vạch FINISH!";
  race3d.spawnFinishArch();
}

function finishQuizRace() {
  clearTimers();
  if (race3d) race3d.stop();

  const totalSec = Math.max(1, Math.round((performance.now() - state.raceStartMs) / 1000));
  const acc = state.totalQuestions > 0 ? state.correctCount / state.totalQuestions : 0;
  const deck = getSelectedDeck();

  sound.playVictory();
  addLeaderboardEntry(
    {
      name: state.playerName,
      score: state.score,
      correct: state.correctCount,
      total: state.totalQuestions,
      timeSec: totalSec,
      deckTitle: deck.title
    },
    "quiz"
  );
  renderLeaderboard();

  let rankTitle = "🌱 TÂN BINH ĐƯỜNG ĐUA";
  if (acc >= 0.9) rankTitle = "🔥 HUYỀN THOẠI ĐƯỜNG ĐUA AI";
  else if (acc >= 0.75) rankTitle = "⚡ SIÊU TAY ĐUA THÔNG THÁI";
  else if (acc >= 0.5) rankTitle = "🛡️ CHIẾN BINH TỐC ĐỘ";

  $("finish-trophy").textContent = state.hearts <= 0 && acc < 0.5 ? "⚡" : "🏆";
  $("finish-title").textContent = state.hearts <= 0 ? "HOÀN THÀNH THỬ THÁCH!" : "VỀ ĐÍCH XUẤT SẮC!";
  $("finish-rank").textContent = rankTitle;
  $("stat-score").textContent = `${state.score}`;
  $("stat-box-2").textContent = `${state.correctCount} / ${state.totalQuestions}`;
  $("stat-lbl-2").textContent = "Câu Chính Xác";
  $("stat-box-3").textContent = `${state.maxStreak}`;
  $("stat-lbl-3").textContent = "Chuỗi Streak Cao Nhất";
  $("stat-box-4").textContent = `${totalSec}s`;
  $("stat-lbl-4").textContent = "Thời Gian Hoàn Thành";

  $("finish-review-wrap").style.display = "block";
  $("finish-review-list").innerHTML = state.reviewLog
    .map(
      (r, idx) => `
      <div class="review-item ${r.isCorrect ? "" : "wrong"}">
        <div style="font-weight:800; color:#fff;">
          ${r.isCorrect ? "✅" : "❌"} Câu ${idx + 1}: ${escapeHtml(r.question)}
        </div>
        <div style="color:#94b3d4; margin-top:3px;">
          Bạn chọn: <b style="color:${r.isCorrect ? "#34d399" : "#f87171"};">${escapeHtml(r.chosen)}</b>
          ${!r.isCorrect ? ` • Đáp án đúng: <b style="color:#34d399;">${escapeHtml(r.correctText)}</b>` : ""}
        </div>
        ${r.explanation ? `<div style="color:#bae6fd; margin-top:3px; font-size:12px;">💡 ${escapeHtml(r.explanation)}</div>` : ""}
      </div>
    `
    )
    .join("");

  showScreen("finish");
}

function updateHudStats() {
  $("hud-score").textContent = String(state.score);
  if (state.maxHearts >= 90) {
    $("hud-hearts").textContent = "♾️ Vô hạn";
  } else {
    $("hud-hearts").textContent =
      "❤️".repeat(state.hearts) + "🖤".repeat(Math.max(0, state.maxHearts - state.hearts));
  }

  const pills = [];
  if (state.gameMode === "arcade") {
    if (state.arcadeTurboLeft > 0) pills.push(`<span class="power-pill fever">⚡ TURBO ${Math.ceil(state.arcadeTurboLeft)}s</span>`);
    if (state.arcadeMagnetLeft > 0) pills.push(`<span class="power-pill">🧲 NAM CHÂM ${Math.ceil(state.arcadeMagnetLeft)}s</span>`);
    if (state.hasShield) pills.push(`<span class="power-pill">🛡️ KHIÊN</span>`);
  } else {
    if (state.streak >= 5) pills.push(`<span class="power-pill fever">🔥 FEVER x2 (${state.streak})</span>`);
    else if (state.streak >= 3) pills.push(`<span class="power-pill">⚡ STREAK x1.5 (${state.streak})</span>`);
    if (state.hasShield) pills.push(`<span class="power-pill">🛡️ KHIÊN</span>`);
    if (state.doubleNext) pills.push(`<span class="power-pill fever">⚡ x2 CÂU TIẾP</span>`);
  }
  $("hud-powerups").innerHTML = pills.join("");
}

function showFeedback(kind, msg) {
  const el = $("hud-feedback");
  el.className = `feedback-banner show ${kind}`;
  el.textContent = msg;
}

function hideFeedback() {
  const el = $("hud-feedback");
  el.className = "feedback-banner";
  el.textContent = "";
}

function clearTimers() {
  clearInterval(state.timerInterval);
  clearTimeout(state.nextTimeout);
  clearTimeout(state.arcadeBannerTimer);
  state.timerInterval = null;
  state.nextTimeout = null;
  state.arcadeBannerTimer = null;
}

// ==================== WAYGROUND x GEMINI PROMPT STUDIO ====================
function initStudioUI() {
  const grid = $("type-selector-grid");
  grid.innerHTML = "";
  Object.values(QUESTION_TYPES).forEach((t) => {
    const el = document.createElement("div");
    el.className = "type-toggle on";
    el.dataset.type = t.id;
    el.title = t.desc;
    el.innerHTML = `<span>${t.icon}</span><span>${t.short}</span>`;
    el.addEventListener("click", () => {
      if (state.studioAutoMix) {
        state.studioAutoMix = false;
        $("chk-auto-mix").checked = false;
      }
      const idx = state.studioSelectedTypes.indexOf(t.id);
      if (idx >= 0) {
        if (state.studioSelectedTypes.length > 1) state.studioSelectedTypes.splice(idx, 1);
      } else {
        state.studioSelectedTypes.push(t.id);
      }
      syncStudioTypeToggles();
      refreshGeneratedPrompt();
    });
    grid.appendChild(el);
  });
  refreshGeneratedPrompt();
}

function syncStudioTypeToggles() {
  document.querySelectorAll("#type-selector-grid .type-toggle").forEach((el) => {
    const on = state.studioAutoMix || state.studioSelectedTypes.includes(el.dataset.type);
    el.classList.toggle("on", on);
  });
}

function refreshGeneratedPrompt() {
  const prompt = buildGeminiPrompt({
    topic: $("inp-studio-topic").value,
    hasFile: state.studioHasFile,
    count: parseInt($("inp-studio-count").value, 10) || 10,
    audience: $("sel-studio-audience").value,
    difficulty: $("sel-studio-diff").value,
    autoMix: state.studioAutoMix,
    selectedTypes: state.studioSelectedTypes
  });
  $("txt-generated-prompt").value = prompt;
}

function openStudio(focusPaste = false) {
  $("modal-studio").classList.add("open");
  refreshGeneratedPrompt();
  if (focusPaste) setTimeout(() => $("txt-paste-gemini").focus(), 100);
}

function closeStudio() {
  $("modal-studio").classList.remove("open");
}

function runAutoDetectParse() {
  const raw = $("txt-paste-gemini").value;
  const statusEl = $("parse-status");
  const deckBox = $("parsed-deck-box");

  try {
    const { deck, typeSummary } = parseGeminiOutput(raw);
    state.parsedDeck = deck;

    statusEl.className = "parse-status ok";
    statusEl.textContent = `✅ Đã tự động nhận diện thành công ${deck.questions.length} câu hỏi hợp lệ!`;

    $("inp-parsed-title").value = deck.title;
    $("parsed-type-summary").innerHTML = Object.entries(typeSummary)
      .map(([t, c]) => {
        const info = QUESTION_TYPES[t] || QUESTION_TYPES.mcq3;
        return `<span class="type-chip" style="border-color:${info.color};">${info.icon} ${info.label}: <b>${c}</b></span>`;
      })
      .join("");

    renderParsedPreviewList();
    deckBox.style.display = "flex";
    sound.playCorrect(2);
  } catch (err) {
    state.parsedDeck = null;
    statusEl.className = "parse-status err";
    statusEl.textContent = `⚠️ ${err.message}`;
    deckBox.style.display = "none";
  }
}

function renderParsedPreviewList() {
  const list = $("parsed-preview-list");
  if (!state.parsedDeck) return;
  list.innerHTML = "";
  state.parsedDeck.questions.forEach((q, idx) => {
    const info = QUESTION_TYPES[q.type] || QUESTION_TYPES.mcq3;
    const card = document.createElement("div");
    card.className = "parsed-q-card";
    card.innerHTML = `
      <div class="parsed-q-head">
        <span style="font-weight:800; color:${info.color};">${info.icon} Câu ${idx + 1} • ${info.short} (${q.options.length} cổng)</span>
        <button class="btn btn-sm btn-danger" style="padding:2px 7px; font-size:11px;">Xóa</button>
      </div>
      <div style="font-weight:700; color:#fff; margin-bottom:4px;">${escapeHtml(q.question)}</div>
      <div style="color:#94b3d4; font-size:12px;">
        ${q.options
          .map((o, oi) =>
            oi === q.correctIndex
              ? `<b style="color:#34d399;">[✓ ${escapeHtml(o)}]</b>`
              : `<span>[${escapeHtml(o)}]</span>`
          )
          .join(" &nbsp; ")}
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => {
      state.parsedDeck.questions.splice(idx, 1);
      renderParsedPreviewList();
    });
    list.appendChild(card);
  });
}

function commitParsedDeck(startImmediately) {
  if (!state.parsedDeck || state.parsedDeck.questions.length === 0) {
    showToast("Chưa có câu hỏi hợp lệ để lưu!");
    return;
  }
  state.parsedDeck.title = $("inp-parsed-title").value.trim() || state.parsedDeck.title;
  saveCustomDeck(state.parsedDeck);
  state.selectedDeckId = state.parsedDeck.id;
  setGameMode("quiz");
  renderDecks();
  closeStudio();
  showToast(`🎉 Đã lưu bộ "${state.parsedDeck.title}"!`);
  if (startImmediately) enterCalibration();
}

// ==================== EVENTS & KEYBOARD ====================
function wireEvents() {
  $("mode-btn-quiz").addEventListener("click", () => setGameMode("quiz"));
  $("mode-btn-arcade").addEventListener("click", () => setGameMode("arcade"));

  document.querySelectorAll(".diff-pill").forEach((btn) => {
    btn.addEventListener("click", () => setDifficulty(btn.dataset.diff, true));
  });

  $("btn-open-studio").addEventListener("click", () => openStudio(false));
  $("btn-quick-import").addEventListener("click", () => openStudio(true));
  $("btn-finish-studio").addEventListener("click", () => openStudio(false));
  $("btn-close-studio").addEventListener("click", closeStudio);
  $("modal-studio").addEventListener("click", (e) => {
    if (e.target === $("modal-studio")) closeStudio();
  });

  $("btn-goto-calibrate").addEventListener("click", enterCalibration);
  $("btn-back-lobby").addEventListener("click", () => {
    pose.stop();
    showScreen("lobby");
  });

  $("ctrl-mode-hands").addEventListener("click", () => setCalibrationControlMode("hands"));
  $("ctrl-mode-arms").addEventListener("click", () => setCalibrationControlMode("arms"));
  $("ctrl-mode-lean").addEventListener("click", () => setCalibrationControlMode("lean"));
  $("btn-recenter-lean").addEventListener("click", () => {
    pose.recenterLean();
    showToast("🎯 Đã đặt vị trí hiện tại làm tâm giữa!");
  });

  $("inp-sensitivity").addEventListener("input", () => {
    pose.setSensitivity(parseFloat($("inp-sensitivity").value));
  });

  $("btn-switch-cam").addEventListener("click", async () => {
    const ok = await pose.switchCamera();
    showToast(ok ? "Đã chuyển camera!" : "Chỉ phát hiện 1 camera trên máy.");
  });

  $("btn-toggle-cam-vis").addEventListener("click", () => {
    const hidden = pose.toggleHideCamera();
    $("btn-toggle-cam-vis").textContent = hidden ? "👁 Hiện cam" : "👁 Ẩn cam";
  });

  $("btn-pip-eye").addEventListener("click", () => {
    const hidden = pose.toggleHideCamera();
    $("btn-pip-eye").textContent = hidden ? "🙈" : "👁";
  });

  $("btn-swap-lr").addEventListener("click", () => {
    const swapped = pose.toggleSwapLR();
    showToast(swapped ? "Đã ĐẢO trái / phải!" : "Đã về hướng trái / phải chuẩn!");
  });

  $("btn-kbd-only").addEventListener("click", () => {
    state.keyboardOnly = true;
    pose.stop();
    startRace();
    showToast("⌨️ Đua bằng phím: 1-4 / A-W-D / ← ↑ → và Space hoặc Enter để lao qua cổng!");
  });

  $("btn-start-race").addEventListener("click", startRace);
  $("btn-dash-now").addEventListener("click", triggerQuizDashThrough);

  $("btn-mute-hud").addEventListener("click", () => {
    sound.setEnabled(!sound.enabled);
    $("btn-mute-hud").textContent = sound.enabled ? "🔊" : "🔇";
  });

  $("btn-exit-race").addEventListener("click", () => {
    clearTimers();
    if (race3d) {
      race3d.stopArcadeMode();
      race3d.stop();
    }
    pose.stop();
    showScreen("lobby");
  });

  $("btn-replay").addEventListener("click", () => {
    if (state.keyboardOnly) startRace();
    else enterCalibration();
  });

  $("btn-finish-lobby").addEventListener("click", () => {
    pose.stop();
    showScreen("lobby");
  });

  $("btn-clear-lb").addEventListener("click", () => {
    clearLeaderboard(state.gameMode);
    renderLeaderboard();
    showToast("Đã xóa bảng xếp hạng local.");
  });

  // Studio controls
  $("tab-mode-idea").addEventListener("click", () => {
    state.studioHasFile = false;
    $("tab-mode-idea").classList.add("active");
    $("tab-mode-file").classList.remove("active");
    $("file-tip-box").style.display = "none";
    $("lbl-studio-topic").textContent = "Ý tưởng / Chủ đề bộ câu hỏi bạn mong muốn";
    refreshGeneratedPrompt();
  });

  $("tab-mode-file").addEventListener("click", () => {
    state.studioHasFile = true;
    $("tab-mode-file").classList.add("active");
    $("tab-mode-idea").classList.remove("active");
    $("file-tip-box").style.display = "block";
    $("lbl-studio-topic").textContent = "Ghi chú thêm cho file tài liệu (không bắt buộc — VD: tập trung chương 2)";
    refreshGeneratedPrompt();
  });

  ["inp-studio-topic", "sel-studio-audience", "sel-studio-diff"].forEach((id) => {
    $(id).addEventListener("input", refreshGeneratedPrompt);
    $(id).addEventListener("change", refreshGeneratedPrompt);
  });

  $("inp-studio-count").addEventListener("input", () => {
    $("lbl-studio-count").textContent = $("inp-studio-count").value;
    refreshGeneratedPrompt();
  });

  $("chk-auto-mix").addEventListener("change", () => {
    state.studioAutoMix = $("chk-auto-mix").checked;
    syncStudioTypeToggles();
    refreshGeneratedPrompt();
  });

  $("btn-copy-prompt").addEventListener("click", async () => {
    await copyToClipboard($("txt-generated-prompt").value);
    showToast("📋 Đã copy Prompt chuẩn! Giờ hãy dán vào Gemini.");
  });

  $("btn-copy-open-gemini").addEventListener("click", async () => {
    await copyToClipboard($("txt-generated-prompt").value);
    showToast("🚀 Đã copy Prompt & đang mở Gemini!");
    window.open("https://gemini.google.com/app", "_blank", "noopener");
  });

  $("btn-load-sample-json").addEventListener("click", () => {
    $("txt-paste-gemini").value = SAMPLE_GEMINI_JSON;
    runAutoDetectParse();
  });

  $("btn-parse-gemini").addEventListener("click", runAutoDetectParse);

  $("btn-clear-paste").addEventListener("click", () => {
    $("txt-paste-gemini").value = "";
    $("parse-status").className = "parse-status";
    $("parsed-deck-box").style.display = "none";
    state.parsedDeck = null;
  });

  $("inp-upload-json").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      $("txt-paste-gemini").value = String(reader.result || "");
      runAutoDetectParse();
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  });

  $("btn-save-only").addEventListener("click", () => commitParsedDeck(false));
  $("btn-save-and-play").addEventListener("click", () => commitParsedDeck(true));

  window.addEventListener("keydown", (e) => {
    if (state.screen !== "race" || !race3d) return;
    if (state.phase !== "approaching" && state.phase !== "arcade") return;
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;

    const lanes = race3d.laneCount;
    const k = e.key.toLowerCase();

    if (k === "1") selectLane(0);
    else if (k === "2") selectLane(1);
    else if (k === "3" && lanes >= 3) selectLane(2);
    else if (k === "4" && lanes >= 4) selectLane(3);
    else if (k === "a" || k === "arrowleft") selectLane(Math.max(0, race3d.targetLane - 1));
    else if (k === "d" || k === "arrowright") selectLane(Math.min(lanes - 1, race3d.targetLane + 1));
    else if ((k === "w" || k === "arrowup") && lanes === 3) selectLane(1);
    else if ((k === " " || k === "enter") && state.phase === "approaching") {
      e.preventDefault();
      triggerQuizDashThrough();
    }
  });
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ==================== BOOT ====================
setGameMode("quiz");
setDifficulty("normal", true);
renderDecks();
renderLeaderboard();
initStudioUI();
wireEvents();
