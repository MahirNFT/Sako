"""Check local authentication without generating content."""
import argparse
import json
from pathlib import Path
import tomllib
from urllib.request import Request, urlopen
from urllib.error import HTTPError
p=argparse.ArgumentParser()
p.add_argument("--directory",type=Path,default=Path.home()/".sako-renderer"/"MoneyPrinterTurbo")
args=p.parse_args()
key=tomllib.loads((args.directory/"config.toml").read_text(encoding="utf-8"))["app"]["api_key"]
if not key:
    raise SystemExit("Refusing to test an unprotected renderer")
url="http://127.0.0.1:8080/api/v1/tasks"
try:
    with urlopen(url,timeout=10):
        raise SystemExit("FAIL: unauthenticated request was accepted")
except HTTPError as e:
    if e.code!=401:
        raise
with urlopen(Request(url,headers={"x-api-key":key}),timeout=10) as r:
    data=json.load(r)
    if r.status!=200 or data.get("status")!=200:
        raise SystemExit("FAIL: authenticated task list not available")
print("PASS: local renderer rejects anonymous requests and accepts its private API key.")
print("No generation request was made.")
