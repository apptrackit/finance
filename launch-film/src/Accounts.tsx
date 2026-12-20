import { AbsoluteFill, useCurrentFrame } from "remotion";
import {
  Wallet,
  PiggyBank,
  Plane,
  ChartNoAxesCombined,
  Plus,
  Banknote,
} from "lucide-react";
import { display, enter, night, out, ramp } from "./Art";

const accounts = [
  { title: "Everyday", value: "€3,240", color: "#83baff", Icon: Wallet },
  { title: "Savings", value: "€7,800", color: "#62e5db", Icon: PiggyBank },
  { title: "Travel", value: "$1,980", color: "#bcabff", Icon: Plane },
];
const grouping = [
  { title: "Cash", value: "€12,840", color: "#82ccff", Icon: Banknote },
  {
    title: "Investments",
    value: "€29,640",
    color: "#bcabff",
    Icon: ChartNoAxesCombined,
  },
];
function Amount({
  item,
  f,
  alpha,
}: {
  item: (typeof accounts)[number];
  f: number;
  alpha: number;
}) {
  const { Icon, color, title, value } = item;
  const flip = title === "Travel" ? ramp(f, 16, 28) : 0;
  return (
    <div
      style={{
        position: "absolute",
        top: 318,
        width: 780,
        left: -390,
        textAlign: "center",
        opacity: alpha,
      }}
    >
      <div
        style={{
          height: 122,
          width: 122,
          margin: "0 auto 32px",
          display: "grid",
          placeItems: "center",
          color,
          borderRadius: 42,
          background:
            "linear-gradient(126deg," +
            color +
            "4f, #031028 66%, " +
            color +
            "23)",
          boxShadow:
            "inset 1px 2px 3px " +
            color +
            "99,inset -1px -1px 2px " +
            color +
            "75,0 0 72px " +
            color +
            "33",
          transform:
            "perspective(700px) rotateY(" + Math.sin(f * 0.059) * 12 + "deg)",
        }}
      >
        <Icon size={64} strokeWidth={1.6} />
      </div>
      <div
        style={{
          fontWeight: 475,
          color,
          letterSpacing: "-.017em",
          fontSize: 52,
        }}
      >
        {title}
      </div>
      <div
        style={{
          ...display,
          marginTop: 16,
          fontSize: 130,
          fontWeight: 545,
          transform:
            "perspective(700px) rotateX(" +
            (flip < 0.5 ? flip * 180 : (flip - 1) * 180) +
            "deg)",
        }}
      >
        {flip < 0.5 ? value : "€1,800"}
      </div>
    </div>
  );
}

export function Accounts() {
  const f = useCurrentFrame();
  const group = ramp(f, 47, 65);
  const all = ramp(f, 104, 121);
  return (
    <AbsoluteFill style={{ background: night }}>
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0 }}
        fill="none"
      >
        <defs>
          <linearGradient id="glass">
            <stop stopColor="#2050db" />
            <stop offset=".25" stopColor="#8aeaff" />
            <stop offset=".53" stopColor="#508dd0" />
            <stop offset=".8" stopColor="#c691ff" />
            <stop offset="1" stopColor="#2050db" />
          </linearGradient>
        </defs>
        {Array.from({ length: 42 }, (_, i) => {
          const h = 912 + i * 0.95 - 360 * all;
          const dip = 60 * Math.cos(0.08 * f + i * 0.04);
          const path =
            "M-10 " +
            (h - dip) +
            " Q450 " +
            (h - 50 + dip) +
            " 960 " +
            (h + dip) +
            " T1930 " +
            (h - dip);
          return (
            <path
              key={i}
              d={path}
              stroke="url(#glass)"
              strokeWidth={1.2}
              opacity={0.48 * Math.sin((i / 41) * Math.PI)}
              pathLength={1}
              strokeDasharray=".33 .018 .312 .015 .322 .003"
              strokeDashoffset={-f * 0.013 - 0.002 * i}
            />
          );
        })}
      </svg>
      {group < 1
        ? accounts.map((a, i) => (
            <div
              key={a.title}
              style={{
                ...enter(f, i * 6 - 1, i * 6 + 19, 85),
                position: "absolute",
                left: 960 + (i - 1) * 574 * (1 - group) - 411 * group,
              }}
            >
              <Amount item={a} f={f - i * 6} alpha={1 - ramp(f, 48, 57)} />
            </div>
          ))
        : null}
      {group > 0
        ? grouping.map((a, i) => (
            <div
              key={a.title}
              style={{
                ...enter(f, 51 + i * 9, 70 + i * 9, 52),
                position: "absolute",
                left: 960 + (i ? 411 : -411) * (1 - all),
              }}
            >
              <Amount item={a} f={f - i * 18} alpha={1 - ramp(f, 106, 117)} />
            </div>
          ))
        : null}
      <Plus
        size={88}
        strokeWidth={1.35}
        style={{
          position: "absolute",
          left: 916,
          top: 581,
          color: "#b9dbff",
          opacity: ramp(f, 56, 70) * (1 - all),
          rotate: 45 * (1 - ramp(f, 54, 72, out)) + "deg",
        }}
      />
    </AbsoluteFill>
  );
}
