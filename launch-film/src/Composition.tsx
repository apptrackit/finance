import { AbsoluteFill, Sequence, staticFile, Track } from "remotion";
import { Audio } from "@remotion/media";
import "@fontsource-variable/inter/standard.css";
import { Overview, Reveal, Scatter, Signature } from "./Identity";
import { Flow, Holdings, Portfolio } from "./Money";
import { Calendar, Assistant, Privacy } from "./Outlook";
import { Accounts } from "./Accounts";
import { ink } from "./Art";

export function Launch() {
  return (
    <AbsoluteFill
      style={{
        background: ink,
        color: "#f7faff",
        fontFamily: '"Inter Variable", sans-serif',
        fontVariationSettings: '"opsz" 32',
        fontSynthesis: "none",
      }}
    >
      <Track name="Picture">
        <Sequence name="Scattered" durationInFrames={165}>
          <Scatter />
        </Sequence>
        <Sequence name="One place" from={165} durationInFrames={120}>
          <Reveal />
        </Sequence>
        <Sequence name="Currencies" from={285} durationInFrames={120}>
          <Accounts />
        </Sequence>
        <Sequence name="Net worth" from={405} durationInFrames={135}>
          <Overview />
        </Sequence>
        <Sequence name="Money Map" from={540} durationInFrames={120}>
          <Flow />
        </Sequence>
        <Sequence name="Allocation" from={660} durationInFrames={75}>
          <Holdings />
        </Sequence>
        <Sequence name="Investment history" from={735} durationInFrames={105}>
          <Portfolio />
        </Sequence>
        <Sequence name="Upcoming payments" from={840} durationInFrames={120}>
          <Calendar />
        </Sequence>
        <Sequence name="Assistant over MCP" from={960} durationInFrames={180}>
          <Assistant />
        </Sequence>
        <Sequence name="Privacy" from={1140} durationInFrames={180}>
          <Privacy />
        </Sequence>
        <Sequence name="Signature" from={1320} durationInFrames={120}>
          <Signature />
        </Sequence>
      </Track>
      <Audio
        name="One View • Music and sound design"
        src={staticFile("one-view.wav")}
        durationInFrames={1440}
      />
    </AbsoluteFill>
  );
}
