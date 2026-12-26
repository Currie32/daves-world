"""One-off hotfix for the live site: teach Sites and Bites the "entertainment" category.

The deployed build is newer than the code in git, so a normal deploy from git
would remove features. This clones the version that is live now, replaces only
the main bundle (plus its service-worker entry), checks that nothing else
changed, and releases it. Run in Google Cloud Shell:

    python3 hotfix_live_entertainment.py

`--out DIR` only writes the two patched files to DIR and needs no login.
Undo: Firebase console > Hosting > release history > Rollback.
"""
import gzip
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

SITE = "daves-world-32"
LIVE = f"https://{SITE}.web.app"
API = os.environ.get("HOSTING_API", "https://firebasehosting.googleapis.com/v1beta1")
BUNDLE = "/assets/index-BAkczseh.js"

ENTERTAINMENT = (
    '{key:"entertainment",label:"Entertainment",icon:"M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5'
    'a1.5 1.5 0 0 0 0-3zM14 7v2M14 11v2M14 15v2"},'
)
OTHER = '{key:"other",label:"Other",icon:"M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 9h.01"}'
KNOWN = "kE=Object.fromEntries(zS.map(r=>[r.key,r]))"
JS_EDITS = [
    ('{key:"activity",label:"Activities"', ENTERTAINMENT + '{key:"activity",label:"Activities"'),
    ("kE[r.category].label", "(kE[r.category]||sbOther).label"),
    ("kE[r.category].icon", "(kE[r.category]||sbOther).icon"),
    ("const m=kE[r.category];", "const m=kE[r.category]||sbOther;"),
    ("zS.map(Ct=>({cat:Ct,items:lt.filter(Qt=>Qt.category===Ct.key)}))",
     "[...zS,sbOther].map(Ct=>({cat:Ct,items:lt.filter(Qt=>(kE[Qt.category]||sbOther)===Ct)}))"),
    (KNOWN, f"{KNOWN},sbOther={OTHER}"),
]


def replace_once(text, old, new):
    if text.count(old) != 1:
        sys.exit("The live site is not the build this patch was made for. Nothing was changed.")
    return text.replace(old, new)


def download(path):
    req = urllib.request.Request(LIVE + path, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(req) as r:
        return r.read().decode()


def patched_files():
    js, sw = download(BUNDLE), download("/sw.js")
    if "sbOther" in js:
        sys.exit("The live site already has this fix.")
    for old, new in JS_EDITS:
        js = replace_once(js, old, new)
    # Same file name (other chunks import it), so installed apps need a new
    # revision to know they must download it again.
    revision = hashlib.md5(js.encode()).hexdigest()
    entry = f'url:"{BUNDLE[1:]}",revision:'
    sw = replace_once(sw, entry + "null", f'{entry}"{revision}"')
    return {BUNDLE: js.encode(), "/sw.js": sw.encode()}


def api(method, url, body=None, raw=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(url if url.startswith("http") else f"{API}/{url}", data=data, method=method, headers={
        "Authorization": f"Bearer {TOKEN}",
        "X-Goog-User-Project": SITE,
        "Content-Type": "application/octet-stream" if raw is not None else "application/json",
    })
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b"{}") if raw is None else None
    except urllib.error.HTTPError as e:
        sys.exit(f"Firebase refused a step ({e.code}). The live site was not changed.\n{e.read().decode()[:600]}")


def file_hashes(version):
    out, page = {}, ""
    while True:
        r = api("GET", f"{version}/files?pageSize=1000" + (f"&pageToken={page}" if page else ""))
        out.update({f["path"]: f["hash"] for f in r.get("files", [])})
        page = r.get("nextPageToken")
        if not page:
            return out


def main():
    global TOKEN
    files = patched_files()
    if sys.argv[1:2] == ["--out"]:
        for path, content in files.items():
            with open(os.path.join(sys.argv[2], os.path.basename(path)), "wb") as f:
                f.write(content)
        return

    TOKEN = subprocess.run(["gcloud", "auth", "print-access-token"], check=True, capture_output=True, text=True).stdout.strip()
    releases = api("GET", f"sites/{SITE}/channels/live/releases?pageSize=1").get("releases")
    if not releases:
        sys.exit("Could not find the live release. Nothing was changed.")
    live = releases[0]["version"]["name"]
    live = live[live.index("sites/"):]
    before = file_hashes(live)
    print(f"Copying the live version ({len(before)} files)...")

    op = api("POST", f"sites/{SITE}/versions:clone", {"sourceVersion": live, "finalize": False})
    for _ in range(60):
        if op.get("done"):
            break
        time.sleep(2)
        op = api("GET", op["name"])
    if not op.get("done") or "error" in op:
        sys.exit(f"Copying failed. The live site was not changed. {op.get('error', '')}")
    new = op["response"]["name"]
    new = new[new.index("sites/"):]

    zipped = {p: gzip.compress(c, 9, mtime=0) for p, c in files.items()}
    hashes = {p: hashlib.sha256(z).hexdigest() for p, z in zipped.items()}
    todo = api("POST", f"{new}:populateFiles", {"files": hashes})
    for path, digest in hashes.items():
        if digest in todo.get("uploadRequiredHashes", []):
            api("POST", f"{todo['uploadUrl']}/{digest}", raw=zipped[path])

    if file_hashes(new) != {**before, **hashes}:
        sys.exit("The copy does not match the live site, so it was not released. The live site was not changed.")
    config = api("GET", live).get("config")
    if api("GET", new).get("config") != config:
        sys.exit("The copy lost its hosting settings, so it was not released. The live site was not changed.")

    api("PATCH", f"{new}?updateMask=status", {"status": "FINALIZED"})
    api("POST", f"sites/{SITE}/releases?versionName={new}", {"message": "Fix blank Sites and Bites guides"})
    print(f"Done. The fix is live: {LIVE}/sites-and-bites (reload the page to see it).")


if __name__ == "__main__":
    main()
