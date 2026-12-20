import { AbsoluteFill, Interactive, useCurrentFrame } from "remotion";
import { ArrowUp, Dumbbell, Wifi, Zap, LockKeyhole } from "lucide-react";
import {
  center,
  display,
  enter,
  Field,
  ice,
  ink,
  night,
  out,
  paper,
  ramp,
  Screen,
  skyText,
} from "./Art";

const payments = [
  { date: 18, label: "Internet", amount: 40, Icon: Wifi, color: "#366ee8" },
  { date: 21, label: "Electricity", amount: 96, Icon: Zap, color: "#7958db" },
  { date: 23, label: "Gym", amount: 49, Icon: Dumbbell, color: "#098c84" },
];
export function Calendar() {
  const f = useCurrentFrame();
  const slide = 1 - ramp(f, -2, 31, out),
    leave = ramp(f, 105, 120);
  return (
    <AbsoluteFill style={{ background: paper, color: ink, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          translate: "0 " + -leave * 360 + "px",
          opacity: 1 - leave,
        }}
      >
        <Interactive.Div
          name="Dates"
          style={{
            ...display,
            position: "absolute",
            top: 139,
            width: "100%",
            textAlign: "center",
            fontSize: 115,
            ...enter(f, 0, 20, 60),
          }}
        >
          Coming up in June.
        </Interactive.Div>
        <div
          style={{
            position: "absolute",
            top: 331,
            left: 0,
            width: "100%",
            height: 550,
            maskImage:
              "linear-gradient(90deg,transparent 1%,black 10% 90%,transparent 99%)",
          }}
        >
          <div
            style={{
              background:
                "linear-gradient(90deg, transparent,#94b0d1 16%, #94b0d1 86%,transparent)",
              height: 2,
              width: "100%",
              position: "absolute",
              top: 233,
            }}
          />
          {Array.from({ length: 11 }, (_, n) => {
            const day = n + 15;
            const i = payments.findIndex((b) => b.date === day);
            const due = payments[i];
            const q = i < 0 ? 0 : ramp(f, 27 + i * 15, 42 + i * 15, out);
            const left = 960 + (day - 20.5) * 212 + slide * 1260;
            const dot = due?.color || ink;
            const Glyph = due?.Icon;
            return (
              <div
                key={day}
                style={{
                  position: "absolute",
                  width: 390,
                  top: 0,
                  left: left - 195,
                  textAlign: "center",
                  letterSpacing: "-.025em",
                }}
              >
                <div
                  style={{
                    fontSize: 34,
                    color: "#68819e",
                    fontWeight: 500,
                    opacity: due ? 1 : 0.73,
                  }}
                >
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][n % 7]}
                </div>
                <div
                  style={{
                    margin: "17px auto 0",
                    width: 138,
                    height: 138,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 81,
                    fontWeight: 550,
                    color: q > 0.37 ? "white" : due ? ink : "#748ba7",
                    borderRadius: 90,
                    background:
                      q > 0.37
                        ? "linear-gradient(140deg," + dot + "ee," + dot + ")"
                        : "transparent",
                    boxShadow:
                      q > 0.37
                        ? "inset 0 3px 4px #ffffff77, 0 14px 31px " + dot + "3d"
                        : "none",
                    scale: 1 + 0.16 * Math.sin(q * Math.PI),
                    opacity: due ? 1 : 0.54,
                  }}
                >
                  {day}
                </div>
                <div
                  style={{
                    position: "absolute",
                    height: 21,
                    width: 2,
                    top: 223,
                    left: 194,
                    background: "#9db5d0",
                  }}
                />
                {due ? (
                  <div style={{ opacity: q }}>
                    <div
                      style={{
                        position: "absolute",
                        left: 194,
                        width: 2,
                        top: 234,
                        height: 75 * q,
                        background: dot,
                      }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        left: 186,
                        top: 225,
                        width: 18,
                        height: 18,
                        borderRadius: 10,
                        background: dot,
                      }}
                    />
                    <div
                      style={{
                        translate: "0 " + (1 - q) * 42 + "px",
                        marginTop: 122,
                        letterSpacing: "-.02em",
                      }}
                    >
                      <Glyph size={52} strokeWidth={1.8} color={dot} />
                      <div
                        style={{
                          fontSize: 44,
                          fontWeight: 510,
                          marginTop: 10,
                          color: "#37516c",
                        }}
                      >
                        {due.label}
                      </div>
                      <div style={{ ...display, fontSize: 76, marginTop: 6 }}>
                        −€{due.amount}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          inset: "0 -450px -760px",
          borderRadius: "50% 50% 0 0",
          background: night,
          transform: "translateY(" + (100 - leave * 122) + "%) scaleY(1.1)",
        }}
      />
    </AbsoluteFill>
  );
}

export function Assistant() {
  const f = useCurrentFrame();
  const shift = ramp(f, 32, 63);
  const send = ramp(f, 86, 101);
  const answer = ramp(f, 103, 119);
  const leave = ramp(f, 169, 181);
  const prompt = "What’s left after my bills?";
  const count = Math.floor(prompt.length * ramp(f, 53, 85, (t) => t));
  return (
    <AbsoluteFill style={{ background: night }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 1 - leave,
          translate: "0 " + -leave * 135 + "px",
        }}
      >
        <Field
          power={1.17 - 0.51 * shift + 0.28 * Math.sin(send * Math.PI)}
          at={600 + 174 * shift}
          opacity={0.88 - 0.52 * shift}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 50% 45%,#020b1a99 1%,transparent 73%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 354 - 190 * shift,
            width: "100%",
            textAlign: "center",
          }}
        >
          <Interactive.Div
            name="Assistant"
            style={{
              ...display,
              fontSize: 139 - 50 * shift,
              ...enter(f, 0, 24),
            }}
          >
            Ask your own AI.
          </Interactive.Div>
          <Interactive.Div
            name="Connection"
            style={{
              ...enter(f, 13, 35, 25),
              marginTop: 19,
              color: ice,
              fontWeight: 475,
              fontSize: 54 - 12 * shift,
              letterSpacing: "-.02em",
            }}
          >
            Connected through MCP
          </Interactive.Div>
        </div>
        <div
          style={{
            position: "absolute",
            top: 461 - 54 * send,
            width: 1372,
            left: 274,
            height: 157,
            borderRadius: 87,
            background:
              "linear-gradient(122deg,#122b4bee,#071934ee 59%,#1b2549ee)",
            border: "2px solid #86ceff80",
            opacity: shift,
            display: "flex",
            alignItems: "center",
            paddingLeft: 70,
            boxShadow: "0 30px 75px #01081799, inset 0 2px 6px #ffffff0d",
            scale: 0.85 + 0.15 * shift - 0.02 * Math.sin(send * Math.PI),
            fontSize: 64,
            fontWeight: 450,
            letterSpacing: "-.023em",
          }}
        >
          {prompt.slice(0, count)}
          <div
            style={{
              marginLeft: 5,
              width: 4,
              height: 66,
              background: ice,
              opacity: 1 - send,
            }}
          />
          <div
            style={{
              display: "grid",
              placeItems: "center",
              background: send > 0.5 ? "#b9dfff" : "#fff",
              color: ink,
              width: 105,
              height: 105,
              borderRadius: 60,
              position: "absolute",
              right: 26,
              scale: 1 - 0.23 * Math.sin(send * Math.PI),
            }}
          >
            <ArrowUp size={61} strokeWidth={2.2} />
          </div>
        </div>
        {f > 92 ? (
          <div
            style={{
              position: "absolute",
              top: 712,
              width: "100%",
              display: "flex",
              justifyContent: "center",
              gap: 18,
              opacity: 1 - answer,
            }}
          >
            {[0, 1, 2].map((j) => (
              <div
                key={j}
                style={{
                  background: ice,
                  borderRadius: 16,
                  width: 21,
                  height: 21,
                  translate: "0 " + Math.sin((f - j * 3) * 0.28) * 13 + "px",
                }}
              />
            ))}
          </div>
        ) : null}
        <div
          style={{
            position: "absolute",
            top: 623,
            width: "100%",
            textAlign: "center",
            ...enter(f, 103, 125, 35),
          }}
        >
          <Interactive.Div
            name="Projected answer"
            style={{
              ...display,
              ...skyText,
              fontSize: 163,
              fontWeight: 595,
              letterSpacing: "-.038em",
            }}
          >
            €12,655
          </Interactive.Div>
          <Interactive.Div
            name="Context"
            style={{
              ...enter(f, 108, 129, 32),
              fontSize: 47,
              fontWeight: 450,
              letterSpacing: "-.022em",
              color: "#e4efff",
            }}
          >
            €12,840 cash − €185 in bills
          </Interactive.Div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Phone() {
  const f = useCurrentFrame();
  const pull = ramp(f, -1, 42, out);
  const tap = ramp(f, 86, 94);
  const ring = ramp(f, 89, 109, out);
  const finish = ramp(f, 162, 183);
  const landed = 1 - 0.02 * Math.sin(tap * Math.PI);
  const rotation = -28 + 23 * pull + f * 0.044;
  const zoom =
    1.14 + 0.48 * (1 - pull) + 0.9 * ramp(f, 39, 76) - 0.93 * ramp(f, 111, 156);
  return (
    <div
      style={{
        width: 1248,
        height: 2610,
        top: -736 + (zoom - 1.11) * 445,
        position: "absolute",
        left: 778 + 416 * (1 - pull) + 58 * (zoom - 1.11),
        transformStyle: "preserve-3d",
        transform:
          "perspective(3150px) translateY(" +
          (710 * (1 - pull) - 0.18 * f + finish * 766) +
          "px) rotateZ(" +
          (-9 + 6 * pull + 0.026 * f) +
          "deg) rotateY(" +
          rotation +
          "deg) rotateX(" +
          (15 - 11 * pull) +
          "deg) scale(" +
          (zoom * landed) / 3 +
          ")",
      }}
    >
      {/* A machined, stepped frame around the unaltered mobile screenshot. */}
      {Array.from({ length: 16 }, (_, i) => (
        <AbsoluteFill
          key={i}
          style={{
            transform: "translateZ(" + (i - 16) + "px)",
            background:
              "linear-gradient(156deg,#f7fcff,#4b617d 9%,#adc0cf 28%,#223854 58%,#cbdcea 82%,#30455b)",
            borderRadius: 147,
            boxShadow: i === 0 ? "15px 44px 106px #000b" : "none",
          }}
        />
      ))}
      <AbsoluteFill
        style={{
          padding: 39,
          background: "linear-gradient(122deg,#141b27,#02040a 32%)",
          borderRadius: 147,
          boxShadow:
            "inset 0 0 0 6px #dce5f6,inset 0 0 0 12px #414e61,inset 0 0 0 18px #202833",
        }}
      >
        <div
          style={{
            position: "relative",
            background: "#000610",
            borderRadius: 111,
            overflow: "hidden",
            width: 1170,
            height: 2532,
          }}
        >
          <Screen file="dashboard-mobile" mobile />
          <Screen
            file="privacy-mobile"
            mobile
            style={{ opacity: ramp(f, 89, 93) }}
          />
          <div
            style={{
              position: "absolute",
              top: 108,
              left: 921,
              width: 300,
              height: 300,
              borderRadius: 300,
              border: "3px solid #d5faff",
              background: "#9ad7ff50",
              scale: 0.22 + ring,
              translate: "-50% -50%",
              opacity: ramp(f, 79, 87) * (1 - ring),
            }}
          />
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(" +
                (136 + rotation) +
                "deg, #cbe8ff14, transparent 37%,transparent 71%,#a7d6ff0b)",
            }}
          />
        </div>
      </AbsoluteFill>
    </div>
  );
}

export function Privacy() {
  const f = useCurrentFrame();
  const fade = 1 - ramp(f, 160, 178);
  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse at 70% 66%,#15477c 0%,#071933 47%,#010610 78%)",
      }}
    >
      <AbsoluteFill style={{ opacity: fade }}>
        <Field opacity={0.23} power={1.32} at={936} />
        <Phone />
        <div
          style={{
            position: "absolute",
            left: 143,
            top: 325,
            ...display,
            fontSize: 103,
          }}
        >
          <div
            style={{
              ...enter(f, 1, 25),
              width: 89,
              height: 103,
              marginBottom: 15,
              color: ice,
            }}
          >
            <LockKeyhole size={83} strokeWidth={1.65} />
          </div>
          <Interactive.Div name="Hosting" style={enter(f, 7, 30)}>
            Self-hosted.
          </Interactive.Div>
          <Interactive.Div
            name="Privacy"
            style={{ ...enter(f, 56, 84), ...skyText }}
          >
            Private by default.
          </Interactive.Div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ ...center, background: ink, opacity: 1 - fade }} />
    </AbsoluteFill>
  );
}
