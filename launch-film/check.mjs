// Technical QC for a delivery master. Run with node check.mjs [file].
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const movie = process.argv[2] ?? "Finance.mp4";
const probe = (file) =>
  JSON.parse(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-show_streams", "-of", "json", file],
      { encoding: "utf8" },
    ),
  ).streams;

const streams = probe(movie);
const video = streams.find((s) => s.codec_type === "video");
const audio = streams.find((s) => s.codec_type === "audio");
assert.equal(streams.length, 2);
assert.equal(video.codec_name, "h264");
assert.equal(video.pix_fmt, "yuv420p");
assert.equal(video.color_space, "bt709");
assert.deepEqual(
  [video.width, video.height, video.avg_frame_rate, video.nb_frames],
  [1920, 1080, "30/1", "1440"],
);
assert.equal(+video.duration, 48);
assert.equal(audio.codec_name, "aac");
assert.equal(audio.channels, 2);
assert.equal(+audio.sample_rate, 48000);
assert.ok(Math.abs(audio.duration - video.duration) < 1 / 30);
assert.ok(Math.abs(audio.start_time - video.start_time) < 1 / 30);
assert.equal(+probe("public/one-view.wav")[0].duration, 48);
for (const [file, frames] of [
  ["cards", 165],
  ["emblem", 120],
  ["allocation", 75],
]) {
  const [plate] = probe("public/" + file + ".mp4");
  assert.equal(+plate.nb_frames, frames);
  assert.equal(plate.avg_frame_rate, "30/1");
}
execFileSync(
  "ffmpeg",
  ["-nostdin", "-v", "error", "-xerror", "-i", movie, "-f", "null", "-"],
  { stdio: "inherit" },
);
console.log(
  "Full decode passed. 1440 frames, 1920 × 1080, 30 fps, 48 kHz stereo. Picture and audio agree within a frame.",
);
