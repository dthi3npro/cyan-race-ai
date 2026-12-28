// Wayground-style Prompt Studio (for user's own Gemini) + Smart Auto-Detect Question Parser

import { QUESTION_TYPES } from "./decks.js?v=11";

export function buildGeminiPrompt(config) {
  const {
    topic = "",
    hasFile = false,
    count = 10,
    audience = "Học sinh phổ thông / STEM",
    difficulty = "Tăng dần từ dễ đến khó",
    autoMix = true,
    selectedTypes = ["mcq3", "true_false", "mcq4", "fill_choice", "speed_blitz", "boss"],
    language = "Tiếng Việt"
  } = config;

  const activeTypes = autoMix
    ? Object.keys(QUESTION_TYPES)
    : selectedTypes.length > 0
    ? selectedTypes
    : ["mcq3"];

  const typeDescriptions = activeTypes
    .map((id) => {
      const t = QUESTION_TYPES[id];
      if (!t) return "";
      const optRule =
        t.lanes === 2
          ? `CHÍNH XÁC 2 đáp án ["ĐÚNG", "SAI"]`
          : t.lanes === 4
          ? `CHÍNH XÁC 4 đáp án (A, B, C, D)`
          : `CHÍNH XÁC 3 đáp án (A, B, C)`;
      return `- "${t.id}" (${t.label}): ${t.desc}. Yêu cầu: ${optRule}.`;
    })
    .filter(Boolean)
    .join("\n");

  const sourceBlock = hasFile
    ? `NGUỒN DỮ LIỆU CHÍNH:
Hãy đọc kỹ FILE TÀI LIỆU / ẢNH / PDF / SLIDE mà tôi đính kèm ngay trong tin nhắn này.${
        topic.trim() ? `\nĐồng thời kết hợp trọng tâm / ý tưởng bổ sung của tôi: "${topic.trim()}".` : ""
      }
Tất cả kiến thức, số liệu, khái niệm phải bám sát nội dung tài liệu (không bịa đặt sai sự thật).`
    : `CHỦ ĐỀ / Ý TƯỞNG MONG MUỐN:
"${topic.trim() || "Khoa học tự nhiên, AI & Robotics thú vị cho học sinh"}"`;

  const mixInstruction = autoMix
    ? `Hãy TỰ ĐỘNG PHÂN BỔ THÔNG MINH nhiều dạng câu hỏi khác nhau từ danh sách bên dưới sao cho cuốn hút như game Quizizz / Blooket (nên mở đầu bằng câu dễ, xen kẽ Đúng/Sai tốc độ, 3 cổng, 4 cổng, điền khuyết, tìm lỗi sai hoặc tìm kẻ khác biệt, và kết thúc bằng 1 câu "boss" tổng hợp cực chất!).`
    : `CHỈ sử dụng các dạng câu hỏi trong danh sách sau và phân bổ đều, hợp lý:`;

  return `Bạn là chuyên gia thiết kế bộ câu hỏi giáo dục tương tác theo phong cách Wayground / Quizizz / Blooket cho game đua xe 3D điều khiển bằng cử chỉ cơ thể "Cyan Race — Xe Đua Thông Thái AI".

${sourceBlock}

THÔNG SỐ BỘ CÂU HỎI:
- Số lượng câu hỏi: Đúng ${count} câu
- Đối tượng người chơi: ${audience}
- Độ khó: ${difficulty}
- Ngôn ngữ: ${language}

CÁC DẠNG CÂU HỎI HỖ TRỢ (hệ thống game sẽ tự động nhận diện trường "type"):
${mixInstruction}
${typeDescriptions}

QUY TẮC QUAN TRỌNG ĐỂ CHƠI MƯỢT TRÊN MÀN HÌNH LỚN (TV / MÁY CHIẾU):
1. Mỗi câu hỏi ngắn gọn, rõ ràng (tối đa ~140 ký tự) để người chơi đọc nhanh trong vài giây.
2. Mỗi đáp án trong mảng "options" thật súc tích (tối đa ~42 ký tự) để hiển thị đẹp trên cổng đua 3D.
3. KHÔNG ghi sẵn "A.", "B.", "C.", "D." ở đầu mỗi đáp án (game tự gắn nhãn).
4. "correctIndex" là chỉ số bắt đầu từ 0 (0 = đáp án đầu tiên, 1 = đáp án thứ hai...).
5. "explanation" là 1 câu giải thích ngắn gọn (15–30 từ) giúp học sinh hiểu ngay sau khi qua cổng.
6. CHỈ TRẢ VỀ DUY NHẤT 1 KHỐI MÃ JSON HỢP LỆ (nằm trong \`\`\`json ... \`\`\`), không thêm bình luận thừa bên ngoài.

CẤU TRÚC JSON BẮT BUỘC:
\`\`\`json
{
  "title": "Tên bộ câu hỏi thật hấp dẫn",
  "subtitle": "Mô tả ngắn 1 dòng về bộ câu hỏi",
  "category": "Tên môn học hoặc chủ đề",
  "enableChests": true,
  "questions": [
    {
      "type": "mcq3",
      "question": "Nội dung câu hỏi ngắn gọn?",
      "options": ["Đáp án 1", "Đáp án 2", "Đáp án 3"],
      "correctIndex": 0,
      "explanation": "Giải thích ngắn gọn vì sao đáp án này đúng."
    }
  ]
}
\`\`\``;
}

