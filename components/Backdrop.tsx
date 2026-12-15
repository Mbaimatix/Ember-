// Photoreal background: generated obsidian texture, pulsing lava glow layer, floating embers.

// Fixed values (not Math.random) so server and client render the same markup.
const EMBERS = [
  { left: 4, s: 3, d: 9, delay: 0 },
  { left: 11, s: 4, d: 11, delay: 3.2 },
  { left: 24, s: 5, d: 12, delay: 1.4 },
  { left: 31, s: 3, d: 10, delay: 7.8 },
  { left: 38, s: 2, d: 9, delay: 4.6 },
  { left: 45, s: 4, d: 13, delay: 2.2 },
  { left: 58, s: 5, d: 11.5, delay: 5.3 },
  { left: 64, s: 2, d: 9.5, delay: 0.8 },
  { left: 70, s: 3, d: 12.5, delay: 6.7 },
  { left: 76, s: 4, d: 10.5, delay: 3.9 },
  { left: 88, s: 3, d: 11, delay: 2.9 },
  { left: 94, s: 4, d: 9, delay: 5.8 },
];

export default function Backdrop({ variant = "obsidian" }: { variant?: "obsidian" | "cedar" }) {
  // #fx gets the "fx-on" class after page load (see layout.tsx), which starts the glow pulse
  // and embers. Scoping the class here keeps that style change off the rest of the page.
  return (
    <div id="fx" aria-hidden="true">
      <div className={variant === "cedar" ? "backdrop admin-backdrop" : "backdrop"} />
      {variant === "obsidian" && <div className="backdrop-glow" />}
      <div className="backdrop-scrim" />
      <div className="embers">
        {EMBERS.map((e, i) => (
          <span
            key={i}
            className="ember"
            style={
              {
                left: `${e.left}%`,
                "--s": `${e.s}px`,
                "--d": `${e.d}s`,
                "--delay": `${e.delay}s`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
