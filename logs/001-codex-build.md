# Hey Nora v1 build record

Built on Ubuntu on 2 December 2026 with Node 18.19.1 and npm 9.2.0. The existing Ollama and Vui answered read-only readiness checks before the build. Ollama listed one model, `qwen3.5:4b`. Vui reported Maeve loaded and `fwhisper.distil-small.en` selected.

## What was built

- A Vite 5 and TypeScript page with locally bundled Inter and Cormorant Garamond, the supplied logo, and a Three.js stage. The live scene loads the 18,810,608-byte VRM. Character switching supports file selection and drop. The Settings card uses the approved bust image.
- A mono PCM voice loop, subtitles, conversation history, type-instead form, speech interruption, Stop, personality instructions, voice sample, playback speed, engine model selectors, and Vui memory clearing.
- A Node web server with loopback HTTP on 8088 and optional certificate-based HTTPS on 8445. The server forwards realtime traffic and the specific HTTP operations the page uses. Browser clients receive a readable busy message when Vui rejects a second session.
- Rootless install, start, stop, status and uninstall scripts. A small supervisor tracks the children it started. It can use existing engines or launch student-installed private copies. The user unit is supplied as a template.
- A beginner guide, MIT code licence, third-party attributions, four browser screenshots and a reusable short voice smoke test.

## Decisions and integration findings

1. Used `Ready` for the initial state as specified. The page opens with the approved Nora greeting. The rainbow and name questions in the screenshots came from browser test input. Page load alone requests neither a microphone nor a voice session.
2. Kept the header, full-body stage, right-hand chat, gold mic and footer together at the requested desktop height. The phone uses a waist-up camera and a single-column stage. The conversation and type-instead control are reachable immediately below the phone layout. A tall Settings drawer scrolls and keeps Done accessible.
3. Loaded the model and fonts locally. The supplied VRM retains its own appearance, outfit, embedded credit and licence. An imported character stays in the tab for that visit. The guide also explains how to change the installed default.
4. Used the browser’s native audio clock and explicitly converted capture to 24 kHz. Playback uses the same PCM processing code for AudioWorklet and its main-thread fallback. The initial headless audio-worklet startup stalled. Requiring an audio context at 24 kHz also made device testing unreliable. The fallback and native-rate converter were exercised with actual browser audio callbacks.
5. The realtime adapter advertises checkpoint-keyed cache filenames on this installation. Its `maeve.pt` lookup differs from the loader used by Vui at startup. When the literal preset is absent from the realtime list, the app verifies that the engine already has Maeve ready. It then preserves that voice and sends Nora’s session instructions. Speed changes affect buffered playback immediately.
6. Vui sometimes completed a follow-up with an empty transcript and zero audio. The app now retries that specific outcome once in a fresh session. It restores the preceding messages before requesting the reply. A real two-question run exercised this recovery. A second-tab rejection, an explicit Stop and an ordinary completed reply each have separate handling.
7. The memory preference changes Nora’s session instructions. This Vui revision lacks an enforced realtime memory-off control. Its documented **Tool check** flag exists in Settings, but the checked-out voice path calls the independent thoughts worker without checking it. The page and guide disclose that the engine can still save facts. Forget everything calls the actual Vui memory-clear route after confirmation. Its destructive action was tested against a browser fixture.
8. The app reused the existing services during this build. The fresh-install branch uses a private runtime directory so the provided vendor tree and model directory need no setup changes. The owner can generate a LAN certificate outside the repository. The supplied user unit was rendered under a temporary directory for validation.
9. Kept the explicitly requested owner branding and model credit. Public project and licence references remain in the approved inputs. Installation paths, certificates, local model caches and runtime logs are excluded from publication.

## Commands and observations

