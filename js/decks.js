// Built-in Quizizz/Blooket-inspired sample decks + localStorage persistence (Quiz & Free-Drive leaderboards)

export const QUESTION_TYPES = {
  mcq3: {
    id: "mcq3",
    label: "3 Cổng Cổ Điển",
    short: "3 Cổng",
    icon: "🏁",
    color: "#00e5ff",
    lanes: 3,
    defaultTime: 16,
    points: 100,
    desc: "Trắc nghiệm 3 đáp án A / B / C chuẩn Xe Đua Thông Thái"
  },
  mcq4: {
    id: "mcq4",
    label: "4 Cổng Siêu Tốc",
    short: "4 Cổng",
    icon: "⚡",
    color: "#8b5cf6",
    lanes: 4,
    defaultTime: 18,
    points: 130,
    desc: "Trắc nghiệm 4 đáp án A / B / C / D kiểu Quizizz & Blooket"
  },
  true_false: {
    id: "true_false",
    label: "Đúng / Sai Phản Xạ",
    short: "Đúng / Sai",
    icon: "⚖️",
    color: "#10b981",
    lanes: 2,
    defaultTime: 11,
    points: 90,
    desc: "2 làn lớn tốc độ cao — chọn nhanh Đúng hoặc Sai"
  },
  fill_choice: {
    id: "fill_choice",
    label: "Điền Khuyết Nhanh",
    short: "Điền Khuyết",
    icon: "🧩",
    color: "#38bdf8",
    lanes: 3,
    defaultTime: 15,
    points: 110,
    desc: "Hoàn thành chỗ trống _____ bằng mảnh ghép chính xác"
  },
  spot_error: {
    id: "spot_error",
    label: "Bắt Bug / Tìm Lỗi Sai",
    short: "Bắt Bug",
    icon: "🐞",
    color: "#f97316",
    lanes: 3,
    defaultTime: 18,
    points: 140,
    desc: "Phát hiện lỗi sai trong công thức, đoạn code hoặc phát biểu"
  },
  odd_one_out: {
    id: "odd_one_out",
    label: "Tìm Kẻ Khác Biệt",
    short: "Khác Biệt",
    icon: "🕵️",
    color: "#ec4899",
    lanes: 4,
    defaultTime: 15,
    points: 120,
    desc: "Chọn mục KHÔNG cùng nhóm với các phương án còn lại"
  },
  speed_blitz: {
    id: "speed_blitz",
    label: "Tăng Tốc 9 Giây",
    short: "Blitz 9s",
    icon: "🔥",
    color: "#f59e0b",
    lanes: 3,
    defaultTime: 9,
    points: 160,
    desc: "Câu hỏi cực ngắn, thời gian gấp, điểm thưởng x1.6!"
  },
  scenario: {
    id: "scenario",
    label: "Tình Huống Thực Tiễn",
    short: "Tình Huống",
    icon: "🧭",
    color: "#06b6d4",
    lanes: 3,
    defaultTime: 19,
    points: 120,
    desc: "Xử lý tình huống STEM, kỹ năng sống hoặc thực tế"
  },
  boss: {
    id: "boss",
    label: "TRÙM CUỐI BOSS x2",
    short: "BOSS x2",
    icon: "👑",
    color: "#ef4444",
    lanes: 4,
    defaultTime: 22,
    points: 250,
    desc: "Câu tổng hợp siêu khó cuối chặng — nhân đôi điểm thưởng!"
  }
};

