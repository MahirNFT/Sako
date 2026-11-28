"""Prepare a private local SAKO renderer. Python 3.11+, Git, Docker Compose."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tomllib

REVISION = "86f89116feb2cc538a98a0c8aba11c1273aa17cf"
UPSTREAM = "https://github.com/harry0703/MoneyPrinterTurbo.git"

def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)

def configure(example, values):
    # Only patch [app], preserving other upstream sections and defaults.
    prefix, sep, rest = example.partition("\n[app]\n")
    if not sep:
        raise ValueError("Expected upstream [app] section")
    match = re.search(r"(?m)^\[", rest)
    end = match.start() if match else len(rest)
    app, tail = rest[:end], rest[end:]
    for key, value in values.items():
        app, count = re.subn(r"(?m)^" + re.escape(key) + r"\s*=.*$", lambda _: key + " = " + json.dumps(value, ensure_ascii=False), app)
        if count != 1:
            raise ValueError("Unexpected upstream config field: " + key)
    result = prefix + sep + app + tail
    parsed = tomllib.loads(result)["app"]
    if any(parsed.get(k) != v for k, v in values.items()):
        raise ValueError("Configuration validation failed")
    return result

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, default=Path.home()/".sako-renderer"/"MoneyPrinterTurbo")
    parser.add_argument("--start", action="store_true", help="Build and start the local Docker service")
    args = parser.parse_args()
    root = args.directory.expanduser().resolve()
    if root.exists():
        raise SystemExit("Choose a new directory; existing renderer installations are not overwritten.")
    root.parent.mkdir(parents=True, exist_ok=True)
    run("git", "clone", "--no-checkout", UPSTREAM, str(root))
    run("git", "checkout", "--detach", REVISION, cwd=root)
    actual = subprocess.check_output(["git","rev-parse","HEAD"], cwd=root, text=True).strip()
    if actual != REVISION:
        raise SystemExit("Unexpected renderer revision")
    print("Use a Google AI Studio project with billing disabled. Credentials stay on this computer.")
    gemini = getpass.getpass("Gemini API key: ").strip()
    if not gemini:
        raise SystemExit("Gemini key required")
    stock = getpass.getpass("Pexels API key (optional; leave blank for audio-only testing): ").strip()
    values = dict(api_key=secrets.token_urlsafe(32), llm_provider="gemini", gemini_api_key=gemini,
                  gemini_model_name="gemini-3.1-flash-lite", video_source="pexels",
                  pexels_api_keys=[stock] if stock else [], subtitle_provider="edge",
                  enable_redis=False, max_concurrent_tasks=1)
    config = root/"config.toml"
    content = configure((root/"config.example.toml").read_text(encoding="utf-8"), values)
    # Keep credentials outside SAKO and untracked by the upstream checkout.
    with (root/".git"/"info"/"exclude").open("a",encoding="utf-8") as file:
        file.write("\n/config.toml\n")
    fd = os.open(config, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as file:
        file.write(content)
    override = root/"compose.sako.yml"
    override.write_text("services:\n  api:\n    build:\n      args:\n        DOCKER_BUILD_MIRROR: default\n        PIP_USE_OFFICIAL: '1'\n", encoding="utf-8")
    print("Configured private renderer:", root)
    print("Keep config.toml private; it contains the separate local renderer key.")
    print("Local API: http://127.0.0.1:8080/docs")
    if args.start:
        run("docker","compose","-f","docker-compose.yml","-f","compose.sako.yml","up","-d","--build","api",cwd=root)
    else:
        print("Start from that directory with: docker compose -f docker-compose.yml -f compose.sako.yml up -d --build api")

if __name__ == "__main__":
    main()