// Clean & normalize LLM output and auto-detect question types!
export function parseGeminiOutput(rawText) {
  const text = String(rawText || "").trim();
  if (!text) {
    throw new Error("Chưa có nội dung. Hãy dán kết quả JSON từ Gemini vào ô này!");
  }

  let data = tryExtractJson(text);
  if (!data) {
    // Fallback: try parsing structured plain-text Q&A (Câu 1: ... A. ... B. ... Đáp án: ...)
    data = tryParsePlainTextQuiz(text);
  }
  if (!data) {
    throw new Error(
      "Không nhận diện được định dạng JSON hoặc danh sách câu hỏi. Hãy copy nguyên khối ```json ... ``` từ Gemini và dán lại nhé!"
    );
  }

  const rawQuestions = Array.isArray(data)
    ? data
    : Array.isArray(data.questions)
    ? data.questions
    : Array.isArray(data.items)
    ? data.items
    : Array.isArray(data.quiz)
    ? data.quiz
    : null;

  if (!rawQuestions || rawQuestions.length === 0) {
    throw new Error("JSON hợp lệ nhưng không tìm thấy mảng 'questions' nào có câu hỏi!");
  }

  const normalizedQuestions = rawQuestions
    .map((q, idx) => normalizeQuestion(q, idx, rawQuestions.length))
    .filter(Boolean);

  if (normalizedQuestions.length === 0) {
    throw new Error("Các câu hỏi không đủ đáp án hợp lệ (cần ít nhất 2 đáp án mỗi câu).");
  }

  // Count auto-detected types
  const typeSummary = {};
  for (const q of normalizedQuestions) {
    typeSummary[q.type] = (typeSummary[q.type] || 0) + 1;
  }

  const deck = {
    id: "ai-" + Date.now(),
    title: (data.title || data.name || "Bộ Câu Hỏi AI Mới").trim(),
    subtitle:
      (data.subtitle || data.description || `${normalizedQuestions.length} câu hỏi tạo từ Gemini AI`).trim(),
    category: (data.category || "Gemini AI").trim(),
    badge: "AI TẠO",
    isCustom: true,
    enableChests: data.enableChests !== false,
    questions: normalizedQuestions
  };

  return { deck, typeSummary };
}

function tryExtractJson(text) {
  const candidates = [];

  // 1. Code fence ```json ... ``` or ``` ... ```
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m;
  while ((m = fenceRegex.exec(text)) !== null) {
    candidates.push(m[1].trim());
  }

  // 2. Outermost { ... }
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }

  // 3. Outermost [ ... ]
  const firstBracket = text.indexOf("[");
  const lastBracket = text.lastIndexOf("]");
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidates.push(text.slice(firstBracket, lastBracket + 1));
  }

  // 4. Whole text
  candidates.push(text);

  for (const raw of candidates) {
    const cleaned = repairJsonString(raw);
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function repairJsonString(s) {
  return s
    .replace(/[\u201C\u201D]/g, '"') // smart double quotes
    .replace(/,\s*([}\]])/g, "$1") // trailing commas
    .replace(/^\uFEFF/, "")
    .trim();
}

