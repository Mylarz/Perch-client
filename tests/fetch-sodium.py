"""Fetch one pinned, unmodified Sodium release for the isolated CI client only."""
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen


def fetch(url):
    request = Request(url, headers={"User-Agent": "Mylarz/Perch-client/CI (GitHub Actions)"})
    with urlopen(request, timeout=30) as response:
        return response.read()


release = json.loads(fetch("https://api.modrinth.com/v2/version/eRJU33Hp"))
if (release["project_id"] != "AANobbMI" or release["id"] != "eRJU33Hp"
        or "fabric" not in release["loaders"] or "26.1.2" not in release["game_versions"]):
    raise ValueError("Unexpected Sodium release")
asset, = [f for f in release["files"] if f["primary"]]
if not asset["url"].startswith("https://cdn.modrinth.com/data/AANobbMI/versions/eRJU33Hp/"):
    raise ValueError("Unexpected download location")
data = fetch(asset["url"])
if hashlib.sha512(data).hexdigest() != asset["hashes"]["sha512"]:
    raise ValueError("Invalid Sodium digest")
Path("mod/run/mods/sodium.jar").write_bytes(data)
