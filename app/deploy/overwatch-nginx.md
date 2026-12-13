# Overwatch: the Gemini proxy in nginx

Overwatch (the AI copilot on `/ops` and `/partner`, see `docs/overwatch.md`) calls `POST /api/overwatch` on the
same origin. nginx on the site's container forwards that call to Gemini and adds the API key there. The key
never reaches the browser, the repo or the built files.

Without this block, the page still works: the call fails, and Overwatch shows its template briefing labelled
"Offline briefing".

## 1. The key, in a server-only file

On the site's container, as root:

```sh
install -m 600 -o root -g root /dev/null /etc/nginx/overwatch-key.conf
# put one line in it (replace the placeholder; do not echo the key in a shared terminal log):
#   proxy_set_header x-goog-api-key "<GEMINI_API_KEY>";
nano /etc/nginx/overwatch-key.conf
```

The key is in `C:\Users\dvdga\.sidequest-secrets\gemini.env` on David's computer. Copy it from there straight
to this file. Never paste it into the repo, a chat or a ticket.

## 2. The rate limit (in the `http` block)

`/etc/nginx/conf.d/overwatch-limit.conf`:

```nginx
# 10 requests a minute per visitor, small bursts; Overwatch itself asks every 30 s at most
limit_req_zone $binary_remote_addr zone=overwatch:1m rate=10r/m;
```

The site sits behind the CloudPanel reverse proxy, so `$binary_remote_addr` is the proxy's address unless
`real_ip` is set up. With one proxy in front, the limit is then shared by all visitors: 10 a minute for the
whole site, which is still inside Gemini's free tier. To limit per visitor, add to the same file
`set_real_ip_from <proxy address>; real_ip_header X-Forwarded-For;` (keep internal addresses out of the repo).

## 3. The location (in the site's `server` block)

In `/etc/nginx/sites-available/sidequest`, before the catch-all `location /`:

```nginx
location = /api/overwatch {
    limit_except POST { deny all; }
    limit_req zone=overwatch burst=5 nodelay;
    limit_req_status 429;
    client_max_body_size 32k;

    proxy_pass https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent;
    # verify Google's certificate (system CA bundle; Debian/Ubuntu path) and send the name it is issued for
    proxy_ssl_server_name on;
    proxy_ssl_name generativelanguage.googleapis.com;
    proxy_ssl_verify on;
    proxy_ssl_verify_depth 3;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;

    # send Google nothing from the browser or from CloudPanel: no cookies, no auth, no client or internal IPs
    proxy_pass_request_headers off;
    proxy_set_header Host generativelanguage.googleapis.com;
    proxy_set_header Content-Type application/json;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_set_header X-Forwarded-For "";
    proxy_set_header X-Real-IP "";
    proxy_set_header X-Forwarded-Host "";
    proxy_set_header X-Forwarded-Proto "";
    proxy_set_header X-Forwarded-Port "";
    proxy_set_header X-Forwarded-Server "";
    proxy_set_header Forwarded "";
    include /etc/nginx/overwatch-key.conf;

    proxy_hide_header Set-Cookie;
    proxy_connect_timeout 3s;
    proxy_read_timeout 10s;
}
```

Then `nginx -t && systemctl reload nginx`. If `nginx -t` cannot find the CA bundle, point
`proxy_ssl_trusted_certificate` at the system's bundle (`/etc/pki/tls/certs/ca-bundle.crt` on RHEL-like systems).
`proxy_pass_request_headers off` already drops every header the browser or CloudPanel sent; the empty
`proxy_set_header` lines make that explicit for the ones that carry addresses (an empty value is not sent).

## 4. Check

```sh
curl -s -X POST https://sidequest.davidpetrea.ro/api/overwatch -H 'content-type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"Reply OK"}]}]}' | head -c 200   # candidates ... "OK"
curl -s -o /dev/null -w '%{http_code}\n' https://sidequest.davidpetrea.ro/api/overwatch          # 403 (GET)
```

On `/ops` the Overwatch badge then reads "Gemini · as of hh:mm" instead of "Offline briefing".

## Why this is safe enough

- The key stays on the server; the browser only ever sees `/api/overwatch`.
- The body can be any prompt, so anyone could use this as free Gemini. The key is on the free tier with no
  billing account, so the worst case is the free quota running out, and then Overwatch falls back to its
  template. The rate limit and the 32 KB body cap keep that unlikely. With a billed key this block would also
  need a fixed prompt on the server side.
- Only POST, no cookies or auth headers forwarded, no cookies sent back.

## Model

`gemini-3.5-flash-lite`, measured on 13 Dec at 0.6 to 3 s per briefing. The 2.5 models answer 404 for new keys
("no longer available to new users"). `gemini-3.5-flash` writes slightly better but took 3 to 6 s, too close
to Overwatch's 6 s timeout. To change the model, change the `proxy_pass` path; in development set
`OVERWATCH_MODEL`.

## Development

`npm run dev` serves the same endpoint from `vite.config.ts` (POST only, 32 KB, 20 a minute). Load the key into
the dev server's environment in the same shell command:

```sh
set -a; . /c/Users/dvdga/.sidequest-secrets/gemini.env; set +a; npm run dev
```

Without `GEMINI_API_KEY` the endpoint answers 503 and Overwatch shows the template.
