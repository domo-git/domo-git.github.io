"""Build news.json from public RSS/Atom feeds and CISA KEV. Standard library only."""
import ipaddress, json, re, socket, sys, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

FEEDS = {
    "BleepingComputer": "https://www.bleepingcomputer.com/feed/",
    "404 Media": "https://www.404media.co/rss/",
    "Krebs on Security": "https://krebsonsecurity.com/feed/",
    "The Hacker News": "https://feeds.feedburner.com/TheHackersNews",
    "CISA": "https://www.cisa.gov/cybersecurity-advisories/all.xml",
    "NCSC UK": "https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml",
}
# CISA's official GitHub mirror of the Known Exploited Vulnerabilities catalog
KEV_URL = "https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json"
MAX_AGE = timedelta(days=7)
PER_SOURCE = 8
MAX_BYTES = 5_000_000
ATOM = "{http://www.w3.org/2005/Atom}"

def parse_date(text):
    try:
        d = parsedate_to_datetime(text)
    except (TypeError, ValueError):
        d = datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)

def parse(source, raw, now):
    if b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:
        raise ValueError("feed contains a DTD, refusing to parse")
    root = ET.fromstring(raw)
    out = []
    for e in root.findall(".//item") + root.findall(f".//{ATOM}entry"):
        title = (e.findtext("title") or e.findtext(f"{ATOM}title") or "").strip()
        link = (e.findtext("link") or "").strip()
        if not link:
            for a in e.findall(f"{ATOM}link"):
                if a.get("rel", "alternate") == "alternate":
                    link = a.get("href", "")
        date = e.findtext("pubDate") or e.findtext(f"{ATOM}published") or e.findtext(f"{ATOM}updated")
        if not (title and date and link.startswith("https://")):
            continue
        try:
            when = parse_date(date)
        except (TypeError, ValueError):
            continue
        if now - MAX_AGE <= when <= now + timedelta(hours=1):
            out.append({"source": source, "title": title[:200], "link": link,
                        "published": when.astimezone(timezone.utc).isoformat()})
    out.sort(key=lambda i: i["published"], reverse=True)
    return out[:PER_SOURCE]

def parse_kev(raw, now):
    out = []
    for v in json.loads(raw)["vulnerabilities"]:
        cve = v.get("cveID", "")
        if not re.fullmatch(r"CVE-\d{4}-\d{4,}", cve):
            continue
        when = parse_date(v["dateAdded"])  # date only, treated as midnight UTC
        if now - MAX_AGE <= when <= now + timedelta(hours=1):
            title = f'{cve}: {v.get("vulnerabilityName", "Known exploited vulnerability")}'
            out.append({"source": "CISA KEV", "title": title[:200],
                        "link": f"https://nvd.nist.gov/vuln/detail/{cve}",
                        "published": when.isoformat()})
    out.sort(key=lambda i: i["published"], reverse=True)
    return out[:PER_SOURCE]

def download(url):
    req = urllib.request.Request(url, headers={"User-Agent": "news-reader/1.0"})
    with urllib.request.urlopen(req, timeout=20) as res:
        raw = res.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("feed too large")
    return raw

def blocked(url):
    """True when the URL is not https, or its host resolves to any non-public address.
    A failed lookup is not a block (that must never empty the feed); the request itself will fail."""
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or not u.hostname:
        return True
    try:
        addrs = {a[4][0] for a in socket.getaddrinfo(u.hostname, u.port or 443, type=socket.SOCK_STREAM)}
        return any(not ipaddress.ip_address(a).is_global for a in addrs)
    except (OSError, ValueError):
        return False

class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if blocked(urllib.parse.urljoin(req.full_url, newurl)):
            raise urllib.error.URLError("redirect to a non-public or non-https address blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

OPENER = urllib.request.build_opener(SafeRedirect)

def is_dead(item):
    """True when the publisher says the page is gone, or the link points somewhere
    that is not a public https address. Bot blocks and timeouts are not proof of death."""
    if blocked(item["link"]):
        return True
    try:
        req = urllib.request.Request(item["link"], method="HEAD", headers={"User-Agent": "news-reader/1.0"})
        OPENER.open(req, timeout=10).close()
    except urllib.error.HTTPError as err:
        return err.code in (404, 410)
    except Exception:
        return False
    return False

def main(path):
    now = datetime.now(timezone.utc)
    items = []
    sources = [(name, url, lambda raw, n=name: parse(n, raw, now)) for name, url in FEEDS.items()]
    sources.append(("CISA KEV", KEV_URL, lambda raw: parse_kev(raw, now)))
    for name, url, reader in sources:
        try:
            found = reader(download(url))
            items += found
            print(f"{name}: {len(found)} recent items")
        except Exception as err:  # one bad feed must not stop the others
            print(f"::warning::{name} failed: {err}")
    items = [i for i in items if not is_dead(i)]
    items.sort(key=lambda i: i["published"], reverse=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"generated": now.isoformat(), "items": items}, f)

if __name__ == "__main__":
    main(sys.argv[1])
