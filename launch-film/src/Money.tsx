import {
  AbsoluteFill,
  Interactive,
  useCurrentFrame,
  staticFile,
} from "remotion";
import { Video } from "@remotion/media";
import {
  Browser,
  display,
  enter,
  ink,
  night,
  out,
  paper,
  ramp,
  skyText,
} from "./Art";

const paths = [
  {
    name: "Left over",
    value: "€2,640",
    color: "#089b89",
    end: 330,
    width: 220,
  },
  { name: "Housing", value: "€1,200", color: "#3676dc", end: 518, width: 100 },
  {
    name: "Groceries",
    value: "€393",
    color: "#7551d9",
    end: 690,
    width: 32.75,
  },
  {
    name: "Other spending",
    value: "€567",
    color: "#db655c",
    end: 855,
    width: 47.25,
  },
];

function Stream({ index }: { index: number }) {
  const frame = useCurrentFrame();
  const { end, width, color } = paths[index];
  const top = 395 + paths.slice(0, index).reduce((a, r) => a + r.width + 3, 0);
  const start = top + width / 2;
  const path =
    "M470 " + start + " C895 " + start + " 956 " + end + " 1398 " + end;
  const draw = ramp(frame, 6 + index * 3, 45 + index * 4, out);
  const shimmer = 1 - ((frame * 0.016 - index * 0.035 + 1) % 1);
  return (
    <>
      <defs>
        <linearGradient
          id={"g" + index}
          gradientUnits="userSpaceOnUse"
          x1={470}
          x2={1398}
          y1={start}
          y2={end}
        >
          <stop stopColor="#5189d8" />
          <stop offset=".46" stopColor={color} />
          <stop offset="1" stopColor={color} stopOpacity=".78" />
        </linearGradient>
      </defs>
      <path
        d={path}
        fill="none"
        stroke={"url(#g" + index + ")"}
        strokeWidth={width}
        opacity=".82"
        strokeDasharray={draw + " 2"}
        pathLength={1}
      />
      {Array.from({ length: Math.ceil(width / 4) }, (_, j) => {
        const y = -width / 2 + j * 4 + 1;
        return (
          <path
            key={j}
            d={path}
            transform={"translate(0 " + y + ")"}
            stroke="white"
            opacity={0.3 + Math.sin(j * 0.13 + frame * 0.067) * 0.23}
            strokeWidth={1.5}
            fill="none"
            strokeDashoffset={draw > 0.999 ? shimmer + j * 0.049 : 0}
            pathLength={1}
            strokeDasharray={
              draw > 0.999 ? ".18 .05 .44 .04 .13 .16" : draw + " 2"
            }
          />
        );
      })}
      <path
        d={path}
        fill="none"
        stroke="white"
        strokeWidth={width - 2}
        opacity={draw > 0.999 ? 0.072 : 0}
        strokeDasharray=".043 .957"
        pathLength={1}
        strokeDashoffset={shimmer}
      />
      <rect
        x={1391}
        y={end - width / 2}
        width={14}
        height={width}
        rx={6}
        fill={color}
        opacity={ramp(frame, 27 + index * 4, 42 + index * 4)}
      />
    </>
  );
}

