import type { CSSProperties } from "react";

export function WinnerConfetti({ once = false }: { once?: boolean }) {
  return (
    <div className={once ? "winner-confetti winner-confetti--once" : "winner-confetti"} aria-hidden="true">
      {Array.from({ length: 36 }, (_, index) => (
        <span key={index} style={{
          "--left": `${(index * 37 % 99) + 1}%`,
          "--drift": `${(index * 47 % 113) - 56}px`,
          "--delay": `${once ? index * 23 % 420 : -(index * 83 % 1300)}ms`,
          "--duration": `${1300 + index * 137 % 800}ms`,
          "--spin": `${index % 2 ? 420 : -420}deg`,
        } as CSSProperties} />
      ))}
    </div>
  );
}
