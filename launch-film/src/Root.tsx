import { Composition } from "remotion";
import { Launch } from "./Composition";

export const RemotionRoot = () => (
  <Composition
    id="Finance"
    component={Launch}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={1440}
    defaultProps={{}}
  />
);