export function Flow() {
  const f = useCurrentFrame();
  const exit = ramp(f, 109, 122);
  return (
    <AbsoluteFill style={{ background: paper, color: ink, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform:
            "translateX(" +
            -exit * 475 +
            "px) scale(" +
            (1 + 0.32 * exit) +
            ")",
          filter: exit ? "blur(" + 9 * exit + "px)" : "none",
        }}
      >
        <Interactive.Div
          name="Money Map"
          style={{
            ...display,
            position: "absolute",
            top: 76,
            width: "100%",
            textAlign: "center",
            fontSize: 93,
            ...enter(f, 0, 20, 36),
          }}
        >
          See where it goes.
        </Interactive.Div>
        <div
          style={{
            position: "absolute",
            top: 512,
            left: 68,
            width: 355,
            textAlign: "right",
            ...enter(f, 2, 23),
          }}
        >
          <div
            style={{
              fontWeight: 480,
              letterSpacing: "-.025em",
              fontSize: 43,
              color: "#496581",
            }}
          >
            June income
          </div>
          <div style={{ ...display, fontSize: 104, marginTop: 8 }}>€4,800</div>
        </div>
        <svg
          width={1920}
          height={1080}
          style={{ position: "absolute", inset: 0 }}
        >
          {paths.map((_, i) => (
            <Stream index={i} key={i} />
          ))}
          <rect
            x="463"
            y="395"
            width="14"
            height="409"
            fill="#3269c4"
            rx={6}
            opacity={ramp(f, 2, 15)}
          />
        </svg>
        {paths.map(({ name, value, color, end }, i) => (
          <div
            key={name}
            style={{
              position: "absolute",
              left: 1440,
              top: end - 66,
              ...enter(f, 24 + 4 * i, 46 + 4 * i, 36),
            }}
          >
            <div
              style={{
                fontSize: 40,
                letterSpacing: "-.02em",
                fontWeight: 470,
                color: "#36506c",
              }}
            >
              {name}
            </div>
            <div style={{ ...display, fontSize: 75, color, marginTop: 1 }}>
              {value}
            </div>
          </div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

export function Holdings() {
  const f = useCurrentFrame();
  return (
    <>
      <Video
        src={staticFile("allocation.mp4")}
        name="Portfolio sculpture"
        muted
      />
      <div
        style={{
          position: "absolute",
          left: 167,
          top: 282,
          ...display,
          fontSize: 154,
          opacity: 1 - ramp(f, 62, 75),
          translate: -ramp(f, 61, 75) * 150 + "px",
        }}
      >
        <Interactive.Div name="Asset class 1" style={enter(f, 0, 17)}>
          ETFs.
        </Interactive.Div>
        <Interactive.Div name="Asset class 2" style={enter(f, 13, 31)}>
          Stocks.
        </Interactive.Div>
        <Interactive.Div
          name="Asset class 3"
          style={{ ...enter(f, 28, 47), ...skyText }}
        >
          Crypto.
        </Interactive.Div>
      </div>
      <div
        style={{
          position: "absolute",
          top: 490,
          left: 1185,
          width: 425,
          textAlign: "center",
          opacity: ramp(f, 41, 61),
          fontSize: 72,
          fontWeight: 550,
          letterSpacing: "-.02em",
        }}
      >
        €29,640
      </div>
    </>
  );
}

export function Portfolio() {
  const f = useCurrentFrame();
  // Start from the exact position and diameter of the sculpture's last frame.
  const pull = ramp(f, 0, 35);
  const push = ramp(f, 50, 91);
  const zoom = 5.26 - 4.03 * pull + 1.01 * push;
  const panX = 1215 - 495 * pull - 87 * push;
  const panY = 371 + 12 * pull + 57 * push;
  const x = 1398 - 438 * pull + (720 - panX) * zoom;
  const y = 540 + (480 - panY) * zoom;
  const draw = ramp(f, 20, 76);
  const leave = ramp(f, 91, 105);
  return (
    <AbsoluteFill style={{ background: night }}>
      <Browser file="investments-desktop" zoom={zoom} x={x} y={y} ry={0} rx={0}>
        {draw < 1 ? (
          <div
            style={{
              position: "absolute",
              left: 340 + draw * 637,
              width: (1 - draw) * 637,
              top: 372,
              height: 172,
              background: "#010e21",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 84,
                width: "100%",
                height: 1,
                background: "#0e2038",
              }}
            />
          </div>
        ) : null}
      </Browser>
      <AbsoluteFill
        style={{
          background: paper,
          opacity: leave,
          clipPath: "inset(0 0 " + 100 * (1 - leave) + "% 0)",
        }}
      />
    </AbsoluteFill>
  );
}