export const BUILTIN_DECKS = [
  {
    id: "stem-ai-robotics-cyan",
    title: "Khám Phá AI, Robotics & Hồi Sinh Xanh",
    subtitle: "Đủ 8 dạng câu hỏi tự nhận diện • Công nghệ, Robotics & Bảo vệ môi trường",
    category: "STEM & AI",
    badge: "MẶC ĐỊNH",
    enableChests: true,
    questions: [
      {
        type: "mcq3",
        question: "Công nghệ giúp máy tính nhận diện cử chỉ tay và cơ thể qua camera thuộc nhánh nào của AI?",
        options: ["Thị giác máy tính (CV)", "Xử lý âm thanh", "Lưu trữ đám mây"],
        correctIndex: 0,
        explanation: "Computer Vision (Thị giác máy tính) giúp máy tính phân tích hình ảnh và video từ webcam theo thời gian thực."
      },
      {
        type: "true_false",
        question: "Mô hình nhận diện khung xương (Pose) có thể chạy trực tiếp ngay trên trình duyệt mà không cần gửi video lên máy chủ.",
        options: ["ĐÚNG", "SAI"],
        correctIndex: 0,
        explanation: "WebAssembly và WebGL cho phép chạy model AI trực tiếp trên máy người dùng, vừa nhanh vừa bảo mật!"
      },
      {
        type: "fill_choice",
        question: "Trong lập trình robot tự hành, cảm biến _____ giúp đo khoảng cách tới vật cản bằng sóng âm tần số cao.",
        options: ["Siêu âm (Ultrasonic)", "Nhiệt độ (DHT11)", "Quang trở (LDR)"],
        correctIndex: 0,
        explanation: "Cảm biến siêu âm phát xung âm thanh và tính khoảng cách dựa trên thời gian sóng phản hồi."
      },
      {
        type: "mcq4",
        question: "Trong bộ điều khiển PID giúp robot bám đường mượt mà, chữ 'D' viết tắt của thành phần nào?",
        options: ["Distance (Khoảng cách)", "Derivative (Vi phân)", "Digital (Số hóa)", "Drive (Truyền động)"],
        correctIndex: 1,
        explanation: "PID gồm Proportional (Tỉ lệ), Integral (Tích phân) và Derivative (Vi phân giúp giảm vọt lố)."
      },
      {
        type: "speed_blitz",
        question: "⚡ NHANH! 1 Byte bằng bao nhiêu Bit?",
        options: ["4 bit", "8 bit", "16 bit"],
        correctIndex: 1,
        explanation: "1 Byte = 8 Bit — đơn vị dữ liệu cơ bản trong máy tính!"
      },
      {
        type: "spot_error",
        question: "Bắt lỗi sai trong đoạn lệnh Python tính vận tốc:  v = s * t  (s: quãng đường, t: thời gian)",
        options: ["Phải là v = s / t", "Phải là v = t / s", "Thiếu dấu chấm phẩy ;"],
        correctIndex: 0,
        explanation: "Vận tốc bằng quãng đường chia cho thời gian (v = s / t), Python không bắt buộc dấu chấm phẩy."
      },
      {
        type: "odd_one_out",
        question: "Tìm 'kẻ khác biệt': Thành phần nào KHÔNG phải là cảm biến (Sensor) đầu vào?",
        options: ["Cảm biến LiDAR", "Camera RGB", "Động cơ Servo", "Cảm biến gia tốc IMU"],
        correctIndex: 2,
        explanation: "Động cơ Servo là cơ cấu chấp hành (Actuator — đầu ra), không phải cảm biến đầu vào."
      },
      {
        type: "scenario",
        question: "Khi robot bị trượt bánh lúc leo dốc mang vật liệu, giải pháp kỹ thuật hiệu quả nhất là gì?",
        options: ["Tăng tối đa tốc độ động cơ", "Tăng ma sát bánh xe & hạ thấp trọng tâm", "Tháo bớt khung bảo vệ pin"],
        correctIndex: 1,
        explanation: "Tăng độ bám (bánh cao su) và hạ thấp trọng tâm giúp tăng lực kéo và tránh lật xe."
      },
      {
        type: "boss",
        question: "👑 BOSS CUỐI: Để tìm đường đi ngắn nhất cho Drone cứu hộ vượt nhiều điểm có trọng số khác nhau trên bản đồ lưới, thuật toán nào chuẩn nhất?",
        options: ["Bubble Sort", "A* (A-Star) / Dijkstra", "Linear Regression", "Binary Search"],
        correctIndex: 1,
        explanation: "A* và Dijkstra là các thuật toán tìm đường đi ngắn nhất tối ưu trên đồ thị có trọng số!"
      }
    ]
  },
  {
    id: "khoa-hoc-xe-dua-thong-thai",
    title: "Khoa Học & Đời Sống (Chuẩn Video Mẫu)",
    subtitle: "10 câu trắc nghiệm 3 cổng + Đúng/Sai lấy cảm hứng trực tiếp từ Xe Đua Thông Thái",
    category: "Khoa học & Kỹ năng",
    badge: "VIDEO DEMO",
    enableChests: true,
    questions: [
      {
        type: "mcq3",
        question: "Khi đun nước muối đến lúc nước bay hơi hết, chất nào còn lại trong cốc?",
        options: ["Muối", "Nước", "Dung dịch muối"],
        correctIndex: 0,
        explanation: "Nước bay hơi thành khí, còn muối (chất rắn tan) sẽ kết tinh ở lại dưới đáy cốc."
      },
      {
        type: "mcq3",
        question: "Việc nào giúp bổ sung cả mùn và chất khoáng cho đất trồng?",
        options: ["Bón phân hóa học", "Làm hệ thống tưới", "Bón phân hữu cơ kết hợp phân khoáng"],
        correctIndex: 2,
        explanation: "Phân hữu cơ bổ sung mùn giúp đất tơi xốp, còn phân khoáng bổ sung các nguyên tố dinh dưỡng thiết yếu."
      },
      {
        type: "mcq3",
        question: "Vùng biển Việt Nam có khoảng bao nhiêu đảo lớn nhỏ?",
        options: ["Hàng nghìn đảo", "Hàng chục đảo", "Hàng trăm đảo"],
        correctIndex: 0,
        explanation: "Vùng biển Việt Nam có hơn 3.000 hòn đảo lớn nhỏ cùng hai quần đảo Hoàng Sa và Trường Sa."
      },
      {
        type: "mcq3",
        question: "Theo truyền thuyết, bánh chưng và bánh giầy được Lang Liêu làm ra để dâng cúng ai?",
        options: ["Thần Núi và Thần Biển", "Vua Hùng", "Tiên Tổ, Trời và Đất"],
        correctIndex: 2,
        explanation: "Bánh chưng vuông tượng trưng cho Đất, bánh giầy tròn tượng trưng cho Trời, dùng dâng cúng Tiên Tổ và Trời Đất."
      },
      {
        type: "mcq3",
        question: "Khuấy đều hỗn hợp nào sau đây sẽ thu được một dung dịch đồng nhất?",
        options: ["Cát và nước", "Dầu ăn và nước", "Giấm ăn và nước"],
        correctIndex: 2,
        explanation: "Giấm ăn tan hoàn toàn trong nước tạo thành dung dịch đồng nhất; cát lắng xuống còn dầu ăn nổi lên."
      },
      {
        type: "scenario",
        question: "Nếu thấy một bạn chê trang phục truyền thống của một dân tộc khác, em nên nói gì?",
        options: ["Hùa theo để trêu bạn", "Im lặng bỏ đi không quan tâm", "Nhắc bạn nên tôn trọng nét đẹp văn hóa mỗi dân tộc"],
        correctIndex: 2,
        explanation: "Mỗi dân tộc đều có bản sắc văn hóa đáng trân trọng; góp ý nhẹ nhàng giúp mọi người hiểu và tôn trọng nhau."
      },
      {
        type: "scenario",
        question: "Khi thấy một bạn bị phân biệt đối xử trong lớp, em nên làm gì?",
        options: ["Làm ngơ để tránh phiền phức", "Bênh vực bạn và báo cho thầy cô hỗ trợ", "Cười đùa cho vui"],
        correctIndex: 1,
        explanation: "Bảo vệ bạn và nhờ thầy cô can thiệp giúp xây dựng môi trường học đường an toàn, công bằng."
      },
      {
        type: "true_false",
        question: "Đun nóng một ít đất trong ống nghiệm thấy có các giọt nước đọng trên thành ống nghiệm — chứng tỏ trong đất có chứa nước.",
        options: ["ĐÚNG", "SAI"],
        correctIndex: 0,
        explanation: "Hơi nước trong đất bốc lên gặp thành ống nghiệm mát hơn sẽ ngưng tụ thành các giọt nước nhỏ."
      },
      {
        type: "speed_blitz",
        question: "⚡ NHANH! Hành tinh nào được mệnh danh là Hành tinh Đỏ?",
        options: ["Sao Kim", "Sao Hỏa", "Sao Mộc"],
        correctIndex: 1,
        explanation: "Bề mặt Sao Hỏa giàu oxit sắt (gỉ sắt) nên có màu đỏ cam đặc trưng!"
      },
      {
        type: "boss",
        question: "👑 BOSS CUỐI: Khí nào chiếm tỉ lệ thể tích lớn nhất (khoảng 78%) trong không khí Trái Đất?",
        options: ["Khí Oxi (O₂)", "Khí Nitơ (N₂)", "Khí Cacbonic (CO₂)", "Khí Hiđrô (H₂)"],
        correctIndex: 1,
        explanation: "Không khí gồm khoảng 78% Nitơ, 21% Oxi và 1% các khí khác!"
      }
    ]
  },
  {
    id: "blooket-blitz-challenge",
    title: "Thử Thách Blooket Siêu Tốc (Tư Duy & Logic)",
    subtitle: "Trải nghiệm tốc độ cao với Đúng/Sai, 4 cổng, Tìm kẻ khác biệt & Boss!",
    category: "Tư duy & Đố vui",
    badge: "BLOOKET MODE",
    enableChests: true,
    questions: [
      {
        type: "true_false",
        question: "Âm thanh truyền đi trong nước NHANH HƠN so với truyền trong không khí.",
        options: ["ĐÚNG", "SAI"],
        correctIndex: 0,
        explanation: "Trong nước âm thanh truyền khoảng 1.480 m/s, nhanh gấp hơn 4 lần trong không khí (~343 m/s)!"
      },
      {
        type: "speed_blitz",
        question: "⚡ NHANH! 15 × 6 bằng bao nhiêu?",
        options: ["80", "90", "96"],
        correctIndex: 1,
        explanation: "15 × 6 = 90!"
      },
      {
        type: "odd_one_out",
        question: "Tìm mục KHÔNG cùng nhóm với các mục còn lại:",
        options: ["Python", "JavaScript", "HTML", "C++"],
        correctIndex: 2,
        explanation: "HTML là ngôn ngữ đánh dấu (Markup Language), còn Python, JS, C++ là ngôn ngữ lập trình."
      },
      {
        type: "fill_choice",
        question: "Dãy số Fibonacci: 1, 1, 2, 3, 5, 8, 13, _____",
        options: ["19", "21", "24"],
        correctIndex: 1,
        explanation: "Mỗi số bằng tổng 2 số đứng ngay trước nó: 8 + 13 = 21."
      },
      {
        type: "mcq4",
        question: "Trong thiết kế web, định dạng màu HEX '#00F0FF' hiển thị màu gì?",
        options: ["Đỏ rực", "Vàng chanh", "Xanh Cyan Thanh Hỏa", "Tím đậm"],
        correctIndex: 2,
        explanation: "R=00, G=F0, B=FF kết hợp tạo nên sắc xanh Cyan cực sáng!"
      },
      {
        type: "spot_error",
        question: "Phát biểu nào sau đây BỊ SAI về năng lượng tái tạo?",
        options: ["Điện mặt trời là năng lượng tái tạo", "Than đá là năng lượng tái tạo", "Điện gió là năng lượng tái tạo"],
        correctIndex: 1,
        explanation: "Than đá là nhiên liệu hóa thạch KHÔNG tái tạo, mất hàng triệu năm để hình thành."
      },
      {
        type: "boss",
        question: "👑 BOSS CUỐI: Một con robot chạy 3m về phía Bắc, rồi 4m về phía Đông. Khoảng cách đường chim bay từ điểm xuất phát đến robot là bao nhiêu?",
        options: ["5 mét", "6 mét", "7 mét", "4.5 mét"],
        correctIndex: 0,
        explanation: "Theo định lý Pythagoras: √(3² + 4²) = √25 = 5 mét!"
      }
    ]
  }
];