| Command or test | Observed outcome |
| --- | --- |
| Read `docs/SPEC.md`, the three mockup HTML files, the main-screen PNG, Vui README and docs, then inspected the corresponding realtime, memory, model and prompt handlers | Confirmed the single-tenant flow, current preset, payload shapes, global model selectors and memory limitation. |
| `cd web && npm install` | The sandbox’s default npm cache was read-only. A temporary npm cache worked. No system package was installed. |
| `npm_config_cache=/tmp/hey-nora-npm ./scripts/install.sh` | Installed 39 packages, TypeScript passed and Vite built the production app. The installer printed “Using the running Ollama”, “Using the running Vui” and “Install complete”. Vite reported the size advisory for the Three.js bundle. |
| `./scripts/start.sh`, `./scripts/status.sh`, `./scripts/stop.sh`, then another start | Status changed from stopped to running, then stopped and running again. Both existing engines reported ready throughout the lifecycle checks. `curl -fsS http://localhost:8088/health` returned `Hey Nora is running`. |
| Temporary scripted realtime client with synthesized speech, PCM16 silence and 100 ms packets | Vui emitted speech-start, speech-stop, four ASR deltas, a completed input transcript, two output transcript deltas, 73 audio deltas and a completed response. Received 288,000 PCM bytes. The recognizer misheard parts of the synthetic input. A concurrent raw upgrade returned HTTP 409. The clients closed. |
| `node web/test/voice.mjs` | Sent three silence packets and a typed introduction request. Received 207,360 PCM bytes. The reply introduced the speaker as Nora. The test closed its socket. |
| Playwright in headless Chromium, first with a synthesized microphone stream and then with a 44.1 kHz WAV as Chromium’s capture device | The second browser tab showed “Nora is already talking in another tab”. A run produced two cancellation requests, one when speaking over a typed reply and one from Stop. Stop returned to Listening. The file-device run measured 63 mic packets and a nonzero peak, and displayed live ASR and reply text alongside reply audio. |
| Repeated overlapping-speech tests | Interruption was observable. Follow-up recognition and audio after an interruption varied between runs. Some scripted overlaps timed out waiting for VAD, the committed transcript or the next spoken response. Human conversation in the room and audible speaker quality remain unverified. |
| Browser animation sampling | All five vowel weights rose above zero during reply audio. An observed blink reached 0.959, and relaxed and happy expressions both activated. Raw head, spine and hair-bone quaternions changed between idle samples. |
| Browser Settings tests | Teacher changed the live session instructions. Faster changed the speed setting. Maeve’s sample played. A corrupt character was rejected, the supplied VRM was selected through the file input, and selecting Nora restored the default. A fixture with two models received the selected model via POST. A separate fixture received the memory-clear request. No installed model or stored memory was changed by those fixture tests. |
| PCM checks using the built converter with 22.05, 24, 44.1, 48 and 96 kHz input | Every second of input produced ten 4,800-byte little-endian packets. Changing speed halfway through a buffer shortened its remaining playback by the expected amount. Flushing produced silence. |
| `bash -n` on each shell script, `node --check web/heynora-web.mjs`, and `systemd-analyze --user verify` on a rendered temporary unit | Shell and JavaScript syntax checks passed. Unit validation caught quotes around WorkingDirectory. The corrected template passed with an isolated temporary runtime directory. No unit was installed, enabled or started. |
| `scripts/uninstall.sh` in a disposable layout | Removed the disposable installation outputs and retained its character directory and model-cache directory. A fresh multi-gigabyte download and system reboot were outside the live test. |

Final checks found no listeners on 8088 or 8445. Status reported Hey Nora stopped, Ollama ready and Vui ready. The optional TLS listener was not exercised on a phone. The scoped publication scan covered 30 text files, and the four saved PNG dimensions matched their requested viewports.

## Screenshot comparison

| View | Evidence | Comparison with the approved design |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Main](screenshots/desktop.png) | Gold title, logo, GPU pill, full-body live avatar, circular spotlight, floor shadow, subtitle, right-hand transcript and mic row. The stage scales down from the taller HTML reference. |
| Desktop Settings, 1280 × 800 | [Settings](screenshots/desktop-settings.png) | The 480 px drawer uses the selected character card, dashed import card, Maeve panel, speed slider, gold personality chip and model controls. Lower controls scroll into view. |
| Phone, 390 × 844 | [Main](screenshots/phone.png) | Compact logo and menu, bust camera, subtitle, large centered mic, and Wi-Fi wording. |
| Phone Settings, 390 × 844 | [Settings](screenshots/phone-settings.png) | The same controls reflow to the phone width. The personality chips wrap and the drawer scrolls vertically. |

The browser requested page resources only from the app origin during the live screenshot run. The screenshots show generated replies. In one rainbow exchange the local model incorrectly placed red at the bottom of a primary rainbow.

## Fix round 1

