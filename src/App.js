import React, { useEffect, useMemo, useRef, useState } from "react";

/**
 * Poker Voice App (Korean) — Web MVP
 * - Uses the browser Web Speech API for on-device speech recognition (works best in Chrome/Edge).
 * - Language: Korean (ko-KR) but recognizes common English poker terms (UTG, BTN, BB, etc.).
 * - Wake words: "액션", "내 액션", "내 액션은" (configurable).
 * - Parses intents like FOLD, CALL, RAISE with amounts (BB/won), positions, and stack sizes.
 * - Clean UI with Tailwind; no external state mgmt needed.
 *
 * Notes:
 * - On iOS Safari, Web Speech API is limited; this MVP targets desktop Chrome for quick testing.
 * - For a production mobile app, consider React Native with on-device ASR (Vosk/Whisper.cpp).
 */

// --------------------- Utilities ---------------------
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

function toNumberSafe(s) {
  // Convert Korean numerals and words like "비비", "bb" into a number when possible.
  if (!s) return null;
  const normalized = s
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/비비/g, "bb")
    .replace(/빕/g, "bb")
    .replace(/비/gi, "bb");

  const hanDigits = { 일:1, 이:2, 삼:3, 사:4, 오:5, 육:6, 칠:7, 팔:8, 구:9, 영:0, 공:0 };
  if (/^[일이삼사오육칠팔구영공]+$/.test(s)) {
    let sum = 0;
    for (const ch of s) sum = sum * 10 + (hanDigits[ch] ?? 0);
    return sum;
  }
  const m = normalized.match(/([0-9]+(?:\.[0-9]+)?)/);
  return m ? parseFloat(m[1]) : null;
}

function extractNumber(text, unitRegexes) {
  for (const r of unitRegexes) {
    const m = text.match(r);
    if (m) return toNumberSafe(m[1] ?? m[0]);
  }
  return null;
}

// Basic position map
const POSITIONS = [
  "utg", "utg1", "utg2", "lj", "hj", "co", "btn", "sb", "bb"
];

const KOREAN_TO_POSITION = {
  "언더": "utg",
  "언더더건": "utg",
  "얼리": "utg",
  "유티지": "utg",
  "유티지원": "utg1",
  "유티지투": "utg2",
  "엘제이": "lj",
  "하이잭": "hj",
  "컷오프": "co",
  "버튼": "btn",
  "스몰": "sb",
  "빅": "bb",
};

function normalizePositionToken(tok=""){
  const t = tok.toLowerCase();
  if (POSITIONS.includes(t)) return t;
  return KOREAN_TO_POSITION[t] || null;
}

