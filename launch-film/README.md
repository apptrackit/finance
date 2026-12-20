# Finance — One View

[Watch the 48-second film](Finance.mp4) · [Poster](poster.png) · [Stereo soundtrack](public/one-view.wav) · [Sources and licenses](SOURCES.md)

![Finance. One place for it all.](poster.png)

Three accounts in two currencies. Four holdings. Three payments still to come. One question ties the film together. **What’s left after my bills?**

The master is a 16∶9 H.264 MP4 in Rec. 709 with 48 kHz stereo AAC. The score, motion and typography carry the story without narration. The film uses the real desktop Dashboard and Investments views, plus both states of the mobile privacy control. Every financial figure is fictional.

## Play, edit or render

Use Node 22.23.2. Run these commands from this directory. This is a standalone npm project with its own lockfile outside the app workspaces.

```sh
npm ci
npm run dev
```

Open **Finance** in Remotion Studio. The Picture track has eleven named sequences. Select a shot in the timeline to inspect it. Edit timing in [Composition.tsx](src/Composition.tsx), format and length in [Root.tsx](src/Root.tsx), and typography, easing and screen framing in [Art.tsx](src/Art.tsx). Programmatic layers such as counters, dates, ribbons and the phone camera are edited in source. The encoded 3D shots and mastered WAV have separate generators below.

```sh
npm run lint       # ESLint, TypeScript and accounting checks on the fixtures
npm run preview    # half-size draft in out/preview.mp4
npm run render     # replace Finance.mp4 with the full master
npm run poster     # regenerate the still at frame 257
npm run check      # FFprobe stream checks and full FFmpeg decode
```

All inputs live in [public](public/). The first render may download Remotion’s browser. No app installation, credentials, API connection or paid rendering service is needed to edit with the supplied assets. See [production tools and eligibility](SOURCES.md#production-tools) before re-rendering with a larger team.

## Edit map

| Start | Picture | Editable source |
| --- | --- | --- |
| 0 s | Six cards separate and stack together | [Identity](src/Identity.tsx), [3D](design/objects.metal) |
| 5.5 s | The app icon turns into view | [Identity](src/Identity.tsx) |
| 9.5 s | Everyday, Savings and Travel resolve into cash | [Accounts](src/Accounts.tsx) |
| 13.5 s | Net worth rolls into the Dashboard | [Identity](src/Identity.tsx) |
| 18 s | Income splits into surplus and spending | [Money](src/Money.tsx) |
| 22 s | A 3D ring introduces the holdings | [Money](src/Money.tsx), [3D](design/objects.metal) |
| 24.5 s | The ring matches the real allocation chart | [Money](src/Money.tsx) |
| 28 s | Internet, electricity and gym payments arrive on the beat | [Outlook](src/Outlook.tsx) |
| 32 s | A connected assistant answers a question | [Outlook](src/Outlook.tsx) |
| 38 s | The mobile dashboard masks its values | [Outlook](src/Outlook.tsx) |
| 44 s | Finance and the repository address | [Identity](src/Identity.tsx) |

## Rebuild individual assets

**Sound.** [The score](soundtrack/score.py) is 24 bars of original music at 120 BPM. One beat is 15 frames. The mixer combines pitched parts, bass, percussion, effects and a stereo room. Each instrument, part, cue, envelope and bus can be changed independently. Use Python 3.13 and the pinned scientific packages.

```sh
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r soundtrack/requirements.txt
npm run score
```

**3D.** On macOS with Metal, Apple command line tools and FFmpeg with libx264, run `npm run plates`. [The renderer](design/render.m) sends supersampled frames directly to FFmpeg. Change the materials and camera in [objects.metal](design/objects.metal). The renderer has its own frame numbers. Run `bash design/build.sh 35 212 350` to inspect one frame from each shot in `review/`.

**App captures.** Only for a reshoot, install the app dependencies at the repository root with `npm ci`, install Chrome, then run `npm run capture` here. [The capture script](capture/screens.mjs) copies the client into a temporary directory, builds with explicit loopback settings, uses isolated browser contexts and handles every request with local files or fixtures. It does not load app secrets, start the API or reset a database. The extra desktop privacy and Money Map captures are available as alternate shots.

## Story checks

- The June 17 ledger uses €3,240 for Everyday, €7,800 for Savings and $1,980 for Travel. At the fictional rate of $1.10 per euro, Travel contributes €1,800. Cash totals €12,840. Investments of €29,640 bring net worth to €42,480.
- The animated [Money Map](../client/src/components/analytics-module/) groups minor expenses for legibility. €4,800 of income covers €1,200 in housing, €393 in groceries and €567 in other spending, leaving €2,640. The [portfolio](../docs/investment-overview.md) ring uses individual holdings. Stocks include two positions.
- [Upcoming payments](../client/src/components/dashboard-module/CashProjection.tsx) leave current cash unchanged. The projected balance subtracts €40, €96 and €49 from €12,840 to reach €12,655.
- The [MCP](../mcp/README.md) exchange illustrates a separate assistant combining account information with upcoming transactions. The question and response are scripted. This is a simple EUR projection, distinct from saved HUF forecast reports. No chat was sent and no bank sync is depicted.
- Self-hosting refers to the [private Cloudflare deployment](../docs/api-access.md). The eye button masks visible figures. The film makes no device-only storage claim.
