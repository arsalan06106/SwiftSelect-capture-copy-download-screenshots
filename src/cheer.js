/**
 * A small hurrah: drops in the product's colours leap out from behind
 * something, turn over and fall. Once, when something is really finished.
 */
import { reducedMotion } from "./jelly.js";

const COLOURS = [["#ff928f", "#e63844"], ["#74a5ff", "#2a5cf0"], ["#6be3a1", "#12a55c"], ["#ffc95c", "#ef8a10"], ["#b79aff", "#7a45ee"], ["#5fe3cd", "#0b9f8b"]];

export function cheer(from, count = 22) {
  if (reducedMotion() || !from?.isConnected) return;
  const r = from.getBoundingClientRect();
  for (let i = 0; i < count; i++) {
    const [a, b] = COLOURS[i % COLOURS.length];
    const drop = document.createElement("i");
    const size = 7 + Math.random() * 9;
    Object.assign(drop.style, {
      position: "fixed",
      zIndex: 999,
      left: `${r.left + r.width / 2 - size / 2}px`,
      top: `${r.top + r.height / 2 - size / 2}px`,
      width: `${size}px`,
      height: `${size * (i % 3 ? 1 : 1.7)}px`,
      borderRadius: "99px",
      background: `linear-gradient(153deg, ${a}, ${b})`,
      pointerEvents: "none",
    });
    document.body.append(drop);
    const angle = (-160 + (140 * i) / (count - 1)) * (Math.PI / 180);
    const far = 90 + Math.random() * 130;
    const x = Math.cos(angle) * far;
    const y = Math.sin(angle) * far;
    const spin = (Math.random() - 0.5) * 540;
    drop
      .animate(
        [
          { transform: "translate(0, 0) scale(0.2)", easing: "cubic-bezier(0.1, 0.8, 0.3, 1)" },
          { transform: `translate(${x}px, ${y}px) scale(1) rotate(${spin * 0.6}deg)`, offset: 0.4, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
          { transform: `translate(${x * 1.25}px, ${y + 260 + Math.random() * 120}px) scale(0.7) rotate(${spin}deg)`, opacity: 0 },
        ],
        { duration: 1300 + Math.random() * 500, delay: Math.random() * 90, fill: "backwards" },
      )
      .finished.catch(() => {})
      .then(() => drop.remove());
  }
}