function normalizeQuestion(raw, idx, total) {
  if (!raw || typeof raw !== "object") return null;

  const questionText = String(raw.question || raw.q || raw.prompt || raw.text || "").trim();
  if (!questionText) return null;

  let options = raw.options || raw.choices || raw.answers || [];
  if (typeof options === "object" && !Array.isArray(options)) {
    options = Object.values(options);
  }
  options = options
    .map((o) =>
      String(o || "")
        .replace(/^[A-Da-d][\.\)\:\-]\s+/, "")
        .trim()
    )
    .filter(Boolean);

  // Support True/False shorthand if options omitted
  if (options.length === 0 && (raw.type === "true_false" || typeof raw.answer === "boolean")) {
    options = ["ĐÚNG", "SAI"];
  }

  if (options.length < 2) return null;
  if (options.length > 4) options = options.slice(0, 4);

  // Resolve correctIndex from index, letter ("A"/"B"/"C"/"D"), boolean, or text match
  let correctIndex = 0;
  const rawAns =
    raw.correctIndex !== undefined
      ? raw.correctIndex
      : raw.correct_index !== undefined
      ? raw.correct_index
      : raw.correct !== undefined
      ? raw.correct
      : raw.answer;

  if (typeof rawAns === "number" && Number.isFinite(rawAns)) {
    correctIndex = rawAns;
  } else if (typeof rawAns === "boolean") {
    correctIndex = rawAns ? 0 : 1;
  } else if (typeof rawAns === "string") {
    const a = rawAns.trim().toUpperCase();
    const letterMap = { A: 0, B: 1, C: 2, D: 3 };
    if (a in letterMap) {
      correctIndex = letterMap[a];
    } else if (/^\d+$/.test(a)) {
      correctIndex = parseInt(a, 10);
    } else if (a === "TRUE" || a === "ĐÚNG" || a === "DUNG") {
      correctIndex = options.findIndex((o) => /đúng|true/i.test(o));
      if (correctIndex < 0) correctIndex = 0;
    } else if (a === "FALSE" || a === "SAI") {
      correctIndex = options.findIndex((o) => /sai|false/i.test(o));
      if (correctIndex < 0) correctIndex = 1;
    } else {
      const found = options.findIndex((o) => o.toLowerCase() === rawAns.trim().toLowerCase());
      correctIndex = found >= 0 ? found : 0;
    }
  }
  correctIndex = Math.max(0, Math.min(options.length - 1, correctIndex));

  // Smart Auto-Detection of Question Type!
  let type = String(raw.type || "").toLowerCase().trim();
  const qLower = questionText.toLowerCase();

  if (!QUESTION_TYPES[type]) {
    if (options.length === 2) {
      type = "true_false";
    } else if (/boss|trùm cuối/i.test(questionText) || (raw.isBoss === true && idx === total - 1)) {
      type = "boss";
    } else if (/_{2,}|\.{4,}|điền vào chỗ trống|khuyết/.test(qLower)) {
      type = "fill_choice";
    } else if (/lỗi sai|bắt bug|bị sai|không đúng|sai ở đâu|bug/.test(qLower)) {
      type = "spot_error";
    } else if (/khác biệt|không cùng nhóm|ngoại lệ|odd one out/.test(qLower)) {
      type = "odd_one_out";
    } else if (/nhanh!|siêu tốc|blitz/.test(qLower)) {
      type = "speed_blitz";
    } else if (/tình huống|em nên|bạn nên|nếu thấy|giải pháp/.test(qLower)) {
      type = "scenario";
    } else if (options.length === 4) {
      type = "mcq4";
    } else {
      type = "mcq3";
    }
  }

  // Ensure lane count matches option count cleanly
  if (options.length === 2) type = "true_false";
  if (type === "true_false" && options.length > 2) type = options.length === 4 ? "mcq4" : "mcq3";
  if (type === "mcq4" && options.length === 3) type = "mcq3";
  if (type === "mcq3" && options.length === 4) type = "mcq4";

  return {
    type,
    question: questionText,
    options,
    correctIndex,
    explanation: String(raw.explanation || raw.explain || raw.note || "").trim(),
    timeLimit: Number(raw.timeLimit) > 4 ? Number(raw.timeLimit) : undefined
  };
}

