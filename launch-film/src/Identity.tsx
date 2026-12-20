import {
  AbsoluteFill,
  Interactive,
  useCurrentFrame,
  staticFile,
} from "remotion";
import { Video } from "@remotion/media";
import { Layers } from "lucide-react";
import {
  Browser,
  center,
  display,
  enter,
  Field,
  ice,
  night,
  out,
  ramp,
  skyText,
} from "./Art";

export function Scatter() {
  const f = useCurrentFrame();
  const leave = ramp(f, 103, 121);
  return (
    <>
      <Video name="Card choreography" src={staticFile("cards.mp4")} muted />
      <div
        style={{
          position: "absolute",
          top: 403,
          left: 130,
          ...display,
          fontSize: 119,
          opacity: 1 - leave,
          translate: -leave * 156 + "px",
        }}
      >
        <Interactive.Div name="Opening" style={enter(f, 27, 51)}>
          Your money
        </Interactive.Div>
        <Interactive.Div
          name="Payoff"
          style={{ ...enter(f, 53, 76), ...skyText }}
        >
          is everywhere.
        </Interactive.Div>
      </div>
    </>
  );
}

export function Reveal() {
  const f = useCurrentFrame();
  const cut = ramp(f, 106, 121);
  return (
    <AbsoluteFill style={{ scale: 1 + cut * 0.24, opacity: 1 - cut }}>
      <Video name="Cast emblem" src={staticFile("emblem.mp4")} muted />
      <div
        style={{
          position: "absolute",
          left: 750 + 442 * (1 - ramp(f, 34, 68, (t) => t * t * (3 - 2 * t))),
          top: 424,
          translate: "0 " + -38 * ramp(f, 62, 81) + "px",
        }}
      >
        <Interactive.Div
          name="Wordmark"
          style={{
            ...display,
            fontSize: 216,
            fontWeight: 615,
            ...enter(f, 48, 70, 32),
          }}
        >
          Finance
        </Interactive.Div>
        <Interactive.Div
          name="Introduction"
          style={{
            ...enter(f, 63, 86, 24),
            fontWeight: 450,
            fontSize: 56,
            letterSpacing: "-.024em",
            color: "#b9cff1",
            marginLeft: 12,
          }}
        >
          One place for it all.
        </Interactive.Div>
      </div>
    </AbsoluteFill>
  );
}

