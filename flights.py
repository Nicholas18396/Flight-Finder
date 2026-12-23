"""Run:  python flights.py   (token.txt must be in the same folder)"""
import json, os, re, urllib.request, urllib.error, webbrowser
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode, urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://api.travelpayouts.com"
PORT = 8000
names = {}

def token():
    path = os.path.join(HERE, "token.txt")
    if not os.path.exists(path):
        raise RuntimeError("Put your Travelpayouts API token in token.txt next to flights.py.")
    with open(path, encoding="utf-8-sig") as f:
        return f.read().strip()

def get(url, headers={}):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def city(code):
    if not names:
        try:
            names.update({c["code"]: c.get("name") or c["code"] for c in get(API + "/data/en/cities.json")})
        except Exception:
            pass
    return names.get(code, code)

def search(origin, months, currency, one_way):
    key = token()
    today = date.today()
    wanted = []
    for i in range(months):
        y, m = divmod(today.month - 1 + i, 12)
        wanted.append(f"{today.year + y}-{m + 1:02d}")

    def month(ym):
        q = urlencode({"origin": origin, "departure_at": ym, "currency": currency, "market": "us",
                       "one_way": str(one_way).lower(), "unique": "true", "sorting": "price", "limit": 1000})
        res = get(f"{API}/aviasales/v3/prices_for_dates?{q}", {"X-Access-Token": key})
        if not res.get("success"):
            raise RuntimeError(res.get("error") or "The price service returned an error.")
        return res.get("data") or []

    with ThreadPoolExecutor(4) as pool:
        batches = list(pool.map(month, wanted))

    best = {}   # cheapest fare per destination across every month
    for fare in (f for b in batches for f in b):
        dest = fare["destination"]
        if (fare.get("departure_at") or "")[:10] < today.isoformat():
            continue
        if dest not in best or fare["price"] < best[dest]["price"]:
            best[dest] = fare

    return [{"code": d, "city": city(d), "price": f["price"], "airline": f.get("airline", ""),
             "depart": f["departure_at"][:10], "back": (f.get("return_at") or "")[:10],
             "stops": f.get("transfers", 0), "back_stops": f.get("return_transfers", 0),
             "link": "https://www.aviasales.com" + f["link"] if f.get("link") else ""}
            for d, f in sorted(best.items(), key=lambda kv: kv[1]["price"])]

class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, kind):
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path in ("/", "/index.html"):
            with open(os.path.join(HERE, "index.html"), "rb") as f:
                return self.send(200, f.read(), "text/html")
        if url.path != "/api":
            return self.send(404, b"Not found", "text/plain")
        p = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            origin = p.get("origin", "").upper()
            if not re.fullmatch("[A-Z]{3}", origin):
                raise RuntimeError("Enter a 3-letter airport code.")
            months = min(12, max(1, int(p.get("months", 6))))
            out, status = search(origin, months, p.get("cur", "usd").lower(), p.get("trip") != "round"), 200
        except urllib.error.HTTPError as e:
            msg = "The token was rejected. Check token.txt." if e.code in (401, 403) else f"Price service error {e.code}."
            out, status = {"error": msg}, 502
        except Exception as e:
            out, status = {"error": str(e)}, 500
        self.send(status, json.dumps(out).encode(), "application/json")

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Open http://localhost:{PORT}  (Ctrl+C to stop)")
    webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