// Fallback plain-text quiz parser (if user pastes standard Q&A text instead of JSON)
function tryParsePlainTextQuiz(text) {
  const blocks = text.split(/\n(?=(?:Câu|Question|Q)?\s*\d+[\.\:\)])/i).filter((b) => b.trim().length > 10);
  const questions = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 3) continue;

    const qLine = lines[0].replace(/^(?:Câu|Question|Q)?\s*\d+[\.\:\)]\s*/i, "").trim();
    const options = [];
    let correct = 0;
    let explanation = "";

    for (let i = 1; i < lines.length; i++) {
      const l = lines[i];
      const optMatch = l.match(/^([A-Da-d])[\.\)\:]\s+(.+)$/);
      const ansMatch = l.match(/^(?:Đáp án|Answer|Đúng)[\:\s]+([A-Da-d]|Đúng|Sai|\d+)/i);
      const expMatch = l.match(/^(?:Giải thích|Explanation)[\:\s]+(.+)$/i);
      if (optMatch) {
        let val = optMatch[2].trim();
        if (/\*$|✓|✔/.test(val)) {
          correct = options.length;
          val = val.replace(/[\*✓✔]+$/, "").trim();
        }
        options.push(val);
      } else if (ansMatch) {
        correct = ansMatch[1];
      } else if (expMatch) {
        explanation = expMatch[1].trim();
      }
    }

    if (qLine && options.length >= 2) {
      questions.push({ question: qLine, options, correctIndex: correct, explanation });
    }
  }

  return questions.length > 0 ? { title: "Bộ Câu Hỏi Nhận Diện Tự Động", questions } : null;
}

export const SAMPLE_GEMINI_JSON = `{
  "title": "Khám Phá AI & Năng Lượng Xanh (Mẫu Gemini)",
  "subtitle": "Tự động phân bổ 6 dạng câu hỏi kiểu Quizizz & Blooket",
  "category": "STEM & AI",
  "enableChests": true,
  "questions": [
    {
      "type": "mcq3",
      "question": "Công nghệ giúp máy tính nhận diện cử chỉ tay qua webcam thuộc nhánh nào của AI?",
      "options": ["Thị giác máy tính (CV)", "Xử lý âm thanh", "Cơ sở dữ liệu"],
      "correctIndex": 0,
      "explanation": "Computer Vision (Thị giác máy tính) giúp máy tính hiểu hình ảnh và video từ camera."
    },
    {
      "type": "true_false",
      "question": "Pin mặt trời chuyển hóa trực tiếp quang năng (ánh sáng) thành điện năng.",
      "options": ["ĐÚNG", "SAI"],
      "correctIndex": 0,
      "explanation": "Tế bào quang điện hấp thụ photon ánh sáng để tạo ra dòng điện một chiều."
    },
    {
      "type": "fill_choice",
      "question": "Trong AI tạo sinh, câu lệnh hướng dẫn mô hình tạo nội dung gọi là _____.",
      "options": ["Prompt", "Compiler", "Router"],
      "correctIndex": 0,
      "explanation": "Prompt là đầu vào văn bản/tài liệu hướng dẫn AI tạo kết quả đúng mong muốn."
    },
    {
      "type": "mcq4",
      "question": "Nguồn năng lượng nào sau đây thân thiện môi trường và tái tạo liên tục?",
      "options": ["Than đá", "Dầu mỏ", "Điện gió", "Khí đốt tự nhiên"],
      "correctIndex": 2,
      "explanation": "Điện gió khai thác động năng gió tự nhiên, không phát thải CO₂ khi vận hành."
    },
    {
      "type": "odd_one_out",
      "question": "Tìm mục KHÔNG cùng nhóm với các công cụ AI còn lại:",
      "options": ["Gemini", "ChatGPT", "Claude", "Microsoft Paint"],
      "correctIndex": 3,
      "explanation": "Gemini, ChatGPT và Claude là các mô hình AI hội thoại lớn, còn Paint là phần mềm vẽ cơ bản."
    },
    {
      "type": "boss",
      "question": "👑 BOSS CUỐI: Khi huấn luyện AI nhận diện cháy rừng từ ảnh Drone, bước nào giúp model ít báo động giả nhất?",
      "options": ["Chỉ dùng 5 bức ảnh", "Dữ liệu đa dạng gồm cả khói, mây, hoàng hôn", "Xóa hết ảnh ban đêm", "Giảm độ phân giải xuống 8x8"],
      "correctIndex": 1,
      "explanation": "Dữ liệu huấn luyện đa dạng (có cả các mẫu dễ gây nhầm như mây/hoàng hôn) giúp AI phân biệt cực chuẩn!"
    }
  ]
}`;
