import React, { useState, useEffect } from "react";

const POSITIONS = ["UTG","UTG1","UTG2","LJ","HJ","CO","BTN","SB","BB"];
const STREETS = ["Preflop","Flop","Turn","River"];
const RANKS = ["A","K","Q","J","T","9","8","7","6","5","4","3","2"];
const SUITS = [
  { symbol: "♠", code: "s" },
  { symbol: "♥", code: "h" },
  { symbol: "♦", code: "d" },
  { symbol: "♣", code: "c" }
];

// --------------------- EV 엔진 ---------------------
function computeEV({ hero, players, street }) {
  const active = players.filter(p => p.action !== "FOLD");

  if (street === "Preflop") {
    if (hero.hand.startsWith("AA") || hero.hand.startsWith("KK")) {
      return { action: "RAISE", size: "4x", note: "프리미엄 핸드, 강하게 오픈" };
    }
    if (hero.hand.startsWith("AK")) {
      return { action: "RAISE", size: "3x", note: "AK 표준 오픈/3bet" };
    }
    if (active.length === 1) {
      return { action: "RAISE", size: "2.2x", note: "언오픈드 팟, 표준 오픈" };
    }
    return { action: "FOLD", note: "범위 밖 핸드" };
  }
  if (street === "Flop") return { action: "BET", size: "33%", note: "표준 1/3 CB" };
  if (street === "Turn") return { action: "BET", size: "60%", note: "턴 압박" };
  if (street === "River") return { action: "BET", size: "75%", note: "리버 폴라" };
  return { action: "CHECK", note: "정보 부족" };
}

// --------------------- 카드 선택 ---------------------
function CardPicker({ label, onChange }) {
  const [card, setCard] = useState({ rank: "A", suit: "s" });
  useEffect(() => { onChange(card.rank + card.suit); }, [card]);
  return (
    <div className="flex flex-col items-start gap-1 p-2 border rounded-xl">
      <div className="text-xs opacity-70">{label}</div>
      <select value={card.rank}
        onChange={e=>setCard({...card,rank:e.target.value})}
        className="border rounded p-1 w-20">
        {RANKS.map(r=><option key={r}>{r}</option>)}
      </select>
      <div className="flex gap-1 mt-1">
        {SUITS.map(s=>(
          <button key={s.code}
            onClick={()=>setCard({...card,suit:s.code})}
            className={`px-3 py-1 border rounded ${card.suit===s.code?"bg-blue-200":""}`}>
            {s.symbol}
          </button>
        ))}
      </div>
    </div>
  );
}

// --------------------- 플레이어 카드 ---------------------
function PlayerCard({ player, onChange }) {
  return (
    <div className="p-3 border rounded-2xl bg-white shadow space-y-2">
      <div className="font-semibold">{player.pos}</div>
      <div>
        <input type="number" value={player.stack}
          onChange={e=>onChange("stack", e.target.value)}
          placeholder="스택 BB"
          className="border rounded p-2 w-full"/>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {["FOLD","CALL","RAISE","ALLIN"].map(a=>(
          <button key={a}
            onClick={()=>onChange("action",a)}
            className={`px-2 py-2 rounded-xl border ${player.action===a?"bg-blue-200":""}`}>
            {a}
          </button>
        ))}
      </div>
      {(player.action==="RAISE"||player.action==="ALLIN") && (
        <div>
          <input type="number" value={player.size}
            onChange={e=>onChange("size", e.target.value)}
            placeholder="사이즈"
            className="border rounded p-2 w-full"/>
        </div>
      )}
    </div>
  );
}