- **R1 · Resting pose.** Lowered each upper arm from 1.20 to 1.39 radians from the T-pose, brought the arms slightly forward, and bent the elbows. The arms follow the same breathing phase as the spine. In the desktop capture the hands hang beside the skirt at thigh level. [Main view, 1280 × 800](screenshots/desktop-fix1.png)
- **R2 · Memory.** Replaced the switch with a sentence describing the details Nora can save on this PC and what erasing them does. Removed the preference from session instructions, browser-storage handling and the guide. A fixture seeded with the old off value opened with the current instructions. Declining Forget everything made zero requests. Confirming it sent one POST to the fixture for `/memories/clear`. [Settings, 1280 × 800](screenshots/desktop-settings-fix1.png)
- **R3 · Home network.** Quick Guide step 9 covers the self-signed certificate, both TLS variables in `web.env`, manual and service startup, the other device’s URL, browser trust and microphone permission, and the home-network firewall rule. Ran the README certificate commands with a temporary output directory. Using the generated certificate and environment file, curl verified the HTTPS health endpoint on 8445 by both PC name and LAN address. Both requests originated on the host. A separate phone was not tested.
- **R4 · Interruption.** The previous cancellation filter forgot an ID at `response.done`. Audio and assistant transcripts now require the active response ID. Stop and speech interruption clear that ID and flush queued PCM immediately. A lightweight Node fixture delivered late packets before and after completion, a stale completion during a newer reply, cancellation before a response ID arrived, and Stop during buffered playback. All assertions passed, including silence after flushing and acceptance of the next reply. The fixture recorded four cancellation sends and four flushes. It exercised the client’s event handler and PCM processor. Live recognition of overlapping speech remains unverified this round.
- **R5 · Shared PC.** Immediately before the single headless launch, `free -m` reported **3,850 MB available**. One Chromium page took the two requested desktop screenshots and the browser closed immediately. The test web server then exited. `ss` showed no listeners on 8088 or 8445, and `./scripts/status.sh` reported Hey Nora stopped, Ollama ready and Vui ready.

`cd web && npm run build` passed TypeScript checking and the Vite production build. Vite reported its existing bundle-size advisory. The publication scan covered 26 text files and found zero matches in its credential, email, account-home and private-network-address checks.

**Public build dependency.** The successful build used this worktree. The existing Vite configuration copies the Settings portrait from `docs/mockup/nora-3d-bust.png`, which `git check-ignore` confirms is excluded from a public checkout.

## Acceptance

| Spec item | Result | Evidence |
| --- | --- | --- |
| Page loads Nora in 3D at localhost. Mic → Maeve voice, subtitles and transcript | PASS | Browser loaded the VRM, streamed file-backed mic input, and received real transcript and PCM reply events. Vui reported Maeve loaded. Physical mic and speaker quality were outside the headless test. |
| Lips, blinks, hair, head and expression changes | PASS | Five measured audio-driven visemes, blink and mood weights, plus changing head, spine and spring-bone rotations. R1 places the hands beside the thighs in the new desktop capture. |
| Interrupting, Stop and the text box work | PASS | A complete run recorded speech-start cancellation and button cancellation. Typed messages received spoken replies. R4 verified stale packets stay silent and leave the current caption intact, including after response completion. Earlier live tests showed intermittent follow-up recognition. |
| Settings change personality, model and speed live | NOT TESTABLE HERE | Live Teacher update and playback-speed checks passed. The real engine listed only one model. A second choice and its POST were verified with a fixture. |
| Start, stop and status work. Services survive reboot. Other PC services untouched | NOT TESTABLE HERE | Manual lifecycle passed and the unit template validated. Reboot and user-unit activation were reserved for the owner. Both pre-existing engines stayed ready. |
| Repo contains no secrets or private machine/account information | PASS | Searched publication text for credential patterns, email, local account paths and private network addresses. No matches. Inspected the supplied VRM attribution and checked PNGs for author, location, comment and EXIF fields. Required public branding and upstream URLs remain. |
| Memory description and confirmed Forget everything (revised by R2) | PASS | The desktop capture shows the local-memory explanation and erase button. The fixture verified both confirmation outcomes. |
| Home-network Quick Guide (R3) | PASS | Step 9 documents setup and use. Verified trusted TLS by PC name and LAN address on the host. |
| Screenshot limits for fix round 1 (R5) | PASS | 3,850 MB available before launch. One browser, one page, two 1280 × 800 captures. |

## Task 04

- Ran `./scripts/install.sh` in the project with a temporary npm cache. It installed 39 web packages, passed TypeScript checking and built the app with Vite in 1.63 seconds. It reported “Using the running Ollama”, “Using the running Vui” and “Install complete”. Image 11 shows an excerpt of that output. Image 12 shows the full output of `./scripts/status.sh`. Both terminal images are 1280 pixels wide.
- Immediately before the headless launch, `free -m` reported **3,763 MB available**. Used device scale factor 1 and `taskset -c 0,1`. One Chromium page visited the running app on port 8088. It waited for the VRM, captured all eight app views and closed. Desktop captures are 1280 × 800 and phone captures are 390 × 844.
- Typed “Hi Nora! What's your name?” and captured Nora speaking with her reply in the subtitle and conversation panel. Selected Storyteller and sent “Tell me a very short story about a brave little cat”. The capture observed the Storyteller session update and the real reply about a tabby bringing a lost ball back to his friends. The two prompts produced 1,566,720 bytes of streamed PCM audio in total. The phone talking image shows the story during playback.
- Added the ten public PNGs to `docs/images/` and linked them from the matching QUICK GUIDE steps, with a small Ready preview near the top. Visually reviewed the images and checked all ten filenames, PNGs, dimensions and README references.
- Cloned the local repository at commit `61d9f82` into `/tmp/hn-fresh`. In the clone’s `web/` directory, `npm ci` installed 39 packages and `npm run build` succeeded in 1.70 seconds. The Vite bundle-size advisory also appeared. The three files in `dist/assets/` matched their committed sources byte for byte.

  | Built asset | Bytes |
  | --- | ---: |
  | `nora.vrm` | 18,810,608 |
  | `logo-mark.svg` | 1,360 |
  | `nora-portrait.png` | 191,283 |

  The committed portrait now builds from `assets/`, resolving the public-checkout dependency recorded in Fix round 1. Removed the temporary clone and verified its path was absent. The final status check reported Hey Nora running, Ollama ready and Vui ready.

