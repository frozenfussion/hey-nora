"""Run the local stack. Only terminate process groups started by this supervisor."""
import contextlib
import fcntl
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time
import urllib.request

SCRIPT = Path(__file__).resolve()
ROOT = SCRIPT.parent.parent
STATE = ROOT / ".runtime"
LOG = ROOT / "logs/heynora-web.log"
PID = STATE / "service.pid"
BRAIN = "http://localhost:11434/api/version"
VOICE = "http://localhost:8080/asr/models"
WEB = "http://localhost:8088/health"
STATE.mkdir(exist_ok=True)
os.umask(0o077)


def online(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return response.read() == b"Hey Nora is running" if url == WEB else "application/json" in response.headers.get("Content-Type", "")
    except OSError:
        return False


def wait_for(check, seconds):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if check():
            return True
        time.sleep(.25)
    return False


def owner():
    try:
        pid, ticks = map(int, PID.read_text().split())
        proc = Path("/proc") / str(pid)
        if proc.stat().st_uid == os.getuid() and int((proc / "stat").read_text().rsplit(")", 1)[1].split()[19]) == ticks:
            if (proc / "cmdline").read_bytes().split(b"\0")[1:3] == [os.fsencode(SCRIPT), b"run"]:
                return pid
    except (OSError, ValueError, IndexError):
        pass
    return None


def run():
    children = []
    def finish(*_):
        raise SystemExit(0)

    def launch(args, cwd=ROOT, **env):
        process = subprocess.Popen(args, cwd=cwd, env={**os.environ, **env}, start_new_session=True)
        children.append(process)
        return process

    def available(port):
        with socket.socket() as probe:
            if probe.connect_ex(("localhost", port)) == 0:
                raise RuntimeError(f"Port {port} is occupied. Check your existing service.")

    def require(proc, url, seconds):
        def ready():
            if proc.poll() is not None:
                raise RuntimeError(f"Process exited before {url} was ready.")
            return online(url)
        if not wait_for(ready, seconds):
            raise RuntimeError(f"Timed out waiting for {url}.")

    with (STATE / "running.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        signal.signal(signal.SIGTERM, finish)
        signal.signal(signal.SIGINT, finish)
        start_time = Path("/proc/self/stat").read_text().rsplit(")", 1)[1].split()[19]
        PID.write_text(f"{os.getpid()} {start_time}")
        try:
            available(8088)
            if not (ROOT / "web/dist/index.html").is_file():
                raise RuntimeError("Run ./scripts/install.sh first.")
            if not online(BRAIN):
                available(11434)
                binary = STATE / "ollama/bin/ollama"
                if not binary.exists():
                    raise RuntimeError("The existing Ollama is unavailable. Restore it or run install.sh.")
                env = dict(OLLAMA_HOST="localhost:11434", OLLAMA_MODELS=str(STATE / "ollama-models"))
                require(launch([binary, "serve"], **env), BRAIN, 60)
                models = json.load(urllib.request.urlopen("http://localhost:11434/api/tags", timeout=5))["models"]
                if not any(m["name"] == "qwen3.5:4b" for m in models):
                    if launch([binary, "pull", "qwen3.5:4b"], **env).wait():
                        raise RuntimeError("The Qwen download failed. Check your connection.")
                    children.pop()
            if not online(VOICE):
                available(8080)
                vui = STATE / "vui"
                if not (vui / ".venv/bin/python").exists():
                    raise RuntimeError("The existing Vui is unavailable. Restore it or run install.sh.")
                require(launch([vui / ".venv/bin/python", "-m", "vui.serving.stream"], vui,
                               VUI_FFMPEG_DIR=str(STATE / "ffmpeg"), VUI_TLS="0", VUI_DEBUG="0",
                               VUI_DEFAULT_VOICE="maeve", VUI_OLLAMA_MODEL="qwen3.5:4b"), VOICE, 1800)
            launch(["node", ROOT / "web/heynora-web.mjs"])
            while all(proc.poll() is None for proc in children):
                time.sleep(.5)
            raise RuntimeError("A Hey Nora process exited. Check the log.")
        finally:
            for proc in reversed(children):
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGTERM)
            for proc in children:
                try:
                    proc.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    with contextlib.suppress(ProcessLookupError):
                        os.killpg(proc.pid, signal.SIGKILL)
                    proc.wait()
            PID.unlink(missing_ok=True)


def manage(command):
    with (STATE / "control.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        pid = owner()
        if command == "status":
            print("Hey Nora:", "running" if online(WEB) else "stopped")
            print("Ollama:", "ready" if online(BRAIN) else "unavailable")
            print("Vui:", "ready" if online(VOICE) else "unavailable")
        elif command == "stop":
            if pid:
                os.kill(pid, signal.SIGTERM)
                if not wait_for(lambda: owner() != pid, 40):
                    raise RuntimeError("Hey Nora is still stopping. Check the log.")
            elif online(WEB):
                raise RuntimeError("Hey Nora was started separately. Stop it where it was started.")
            print("Hey Nora stopped.")
        elif command == "start":
            if not pid:
                if online(WEB):
                    raise RuntimeError("Another Hey Nora instance is using port 8088.")
                LOG.parent.mkdir(exist_ok=True)
                with LOG.open("ab") as log:
                    proc = subprocess.Popen([sys.executable, SCRIPT, "run"], stdin=subprocess.DEVNULL,
                                            stdout=log, stderr=log, start_new_session=True)
            else:
                proc = None
            # Allow stop/status while a first-run model is downloading. Wait for the
            # supervisor to claim its own lock before admitting a second starter.
            if proc:
                if not wait_for(lambda: owner() or proc.poll() is not None, 5):
                    raise RuntimeError("The supervisor did not start. See logs/heynora-web.log")
            fcntl.flock(lock, fcntl.LOCK_UN)
            def ready():
                if proc and proc.poll() is not None:
                    raise RuntimeError("Start failed. See logs/heynora-web.log")
                return owner() and online(WEB)
            print("Starting Hey Nora. First-time model downloads can take several minutes.", flush=True)
            if not wait_for(ready, 3600):
                raise RuntimeError("Still starting. See logs/heynora-web.log")
            print("Hey Nora is running at http://localhost:8088")
        else:
            raise ValueError("Choose start, stop, status or run.")


if __name__ == "__main__":
    try:
        if sys.argv[1] == "run":
            run()
        else:
            manage(sys.argv[1])
    except (OSError, RuntimeError, ValueError) as error:
        sys.exit(str(error))
