import { useEffect, useState, type CSSProperties } from "react";
import { parseTicket, type Ticket } from "./ticket-session";

const left = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const parity = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
const invert = (bits: string) => bits.replace(/[01]/g, bit => bit === "1" ? "0" : "1");

export function Barcode({code}: {code:string}) {
  const digits = [...code].map(Number);
  const first = digits.slice(1,7).map((n,i) => parity[digits[0]][i] === "L" ? left[n] : [...invert(left[n])].reverse().join("")).join("");
  const last = digits.slice(7).map(n => invert(left[n])).join("");
  const bars = "101" + first + "01010" + last + "101";
  return <svg className="prize-barcode" viewBox="0 0 117 28" role="img" aria-label={'Prize barcode ' + code}>
    <rect width="117" height="28" fill="white"/>
    <path fill="black" shapeRendering="crispEdges" d={[...bars].map((b,i) => b === "1" ? `M${11+i} 2h1v19h-1z` : "").join("")}/>
    <text x="58.5" y="26" textAnchor="middle" fontSize="4.5" fill="black" letterSpacing="1">{code}</text>
  </svg>;
}

export function usePrize(ticket:Ticket|null, restore:(value:Ticket)=>void) {
  const [prize,setPrize] = useState<{number:number,barcode:string,won:boolean}|null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        let token = "";
        try { token = localStorage.getItem("counter-ticket:request-id") || ""; } catch {}
        const response = await fetch("/api/ticket-status", { headers:{"X-Ticket-Session":token},cache:"no-store" });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (stopped) return;
        const saved = parseTicket(data);
        if (saved && /^\d{13}$/.test(data.barcode)) {
          if (!ticket || saved.number !== ticket.number) restore(saved);
          setPrize(data);
          if (data.won) return;
        } else setPrize(null);
      } catch { /* Retry a temporary connection failure. */ }
      if (!stopped && ticket) timer = setTimeout(update,3000);
    }
    void update();
    return () => { stopped=true; clearTimeout(timer); };
  },[ticket,restore]);
  return prize?.number === ticket?.number ? prize : null;
}

export function Winner() {
  return <section className="winner" role="status"><div aria-hidden="true" className="sparkles">{Array.from({length:52},(_,i)=>
    <span key={i} style={{left:(i*37%100)+"%",top:(i*53%100)+"%","--delay":-(i%9)/3+"s","--size":(8+i%5*4)+"px"} as CSSProperties}>✦</span>)}</div>
    <div className="winner-copy"><span aria-hidden="true">✦</span><h1>Congratulations!</h1><p>You won a prize.</p></div></section>;
}