const CUSTOM_DECKS_KEY = "cyanrace_custom_decks_v1";
const LEADERBOARD_QUIZ_KEY = "cyanrace_lb_quiz_v1";
const LEADERBOARD_ARCADE_KEY = "cyanrace_lb_arcade_v1";

export function loadCustomDecks() {
  try {
    const raw = localStorage.getItem(CUSTOM_DECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomDeck(deck) {
  const existing = loadCustomDecks().filter((d) => d.id !== deck.id);
  existing.unshift(deck);
  localStorage.setItem(CUSTOM_DECKS_KEY, JSON.stringify(existing.slice(0, 30)));
}

export function deleteCustomDeck(id) {
  const existing = loadCustomDecks().filter((d) => d.id !== id);
  localStorage.setItem(CUSTOM_DECKS_KEY, JSON.stringify(existing));
}

export function getAllDecks() {
  return [...loadCustomDecks(), ...BUILTIN_DECKS];
}

export function loadLeaderboard(mode = "quiz") {
  const key = mode === "arcade" ? LEADERBOARD_ARCADE_KEY : LEADERBOARD_QUIZ_KEY;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addLeaderboardEntry(entry, mode = "quiz") {
  const key = mode === "arcade" ? LEADERBOARD_ARCADE_KEY : LEADERBOARD_QUIZ_KEY;
  const list = loadLeaderboard(mode);
  list.push({
    ...entry,
    date: new Date().toLocaleDateString("vi-VN")
  });
  list.sort((a, b) => b.score - a.score || (a.timeSec || 0) - (b.timeSec || 0));
  const top = list.slice(0, 15);
  localStorage.setItem(key, JSON.stringify(top));
  return top;
}

export function clearLeaderboard(mode = "quiz") {
  const key = mode === "arcade" ? LEADERBOARD_ARCADE_KEY : LEADERBOARD_QUIZ_KEY;
  localStorage.removeItem(key);
}
