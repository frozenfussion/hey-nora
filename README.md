<p align="center">
  <a href="https://github.com/frozenfussion/hey-nora/raw/main/docs/demo/hey-nora-demo.mp4"><img src="docs/demo/hey-nora-demo.gif" alt="Nora answering a question, gesturing while she talks" width="720"></a>
</p>
<p align="center"><b>Hey Nora</b>: a talking 3D companion that runs on your own PC.<br>
<a href="https://github.com/frozenfussion/hey-nora/raw/main/docs/demo/hey-nora-demo.mp4">Download the full 1-minute video with sound</a> (4 MB)</p>

# QUICK GUIDE

Hey Nora is a talking 3D companion. Nora hears you through the mic on your computer or phone. Your PC makes her replies.

**What it looks like**

<img src="docs/images/13-app-ready.png" alt="Nora ready on the desktop" width="480">

**Please note:** this is a fun weekend project, not a finished product. It works, but there is plenty left to improve. See [What we had to fix](#what-we-had-to-fix) and [Still to do](#still-to-do). Feel free to change it and make it better.

1. **Get the project.** Open a terminal in the Hey Nora folder. On a new PC, you can get there with these commands.

   ```bash
   git clone https://github.com/frozenfussion/hey-nora.git
   cd hey-nora
   ls assets/nora.vrm scripts/install.sh
   ```

   **Good result** — You see both file names. Run the rest of the commands in this folder.

2. **Install.** Use the internet for this step and for the first model download.

   ```bash
   ./scripts/install.sh
   ```

   **Good result** — You see `Install complete`. If Ollama and Vui are running already, the installer uses them. On a fresh PC it puts private copies in `.runtime/`. It builds the page in `web/dist/`.

   ![Install command and success message](docs/images/11-terminal-install.png)

3. **Start.** On a fresh PC, keep the terminal open while the brain and voice download.

   ```bash
   ./scripts/start.sh
   ```

   **Good result** — You see `Hey Nora is running at http://localhost:8088`. Open that address on the PC. Nora appears on the stage with a Ready badge.

   ![Nora on stage with the Ready badge](docs/images/13-app-ready.png)

4. **Try one question.**

   ```bash
   curl -fsS http://localhost:8088/health
   ```

   **Good result** — The terminal says `Hey Nora is running`. In the page, tap the gold mic, allow microphone access and say “Hi Nora, what makes a rainbow?” Your words appear, then Nora speaks and her lips move. Start talking during her reply to cut in. **Stop** cuts off her voice and turns the mic off. Tap the mic to talk again. Use **Full body**, **Upper body** or **Face** under Nora, or the mouse wheel, to zoom. Tap the listening mic to mute it. You can also type and press Enter. On a phone, scroll just below the mic controls to open **Conversation · Or type instead…**.

   ![Nora speaking with a subtitle and chat transcript](docs/images/14-app-talking.png)

   For a terminal voice test, close any active chat and run the following.

   ```bash
   node web/test/voice.mjs
   ```

   **Good result** — You see a count of PCM audio bytes and Nora’s short introduction. The test releases the voice connection as soon as it finishes.

5. **Check, stop and restart.**

   ```bash
   ./scripts/status.sh
   ./scripts/stop.sh
   ./scripts/status.sh
   ./scripts/start.sh
   ```

   **Good result** — The first check says `running`, the second says `stopped`, then Nora starts again. Stop followed by start is a restart. The scripts manage the web app and any private engines they launched. Engines already running under their own services keep running.

   ![Status showing Hey Nora running and both engines ready](docs/images/12-terminal-status.png)

6. **Read the log.**

   ```bash
   tail -n 40 logs/heynora-web.log
   ```

   **Good result** — A normal script start includes `Hey Nora listening on port 8088`. For a web app started by the user service, use this command instead.

   ```bash
   journalctl --user -u heynora-web.service -n 40 --no-pager
   ```

   **Good result** — You see the web service’s recent messages once the owner has installed and started it.

7. **Change settings.** Click **Settings**, or the three lines on a phone. Pick **Funny**, **Friendly**, **Teacher** or **Storyteller**. Move **Talking speed**, or use **Play sample** to hear Maeve. **AI model** lists the brain models already installed. **Speech recognition runs on** lets you choose the graphics card or processor when both are available. Click **Done**.

   **Good result** — The selected chip turns gold. Your next answer uses that personality. Speed changes during playback. Model and recognition changes apply to the shared engine. This browser keeps its personality and speed settings.

   ![Character and voice controls in Settings](docs/images/15-app-settings.png)

   To try **Storyteller**, ask “Tell me a very short story about a brave little cat.”

   ![Nora’s reply to the brave little cat story prompt](docs/images/16-app-storyteller.png)

   **Memory** — Nora can save details from your chats on this PC. **Forget everything** asks for confirmation and clears Vui’s saved memories. **Clear** empties the visible conversation. Closing the tab releases the voice session.

8. **Add your own character.** Make a character in VRoid Studio. Export it as **VRM 1.0**. Open **Settings** and click **Add your own character**, or drop the file on that card. Click **Done**.

   ![Add your own character card highlighted](docs/images/17-add-character.png)

   **Good result** — Your character appears on the same stage and moves with Nora’s voice. The file stays in the browser for this visit. Pick the **Nora** card to switch back. For a permanent default, keep a backup of `assets/nora.vrm`, replace it with your exported file of the same name, then run the commands below.

   ```bash
   (cd web && npm run build)
   ```

   **Good result** — The build finishes. Reload the page to see your default character.

9. **Talk from a phone or another computer.** Connect both devices to the same home network. The microphone needs HTTPS. On the PC running Nora, create the self-signed certificate once using the [certificate setup below](#create-the-home-network-certificate). It saves `HEYNORA_TLS_CERT` and `HEYNORA_TLS_KEY` in `~/.config/hey-nora/web.env`. For a manually started app, run these commands in the project folder.

   ```bash
   set -a
   . "$HOME/.config/hey-nora/web.env"
   set +a
   ./scripts/stop.sh
   ./scripts/start.sh
   ```

   If Nora runs as a user service, its owner can restart it to load the same file. On the other device, open `https://<your-pc>:8445`, replacing `<your-pc>` with the name or home-network address printed during setup. Accept the certificate warning for your own PC, then allow the microphone. If the browser requires a trusted certificate, trust the public `web.pem` on that device.

   **Good result** — You see Nora and tapping the mic shows Listening. If the page will not open, allow incoming TCP port 8445 from your home network in the PC’s firewall. Keep router port forwarding off.

   <img src="docs/images/18-phone-main.png" alt="Nora ready on a phone" width="220"> <img src="docs/images/19-phone-talking.png" alt="Nora speaking on a phone" width="220"> <img src="docs/images/20-phone-settings.png" alt="Phone Settings" width="220">

10. **After a reboot.** Sign in, open the project folder and run the commands below.

    ```bash
    ./scripts/status.sh
    ./scripts/start.sh
    ```

    **Good result** — Nora is running again. For automatic start at sign-in, the PC owner can use the user-service template described below.

11. **Uninstall the app.** If the owner installed the optional service, remove it first using the service instructions below.

    ```bash
    ./scripts/uninstall.sh
    ```

    **Good result** — You see `Uninstalled Hey Nora`. Project files, characters, logs, model caches and other services stay on disk. On a fresh install, installing again recreates the private engines.

## Hardware and downloads

We recommend an NVIDIA RTX 30-series or newer graphics card with **12 GB of VRAM or more**. On the reference RTX 3090, the voice engine used about 6.3 GB and the language model used about 4.2 GB, for about 10.5 GB of VRAM in total. Hey Nora also used about 8 GB of system RAM, so keep that much free. Cards with less than 12 GB of VRAM are untested.

Use x86-64 Ubuntu, a working NVIDIA driver, a microphone, speakers or headphones, and a browser with WebGL 2 and Web Audio. Close other GPU workloads if memory runs low. Leave room for several gigabytes of weights, Python wheels and the voice runtime. More space is needed during installation.

The scripts use Bash, Python 3, curl, git, tar, zstd, flock, Node 18.19.1 or newer, and npm. The fresh voice install uses uv to obtain Python 3.12 and the packages in Vui’s lockfile. The optional phone connection uses OpenSSL. A fresh start downloads Qwen through Ollama and voice and recognition weights as needed. Once downloaded, the page, fonts, character, speech and language model all run locally. A newly selected recognition model may need its own first download.

## Create the home-network certificate

Use HTTPS for the phone’s mic. The desktop address `localhost` always means the device you are holding. On the PC, generate a self-signed certificate for its name and home-network address. Run this in the project folder.

```bash
tls_dir="$HOME/.config/hey-nora"
mkdir -p "$tls_dir"
chmod 700 "$tls_dir"
pc_name=$(hostname -s)
lan_address=$(ip -4 route get "$(ip -4 route show default | awk 'NR==1 {print $3}')" | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')
test -n "$lan_address" && openssl req -x509 -newkey rsa:3072 -nodes -days 365 \
  -subj "/CN=Hey Nora" -addext "subjectAltName=IP:$lan_address,DNS:$pc_name,DNS:localhost" \
  -keyout "$tls_dir/web.key" -out "$tls_dir/web.pem"
chmod 600 "$tls_dir/web.key"
export HEYNORA_TLS_CERT="$tls_dir/web.pem" HEYNORA_TLS_KEY="$tls_dir/web.key"
printf 'HEYNORA_TLS_CERT="%s"\nHEYNORA_TLS_KEY="%s"\n' "$HEYNORA_TLS_CERT" "$HEYNORA_TLS_KEY" > "$tls_dir/web.env"
printf 'Open https://%s:8445 or https://%s:8445 on the other device\n' "$pc_name" "$lan_address"
```

**Good result** — You see the addresses to use in step 9. Keep `web.key` on the PC. If the PC’s network address changes, generate a new certificate before connecting by that address again. For a manual start in a new terminal, load `web.env` as shown in step 9.

## Optional automatic start for the PC owner

Install the template only after a successful manual test. These commands let the owner move the running app under their user service. Run them from the project folder on the PC.

```bash
./scripts/stop.sh
mkdir -p "$HOME/.config/systemd/user"
python3 - <<'PY'
from pathlib import Path
root = str(Path.cwd()).replace('\\', '\\\\').replace('"', '\\"').replace('%', '%%')
template = Path("scripts/heynora-web.service.in").read_text()
unit = Path.home() / ".config/systemd/user/heynora-web.service"
unit.write_text(template.replace("@PROJECT_DIR@", root))
PY
systemctl --user daemon-reload
systemctl --user enable --now heynora-web.service
systemctl --user is-enabled heynora-web.service
./scripts/status.sh
```

**Good result** — The unit says `enabled` and the web app says `running`. A user unit starts when your user manager starts, normally at sign-in after reboot. Starting before sign-in requires a user manager that survives logout. The machine owner controls that policy. With the unit installed, manage it using `systemctl --user restart heynora-web.service`, `systemctl --user stop heynora-web.service` or `systemctl --user start heynora-web.service`.

To remove this optional setup, run the following as its owner.

```bash
systemctl --user disable --now heynora-web.service
rm -f "$HOME/.config/systemd/user/heynora-web.service"
systemctl --user daemon-reload
```

**Good result** — The user manager no longer starts Hey Nora automatically.

## What each error means

| What you see | What to do |
| --- | --- |
| Missing program, old Node, or download failed | Check the hardware and downloads list, internet access and free disk space. Rerun install, then start. |
| Start failed, port occupied, or another instance is running | Read the web log. Use the original instance or stop your own copy where you started it. |
| Ollama or Vui unavailable | Run `./scripts/status.sh`. Restore the existing engine through its owner. On a fresh PC, run the installer then start. |
| Voice connection closed, server slow, empty reply, or reply failed | Check Vui and Ollama, allow time for the first download, then tap the mic or resend the message. |
| Nora is already talking in another tab | Close the tab or device using the voice session. Tap the mic or send the message again. |
| Maeve unavailable or sample unavailable | Check that Vui has finished loading its Maeve preset. In the Vui settings select Maeve, then retry. |
| Mic blocked, missing, or insecure page | Allow the mic in browser site settings, select a working input, or type instead. Use localhost on the PC or trusted HTTPS on the phone. |
| No sound or poor recognition | Check the input and output devices, browser mute, and volume. Try headphones and one clear sentence. |
| Could not load Nora or a character | Enable graphics acceleration, reload, and check the default model file. Custom models must be self-contained VRM 1.0 files. |
| Could not load or change models | Check Vui is reachable. Check model files, available GPU memory and any first-time download. A failed change restores the previous selection. |
| Could not erase memories | Check Vui is reachable and try **Forget everything** again. |
| Browser warns about the certificate | Trust the public certificate on that device. Confirm that the address matches its certificate and that it is still valid. |
| Web service cannot start after a move | Render the template again from the new project folder and reload the user manager. |

## What we had to fix

Getting a talking character to feel smooth took more fixes than expected. These are the ones that mattered.

- **She cut herself off mid-sentence.** Vui stops a reply when it hears any sound, and it was hearing room noise and Nora's own voice from the speakers. While Nora thinks or talks, the page now sends Vui silence and listens for you itself. It learns how loud her echo is at the start of each reply. Only a clearly louder voice stops her.
- **She went deaf after a pause.** If you paused mid-sentence and carried on, Vui's listening loop crashed until Vui was restarted. Fixed by `patches/vui-realtime-continuation.patch`.
- **She answered, but no sound came.** After you talked over her, Vui wrote the next replies but closed each one before sending any audio. Fixed by `patches/vui-realtime-stale-turn-done.patch`.
- **The page threw answers away.** The page counted replies and waited for Vui to confirm your words first. Vui often starts answering before that, so real answers were dropped. The page now plays the newest reply.
- **She answered half a question.** Vui decided you had finished after 0.3 seconds of silence. The web server now sets that to 0.8 seconds before every conversation.
- **Stop did not really stop.** It left the mic on, so background noise started new replies. Stop now cuts her voice and turns the mic off.
- **She called herself Vui.** Her core rules (in `web/src/main.ts`, `CONSTITUTION`) now apply to every personality: she is Nora, created by Faysal Aziz, family-friendly, and never guesses your name, age or location.
- **She stood like a statue.** She now gestures while talking, shifts her weight when idle, and you can zoom to her face.
- **Automated tests passed while real use failed.** Tests with recorded or computer-made voices missed most of the bugs above. The page now writes a diagnostics log to `logs/page-diagnostics.log` (events only, no audio), which is how the real causes were found.

The `install.sh` script applies both Vui patches to its own Vui copy. If you run your own Vui, apply the files in `patches/` yourself. [About the patches](patches/README.md)

## Still to do

- **Loud speakers can still confuse talk-over.** Headphones work best. With speakers close to the mic, she may stop herself or be hard to interrupt.
- **Speech recognition makes mistakes.** It can mishear short phrases, repeat words in the transcript, or hear a quiet "thank you" in background noise and answer it.
- **One conversation at a time.** A second tab or device sees "Nora is already talking in another tab".
- **The phone layout is only tested in a phone-sized browser window**, not on a real phone.
- **Small cards are untested.** See the hardware section.
- **Linux only.** There is no Windows or macOS installer.
- **The gestures are simple.** They follow her voice. She does not act out what she says.
- **Old code needs a tidy-up.** `web/src/main.ts` still carries some reply-tracking code that is no longer needed.

Found a fix? Pull requests are welcome.

## Credits and licences

Hey Nora’s app code is MIT. The title mark and the Nora character credit belong to Faysal Aziz. [App licence](LICENSE)

Nora was made in VRoid Studio. The embedded VRM licence permits personal non-commercial use, redistribution and alterations, and requires credit to Faysal Aziz. The other conditions travel with the avatar in its VRM metadata. Check the licence of any character you add. [VRM 1.0 licence](https://vrm.dev/licenses/1.0/)

Vui code and Vui Nano weights are Apache-2.0. Maeve is the Vui Irish voice preset. Qwen codec and encoder components are subject to their Hugging Face model terms. [Vui](https://github.com/fluxions-ai/vui) · [Vui Nano](https://huggingface.co/fluxions/vui) · [Qwen3-TTS tokenizer](https://huggingface.co/Qwen/Qwen3-TTS-Tokenizer-12Hz) · [Qwen3-TTS speaker encoder](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base)

Ollama runs Qwen locally. Its code and the downloaded language model have their own licences. [Ollama](https://github.com/ollama/ollama) · [Qwen3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B)

Three.js and three-vrm are MIT. Inter and Cormorant Garamond are bundled locally under the SIL Open Font License. [Three.js](https://github.com/mrdoob/three.js) · [three-vrm](https://github.com/pixiv/three-vrm) · [Inter](https://github.com/rsms/inter) · [Cormorant](https://github.com/CatharsisFonts/Cormorant)
