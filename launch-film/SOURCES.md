# Sources and rights

The film uses original motion graphics and sound, Finance’s own identity and interface, and two redistributable design libraries. No stock footage, commercial music, downloaded sound effects, third-party bank logos, voice recordings or third-party samples are embedded.

| Material | Origin and terms |
| --- | --- |
| Product, name, interface and mark | Finance in this repository at commit `37f7b6a`. [The installed app icon](../client/public/web-app-manifest-512x512.png) supplies the shape of the F. The 3D version and wordmark treatment are specific to this film. [App](../client/src/App.tsx) and [theme tokens](../client/src/index.css) supply the UI and color direction. The project owner supplied the product for promotion. |
| Captures | [Local build and capture](capture/screens.mjs) with an [invented ledger](capture/fixtures.mjs). No production data. Company names and tickers within holdings describe fictional positions. They imply no affiliations. Category symbols are part of the rendered app. |
| Type | [Inter](https://rsms.me/inter/) via `@fontsource-variable/inter` 5.3.2, [SIL Open Font License 1.1](licenses/Inter.txt). The film uses the variable display cut. |
| Icons | [Lucide](https://lucide.dev/license) via `lucide-react` 1.94.0 and the app’s bundled icons. [ISC and Feather MIT notices](licenses/Lucide.txt). Retain notices with source distributions. |
| Cards, icon, allocation ring | Original [Metal scene](design/objects.metal), [renderer](design/render.m) and [encode script](design/build.sh). Procedural camera, lights, surfaces, geometry and engraving. The cards are illustrative and carry no institution names or real credentials. |
| “One View” | Original stereo instrumental, synthesized instruments and effects created in [score.py](soundtrack/score.py). Every sound is generated locally from oscillators, impulse responses and seeded noise. The master contains no third-party sample or licensed track. |
| Other motion | Original React, CSS and SVG in [src](src/). The design includes a movement study of the app’s Money Map and an illustrative conversation with an external assistant. |

## Production tools

[Remotion](https://www.remotion.dev/docs/license/pricing) 4.0.550 is used under the free individual/small-team tier. The render command assumes eligibility as an individual or company of up to three people. Review eligibility for a different production team. No paid render service or account was used. The [official skills](https://github.com/remotion-dev/skills) informed production and are unnecessary for playback or re-rendering.

The generators use [NumPy](https://numpy.org/), [SciPy](https://scipy.org/), [Apple Metal](https://developer.apple.com/metal/), [FFmpeg](https://ffmpeg.org/), [Playwright](https://playwright.dev/) and local Chrome. They are tools, with no executable binaries distributed here. Runtime and build dependencies are pinned in the lockfile. The required notices for the design assets accompany this source.