// --------------------- Intent Parser ---------------------
function parsePokerCommand(raw) {
  if (!raw) return null;
  const text = raw
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\u00A0/g, " ")
    .trim();

  // Wake words cleanup
  const wakeWords = ["액션", "내 액션", "내 액션은", "action", "my action"]; 
  let cleaned = text;
  for (const w of wakeWords) cleaned = cleaned.replaceAll(w.toLowerCase(), "").trim();

  // Quick canonical terms
  cleaned = cleaned
    .replace(/폴드/g, "fold")
    .replace(/콜/g, "call")
    .replace(/콜해/g, "call")
    .replace(/레이지|레이즈|레이쥐|리레이즈|리레이지/gi, "raise")
    .replace(/올인|올\s*인|쇼브|쉐브/gi, "allin")
    .replace(/빅\s*블라인드|비비|bb/gi, "bb")
    .replace(/천원|1000원/gi, "1000원")
    .replace(/만원|10000원/gi, "10000원");

  // Extract key fields
  const amountBB = extractNumber(cleaned, [
    /([0-9]+(?:\.[0-9]+)?)\s*bb/,
    /bb\s*([0-9]+(?:\.[0-9]+)?)/,
    /([일이삼사오육칠팔구영공]+)\s*bb/,
  ]);

  const amountKRW = extractNumber(cleaned, [
    /([0-9]+)\s*원/,
    /([0-9]+)\s*천원/,
    /([0-9]+)\s*만원/,
  ]);

  // Position (if mentioned)
  let position = null;
  const posToken = cleaned.match(/\b(utg2|utg1|utg|lj|hj|co|btn|sb|bb)\b/);
  if (posToken) position = posToken[1];
  else {
    // Try Korean words
    const kpos = cleaned.match(/(언더더건|언더|유티지투|유티지원|유티지|엘제이|하이잭|컷오프|버튼|스몰|빅)/);
    if (kpos) position = normalizePositionToken(kpos[1]);
  }

  // Stack size (BB)
  const stackBB = extractNumber(cleaned, [
    /스택\s*([0-9]+(?:\.[0-9]+)?)\s*bb/,
    /([0-9]+(?:\.[0-9]+)?)\s*bb\s*스택/,
  ]);

  // Action detection order: ALLIN > RAISE > CALL > CHECK > FOLD
  let action = null;
  if (/\ball\s*in\b|allin/.test(cleaned)) action = "ALLIN";
  else if (/\braise\b|\b3bet\b|\b4bet\b/.test(cleaned)) action = "RAISE";
  else if (/\bcall\b/.test(cleaned)) action = "CALL";
  else if (/체크|check/.test(cleaned)) action = "CHECK";
  else if (/fold/.test(cleaned)) action = "FOLD";

  // 3bet/4bet markers
  let level = null;
  if (/\b3bet\b|쓰리벳|3벳|쓰리밧/.test(cleaned)) level = "3BET";
  if (/\b4bet\b|포벳|4벳/.test(cleaned)) level = "4BET";

  // If raise with no size, but has bb amount, attach
  const size = amountBB ?? amountKRW ?? null;

  // Confidence heuristic
  let confidence = 0.4;
  if (action) confidence += 0.3;
  if (size != null) confidence += 0.15;
  if (position) confidence += 0.1;
  if (level) confidence += 0.05;
  confidence = clamp(confidence, 0, 1);

  return {
    text,
    cleaned,
    action,
    level,
    size,
    size_unit: amountBB != null ? "BB" : (amountKRW != null ? "KRW" : null),
    position,
    stackBB,
    confidence: Number(confidence.toFixed(2)),
  };
}

// --------------------- Speech Hook ---------------------
function useSpeechRecognition({ lang = "ko-KR", interim = true } = {}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recognitionRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const recog = new SR();
    recog.lang = lang;
    recog.interimResults = interim;
    recog.continuous = true;

    recog.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
      }
      setTranscript((prev) => (prev + " " + text).trim());
    };
    recog.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recog;
    setSupported(true);
  }, [lang, interim]);

  const start = () => {
    if (!recognitionRef.current) return;
    setTranscript("");
    recognitionRef.current.start();
    setListening(true);
  };

  const stop = () => {
    if (!recognitionRef.current) return;
    recognitionRef.current.stop();
    setListening(false);
  };

  const reset = () => setTranscript("");

  return { supported, listening, transcript, start, stop, reset };
}

