import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  CanvasImage,
  staticFile,
} from "remotion";

export const ink = "#020b1a",
  blue = "#568ff6",
  ice = "#98cdff";
export const center: CSSProperties = {
  alignItems: "center",
  justifyContent: "center",
};
export const paper =
  "radial-gradient(ellipse at 42% 70%, #fff 10%,#f0f6ff 66%,#dce8f9 110%)";
export const night =
  "radial-gradient(ellipse at 53% 44%, #0c264d 1%, #030f24 48%, #00050e 88%)";
export const skyText: CSSProperties = {
  color: "transparent",
  background: "linear-gradient(112deg,#eef8ff 1%,#97cfff 42%,#729ef8 88%)",
  backgroundClip: "text",
  WebkitBackgroundClip: "text",
  padding: "0 .07em .12em 0",
};
export const display: CSSProperties = {
  fontSize: 126,
  fontWeight: 580,
  letterSpacing: "-.031em",
  lineHeight: 1.04,
  whiteSpace: "nowrap",
};
export const out = Easing.bezier(0.14, 0.85, 0.22, 1),
  move = Easing.bezier(0.68, 0, 0.2, 1);
export function ramp(f: number, a: number, b: number, easing = move) {
  return interpolate(f, [a, b], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
}
export function enter(f: number, a: number, b: number, y = 75): CSSProperties {
  const v = ramp(f, a, b, out);
  return {
    opacity: ramp(f, a, a + (b - a) * 0.55),
    transform: "translateY(" + (1 - v) * y + "px)",
    filter: v > 0.999 ? "none" : "blur(" + (1 - v) * 9 + "px)",
  };
}

export function Screen({
  file,
  mobile = false,
  style,
}: {
  file: string;
  mobile?: boolean;
  style?: CSSProperties;
}) {
  return (
    <CanvasImage
      name={file}
      src={staticFile("screens/" + file + ".png")}
      width={mobile ? 1170 : 2880}
      height={mobile ? 2532 : 1920}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        ...style,
      }}
    />
  );
}

export function Browser({
  file,
  x,
  y,
  zoom,
  rx = 0,
  ry = 0,
  children,
  opacity = 1,
}: {
  file: string;
  x: number;
  y: number;
  zoom: number;
  rx?: number;
  ry?: number;
  children?: ReactNode;
  opacity?: number;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 2880,
        height: 1920,
        transformOrigin: "50% 50%",
        transform:
          "translate(-50%, -50%) perspective(4100px) rotateY(" +
          ry +
          "deg) rotateX(" +
          rx +
          "deg) scale(" +
          zoom / 2 +
          ")",
        borderRadius: 48,
        background: "#000610",
        opacity,
        boxShadow:
          "0 0 0 3px #7bb4f477,0 0 0 12px #051020,0 0 0 14px #bde0ff55,0 100px 220px #000b",
        overflow: "hidden",
      }}
    >
      <Screen file={file} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          width: 1440,
          height: 960,
          scale: 2,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(122deg,#fff1,transparent 23%,transparent 71%,#a7c3ff06)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

// The assistant's mesh is built from parallel phase-shifted paths. Each thread
// keeps its identity as the field contracts, stretches and opens up again.
export function Field({
  power = 1,
  opacity = 1,
  at = 540,
}: {
  power?: number;
  opacity?: number;
  at?: number;
}) {
  const frame = useCurrentFrame();
  const phase = frame * 0.048;
  const lines = Array.from({ length: 104 }, (_, n) => {
    const k = n / 103,
      t = k * 2 * Math.PI;
    const path = [];
    for (let i = 0; i < 101; i++) {
      const x = i * 0.01;
      const amp = (0.29 + 0.71 * Math.sin(x * Math.PI)) * power;
      const y =
        at +
        amp *
          (146 * Math.sin(x * 6.28 + phase + t * 0.62) +
            104 * Math.sin(x * 9.6 - phase * 0.63 + t) +
            64 * Math.cos(x * 16 + phase * 0.31 - t * 0.38) +
            (k - 0.5) * 95);
      path.push(
        (i === 0 ? "M" : "L") + (x * 2020 - 50).toFixed(1) + " " + y.toFixed(1),
      );
    }
    return (
      <path
        key={n}
        d={path.join(" ")}
        opacity={0.17 + 0.28 * Math.sin(k * 3.14)}
        strokeWidth={n % 16 === 0 ? 2.3 : 1.25}
        stroke="url(#thread)"
      />
    );
  });
  return (
    <svg
      style={{ position: "absolute", inset: 0, opacity }}
      width={1920}
      height={1080}
      fill="none"
    >
      <defs>
        <linearGradient id="thread">
          <stop stopColor="#284df3" />
          <stop offset=".25" stopColor="#52ddff" />
          <stop offset=".53" stopColor="#b6defe" />
          <stop offset=".76" stopColor="#9983ff" />
          <stop offset="1" stopColor="#3875ff" />
        </linearGradient>
      </defs>
      {lines}
    </svg>
  );
}