## Fix round 2

The earlier engine log contains two user turns for the single cat prompt and two generated stories, first Barnaby and then Mittens. The earlier browser trace recorded three completions for two typed prompts. The app had automatically submitted the cat prompt again after an empty completion while the first generation could still deliver speech. Vui labels outgoing speech chunks with the response active when they arrive.

- **F1.** The stage reserves a constant space for the subtitle. The bubble shows up to three 24-pixel lines on desktop and four on phone. As the reply grows, the last line stays visible. The conversation keeps the full text. At 1280 × 800 the story wrapped to four lines and the bubble displayed the last three. At 390 × 844 it wrapped to eight and displayed the last four. The last word was fully within the bubble at both widths. The stage bounds, canvas bounds, camera position, aspect ratio and field of view matched the Ready measurements at each width. The desktop canvas measured 806 × 384 and the phone canvas 316 × 360.
- **F2.** Removed automatic resubmission. Before a follow-up typed request, the app opens a fresh Vui connection after closing its previous one, restores conversation history, and sends one response request. Only a typed request or committed microphone input can open a reply in the UI. The subtitle and assistant message use the active response ID. Speech phrases get their word spacing at the chunk boundary. An unspaced final transcript from Vui preserves those spaces.
- **F3.** All four personalities share the instruction to stay family-friendly and never guess the user's location, age or name. In the live greeting Nora introduced herself and asked how the user felt.
- **Checks.** `cd web && npm run build` passed TypeScript and Vite. Vite reported its existing bundle-size advisory. A Node event fixture checked all four instruction sets, reused item IDs, stale audio and transcripts, cancellation, microphone response ownership, an empty completion with no resend, and “Ho hum! in” after the final transcript arrived. All assertions passed.
- **Live capture.** Immediately before launch, `free -m` showed **3,577 MB available**. One Chromium browser ran on CPUs 0 and 1 at device scale factor 1. The Storyteller settings update was acknowledged before the cat prompt, with the response count still at one. The two original prompts produced two response requests, two distinct response IDs, two completions and 971,520 bytes of PCM. The engine log showed one greeting and one story about Pip moving a rock to free his friend. Each full conversation bubble matched the transcript chunks for its own ID after accounting for spaces.
- **Pictures.** Visually checked the desktop greeting, desktop story and phone story. Both talking pictures show the talking status with a readable subtitle. The desktop story shows the ending in the subtitle and the whole story in the panel. Replaced only images 14, 16 and 19. The other seven tutorial PNGs retained their original SHA-256 checksums. The browser closed, and `./scripts/status.sh` reported Hey Nora running, Ollama ready and Vui ready.

## Task 06

- Updated the README hardware section to recommend 12 GB of VRAM or more. The supplied RTX 3090 measurements were about 6.3 GB for the voice engine and 4.2 GB for the language model, about 10.5 GB total. The reference PC also had about 8 GB of free system RAM. Cards with less than 12 GB of VRAM are untested.
- Immediately before launch, `free -m` showed 3,377 MB available. One Chromium page ran under `taskset -c 0,1` at device scale factor 1 against the running app on port 8088. It waited for the 3D character to load, captured the five requested views, and closed. It opened zero voice WebSockets.
- Visually checked images 13, 15 and 17 at 1280 × 800 and images 18 and 20 at 390 × 844. Both main views show Nora with the Ready status and full greeting subtitle. Both Settings views show Character and Voice at the top. Image 17 shows the gold outline around “Add your own character”.
- Verified the dimensions and SHA-256 checksums of the published PNGs. The fresh phone Settings capture was byte-for-byte identical to the previous image 20. The five tutorial images outside this task retained their original checksums. After capture, `./scripts/status.sh` reported Hey Nora running, Ollama ready and Vui ready.