// --------------------- UI ---------------------
export default function PokerVoiceApp() {
  const [wake, setWake] = useState("액션");
  const [language, setLanguage] = useState("ko-KR");
  const [history, setHistory] = useState([]);

  const { supported, listening, transcript, start, stop, reset } = useSpeechRecognition({ lang: language });

  const lastCommand = useMemo(() => {
    if (!transcript) return null;
    // segment by punctuation and wake word
    const segs = transcript
      .replace(/[.!?\n]/g, " ")
      .split(/\b(액션|내 액션|내 액션은|action|my action)\b/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const tail = segs[segs.length - 1];
    return parsePokerCommand(tail);
  }, [transcript]);

  function commitCommand() {
    if (!lastCommand) return;
    setHistory((h) => [
      { id: Date.now(), ...lastCommand, ts: new Date().toISOString() },
      ...h,
    ]);
    reset();
  }

  function clearHistory() { setHistory([]); }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">홀덤 음성 인식 앱 — 웹 MVP</h1>
          <div className="text-sm opacity-70">Web Speech API • {supported ? "지원됨" : "미지원"}</div>
        </header>

        <section className="grid md:grid-cols-2 gap-4">
          <div className="p-4 bg-white rounded-2xl shadow">
            <div className="flex items-center gap-2 mb-3">
              <button
                onClick={listening ? stop : start}
                className={`px-4 py-2 rounded-2xl shadow ${listening ? "bg-red-500 text-white" : "bg-emerald-500 text-white"}`}
              >
                {listening ? "중지" : "시작"}
              </button>
              <button onClick={reset} className="px-4 py-2 rounded-2xl shadow bg-neutral-200">지움</button>
              <button onClick={commitCommand} className="px-4 py-2 rounded-2xl shadow bg-blue-600 text-white">커밋</button>
            </div>
            <div className={`h-36 rounded-xl p-3 border ${listening ? "border-emerald-400" : "border-neutral-200"}`}>
              <div className="text-xs opacity-60">실시간 전사</div>
              <div className="mt-2 text-sm whitespace-pre-wrap break-words">{transcript || "(마이크를 시작하고 말해보세요)"}</div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <label className="flex flex-col gap-1">
                <span className="opacity-70">언어</span>
                <select value={language} onChange={(e)=>setLanguage(e.target.value)} className="border rounded-xl p-2">
                  <option value="ko-KR">한국어 (ko-KR)</option>
                  <option value="en-US">English (en-US)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="opacity-70">웨이크 워드</span>
                <input value={wake} onChange={(e)=>setWake(e.target.value)} className="border rounded-xl p-2" placeholder="액션" />
              </label>
            </div>

            <div className="mt-3 text-xs opacity-70">
              예시: “액션 UTG 이십오 비비 오픈”, “내 액션은 콜”, “액션 버튼 3벳 열한 비비”, “액션 올인”.
            </div>
          </div>

          <div className="p-4 bg-white rounded-2xl shadow space-y-3">
            <div className="text-sm opacity-70">파싱 결과 (실시간)</div>
            {!lastCommand ? (
              <div className="text-sm opacity-50">아직 감지된 명령이 없습니다.</div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Info label="원문" value={lastCommand.text} />
                <Info label="액션" value={lastCommand.action || "-"} />
                <Info label="포지션" value={lastCommand.position || "-"} />
                <Info label="사이즈" value={lastCommand.size != null ? `${lastCommand.size} ${lastCommand.size_unit || ""}` : "-"} />
                <Info label="레벨" value={lastCommand.level || "-"} />
                <Info label="스택(BB)" value={lastCommand.stackBB ?? "-"} />
                <Info label="신뢰도" value={`${Math.round((lastCommand.confidence||0)*100)}%`} />
              </div>
            )}

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">히스토리</h3>
                <button onClick={clearHistory} className="text-xs px-2 py-1 rounded-lg bg-neutral-200">전체 삭제</button>
              </div>
              <ul className="mt-2 space-y-2 max-h-64 overflow-auto">
                {history.map((h) => (
                  <li key={h.id} className="border rounded-xl p-3 text-sm">
                    <div className="text-xs opacity-60">{new Date(h.ts).toLocaleString()}</div>
                    <div className="mt-1">{h.text}</div>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <Info label="액션" value={h.action || "-"} />
                      <Info label="포지션" value={h.position || "-"} />
                      <Info label="사이즈" value={h.size != null ? `${h.size} ${h.size_unit || ""}` : "-"} />
                      <Info label="레벨" value={h.level || "-"} />
                      <Info label="스택(BB)" value={h.stackBB ?? "-"} />
                      <Info label="신뢰도" value={`${Math.round((h.confidence||0)*100)}%`} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="p-4 bg-white rounded-2xl shadow text-sm">
          <h3 className="font-semibold mb-2">개발 메모</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>정확도 향상을 위해 도메인 사전(예: 포지션, 액션, 단위)을 후처리로 강제 매핑합니다.</li>
            <li>숫자 인식은 한국어(일, 이, 삼…)와 아라비아 숫자 모두 처리합니다.</li>
            <li>브라우저에서 마이크 권한을 허용해야 합니다.</li>
            <li>모바일 네이티브 전환 시: React Native + <code>react-native-voice</code> 또는 on-device ASR(Whisper.cpp/Vosk) 권장.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="bg-neutral-50 border rounded-xl p-2">
      <div className="text-[11px] opacity-60">{label}</div>
      <div className="text-sm font-medium break-words">{String(value)}</div>
    </div>
  );
}