// --------------------- 메인 ---------------------
export default function PokerVoiceApp() {
  const [streetIdx, setStreetIdx] = useState(0);
  const street = STREETS[streetIdx];

  const [hero, setHero] = useState({ pos: "BTN", stack: 50, hand: "", pot: 0 });
  const [hand, setHand] = useState(["",""]);
  const [board, setBoard] = useState(["","","","",""]);
  const [players, setPlayers] = useState(
    POSITIONS.map(pos => ({ pos, stack: "", action: "FOLD", size: "" }))
  );
  const [result, setResult] = useState(null);

  // 히어로 핸드 갱신
  useEffect(()=>{
    if(hand[0] && hand[1]) setHero({...hero, hand: hand[0]+hand[1]});
  },[hand]);

  function analyze(actionOverride=null) {
    const normalized = players.map(p => ({ ...p, action: p.action || "FOLD" }));
    const out = computeEV({ hero, players: normalized, street });
    if (actionOverride) out.action = actionOverride;
    setResult(out);
  }

  function reset() {
    setStreetIdx(0);
    setHero({ pos: "BTN", stack: 50, hand: "", pot: 0 });
    setHand(["",""]);
    setBoard(["","","","",""]);
    setPlayers(POSITIONS.map(pos => ({ pos, stack: "", action: "FOLD", size: "" })));
    setResult(null);
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 p-3">
      <div className="max-w-md mx-auto space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-lg font-bold">+EV 홀덤 앱 v6 (모바일 최적화)</h1>
          <button onClick={reset} className="px-3 py-1 bg-neutral-200 rounded-xl">리셋</button>
        </header>

        {/* Hero Info */}
        <section className="p-3 bg-white rounded-2xl shadow space-y-3 text-sm">
          <label className="flex flex-col">
            <span className="opacity-70">내 포지션</span>
            <select value={hero.pos} onChange={e=>setHero({...hero,pos:e.target.value})}
              className="border rounded-xl p-2">
              {POSITIONS.map(p=><option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="flex flex-col">
            <span className="opacity-70">내 스택 (BB)</span>
            <input type="number" value={hero.stack}
              onChange={e=>setHero({...hero,stack:Number(e.target.value)||0})}
              className="border rounded-xl p-2"/>
          </label>
          <div>
            <div className="font-semibold mb-1">내 핸드</div>
            <div className="grid grid-cols-2 gap-2">
              <CardPicker label="카드1" onChange={(v)=>setHand([v,hand[1]])}/>
              <CardPicker label="카드2" onChange={(v)=>setHand([hand[0],v])}/>
            </div>
          </div>
          <label className="flex flex-col">
            <span className="opacity-70">현재 팟</span>
            <input type="number" value={hero.pot}
              onChange={e=>setHero({...hero,pot:Number(e.target.value)||0})}
              className="border rounded-xl p-2"/>
          </label>
        </section>

        {/* Board Cards */}
        <section className="p-3 bg-white rounded-2xl shadow space-y-2 text-sm">
          <div className="font-semibold mb-2">보드 카드</div>
          <div className="grid grid-cols-2 gap-2">
            {board.map((c,idx)=>(
              <CardPicker key={idx} label={`카드${idx+1}`} onChange={(v)=>{
                const newBoard=[...board]; newBoard[idx]=v; setBoard(newBoard);
              }}/>
            ))}
          </div>
        </section>

        {/* Players */}
        <section className="space-y-3">
          <div className="font-semibold">플레이어들</div>
          {players.map((p,idx)=>(
            <PlayerCard key={p.pos} player={p}
              onChange={(field,val)=>{
                setPlayers(ps=>ps.map((pp,i)=>i===idx?{...pp,[field]:val}:pp));
              }}/>
          ))}
        </section>

        {/* Controls */}
        <section className="p-3 bg-white rounded-2xl shadow text-sm space-y-3 sticky bottom-0">
          <div className="flex justify-between items-center">
            <button onClick={()=>setStreetIdx(Math.min(3,streetIdx+1))}
              className="px-3 py-2 bg-neutral-200 rounded-xl">다음 스트리트</button>
            <div className="text-sm">스트리트: <strong>{street}</strong></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={()=>analyze("FOLD")} className="px-3 py-3 bg-neutral-200 rounded-xl">FOLD</button>
            <button onClick={()=>analyze("CALL")} className="px-3 py-3 bg-green-500 text-white rounded-xl">CALL</button>
            <button onClick={()=>analyze("RAISE")} className="px-3 py-3 bg-yellow-400 rounded-xl">RAISE</button>
            <button onClick={()=>analyze("ALLIN")} className="px-3 py-3 bg-red-500 text-white rounded-xl">ALL-IN</button>
          </div>
          {result && (
            <div className="grid grid-cols-1 gap-2 mt-3">
              <Info label="추천 액션" value={result.action}/>
              <Info label="사이즈" value={result.size||"-"}/>
              <Info label="메모" value={result.note}/>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Info({label,value}){
  return (
    <div className="border rounded-xl p-2 bg-neutral-50">
      <div className="text-xs opacity-60">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