function Wheels({ t }: { t: number }) {
  return (
    <div
      style={{
        display: "flex",
        height: 229,
        fontSize: 220,
        fontWeight: 575,
        letterSpacing: "-.032em",
        fontVariantNumeric: "tabular-nums",
        lineHeight: "229px",
        overflow: "hidden",
      }}
    >
      <div style={{ marginRight: 9 }}>€</div>
      {[4, 2, 4, 8, 0]
        .map((n, i) => {
          const p = ramp(t, 5 + i * 1.35, 27 + i * 2.7, out);
          return (
            <div key={i} style={{ width: 141, textAlign: "center" }}>
              <div
                style={{
                  transform: "translateY(" + -p * (6 + i) * 229 + "px)",
                }}
              >
                {Array.from({ length: 7 + i }, (_, j) => (
                  <div key={j} style={{ height: 229 }}>
                    {(n + 10 + j - 6 - i) % 10}
                  </div>
                ))}
              </div>
            </div>
          );
        })
        .flatMap((a, i) =>
          i === 2
            ? [
                <div key="comma" style={{ width: 53 }}>
                  ,
                </div>,
                a,
              ]
            : [a],
        )}
    </div>
  );
}
export function Overview() {
  const f = useCurrentFrame();
  const zoom = ramp(f, 54, 90);
  const exit = ramp(f, 122, 136);
  const scale =
    1.145 + 2.52 * (1 - zoom) ** 2 + 0.08 * exit - 0.00065 * (f - 90);
  const x = 960 + scale * (720 - 366) * (1 - zoom);
  const y = 608 + scale * (480 - 154) * (1 - zoom) - 18 * zoom - 120 * exit;
  const title = 1 - ramp(f, 59, 69);
  return (
    <AbsoluteFill style={{ background: night }}>
      <Field
        power={1.3 - 0.96 * ramp(f, 0, 24)}
        opacity={0.74 * (1 - zoom) + 0.2 * zoom}
        at={535 + 313 * ramp(f, 2, 27)}
      />
      <div
        style={{
          opacity: title,
          transform: "scale(" + (1 - 0.2 * zoom) + ")",
          position: "absolute",
          inset: 0,
        }}
      >
        <AbsoluteFill style={{ ...center }}>
          <div
            style={{
              ...enter(f, 0, 16, 30),
              display: "flex",
              alignItems: "center",
              gap: 22,
              color: ice,
              letterSpacing: "-.024em",
              fontWeight: 520,
              fontSize: 54,
            }}
          >
            <Layers size={53} strokeWidth={1.6} />
            Net worth
          </div>
          <div style={enter(f, 4, 17, 50)}>
            <Wheels t={f} />
          </div>
          <Interactive.Div
            name="Scope"
            style={{
              ...enter(f, 18, 38, 27),
              fontSize: 47,
              fontWeight: 440,
              letterSpacing: "-.034em",
              marginTop: 27,
              color: "#cce2ff",
            }}
          >
            Across accounts and currencies.
          </Interactive.Div>
        </AbsoluteFill>
      </div>
      {f >= 55 ? (
        <Browser
          file="dashboard-desktop"
          x={x}
          y={y}
          zoom={scale}
          rx={2 * zoom}
          ry={-3.5 * zoom + 0.046 * (f - 95) * zoom}
          opacity={ramp(f, 62, 69)}
        >
          {/* Reveal the actual income and expense bars. */}
          <div
            style={{
              position: "absolute",
              background: "#0a203d",
              left: 462 + 818 * ramp(f, 67, 103, out),
              right: 125,
              top: 276,
              height: 12,
            }}
          />
          <div
            style={{
              position: "absolute",
              background: "#0a203d",
              left: 462 + 408 * ramp(f, 72, 109, out),
              width: 408 * (1 - ramp(f, 72, 109, out)),
              top: 312,
              height: 11,
            }}
          />
        </Browser>
      ) : null}
      <AbsoluteFill
        style={{
          opacity: exit,
          background: "linear-gradient(0deg,#edf5ff,#7cb8fc55)",
        }}
      />
    </AbsoluteFill>
  );
}

export function Signature() {
  const f = useCurrentFrame();
  const light = ramp(f, 0, 30, out);
  return (
    <AbsoluteFill
      style={{
        background: "#00050c",
        ...center,
        opacity: 1 - ramp(f, 110, 120),
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 45%,#102b57,transparent 58%)",
          opacity: light,
        }}
      />
      <Field
        power={1.95 - 0.85 * light}
        at={548}
        opacity={0.46 - 0.31 * light}
      />
      <div
        style={{
          position: "absolute",
          display: "flex",
          alignItems: "center",
          gap: 42,
          top: 350,
          transform: "scale(" + (1.22 - 0.22 * light) + ")",
          opacity: light,
        }}
      >
        <div
          style={{
            width: 235,
            height: 235,
            display: "grid",
            placeItems: "center",
            borderRadius: 55,
            background:
              "linear-gradient(152deg,#25426a 1%,#050e20 45%,#010610 78%,#123e85)",
            boxShadow:
              "inset 0 0 0 2px #87b4ec80,inset 0 3px 4px #dceeffaa,0 30px 60px #01061388",
          }}
        >
          <svg viewBox="0 0 164 200" width={111} fill="white">
            <path d="M0 0H164V46H46V91H118V137H46V200H0Z" />
          </svg>
        </div>
        <Interactive.Div
          name="Final wordmark"
          style={{
            ...display,
            fontSize: 220,
            fontWeight: 600,
            ...enter(f, 5, 27, 36),
          }}
        >
          Finance
        </Interactive.Div>
      </div>
      <Interactive.Div
        name="Source"
        style={{
          position: "absolute",
          top: 662,
          color: "#c4dbff",
          fontSize: 46,
          letterSpacing: "-.028em",
          fontWeight: 460,
          ...enter(f, 24, 51, 24),
        }}
      >
        github.com/apptrackit/finance
      </Interactive.Div>
    </AbsoluteFill>
  );
}
