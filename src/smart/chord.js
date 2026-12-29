/** "ctrl+shift+s" of a key event, or of a turn of the wheel. */
export function chordOf(e) {
  const name = e.type === "wheel" ? (e.deltaY < 0 ? "wheelup" : "wheeldown") : e.code?.startsWith("Key") ? e.code.slice(3).toLowerCase() : String(e.key || "").toLowerCase();
  return [e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift", e.metaKey && "meta", name === " " ? "space" : name].filter(Boolean).join("+");
}

/** "ctrl+arrowup" as people read it. */
export const chordName = (chord) => chord.split("+").map((k) => ({ ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "⌘", arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→", space: "Space", wheelup: "Wheel up", wheeldown: "Wheel down", "": "None" })[k] ?? (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1)));
