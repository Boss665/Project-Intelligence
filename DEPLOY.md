# Putting the app on the VPS

This runs the app as one more container in the routing stack at `/opt/routing-stack`, next to Caddy, NewAPI, Postgres and Redis. Caddy already holds the HTTPS certificate for `app.nightfall-lightspeedai.xyz`, so the app replaces the "Coming soon" page there.

The app still runs on **sample data**. The admin panel is put behind a password in step 4, because it has no sign-in of its own yet.

## 1. Get the code onto the server

SSH in from your computer:

```bash
ssh -i "$HOME/.ssh/oracle_vps.key" opc@213.35.114.162
```

Then, on the server:

```bash
sudo dnf -y install git
cd /opt/routing-stack
git clone https://github.com/Boss665/Project-Intelligence.git web
```

## 2. Add the app to the stack

This adds a `web` service without touching `docker-compose.yml`. Docker Compose reads the override file automatically.

```bash
cd /opt/routing-stack
cat > docker-compose.override.yml <<'EOF'
services:
  web:
    build: ./web
    restart: unless-stopped
EOF
docker compose config --services
```

The list should now include `web`.

## 3. Build and start it

The first build takes a few minutes on the Arm VM.

```bash
docker compose up -d --build web
docker compose ps web
docker compose exec caddy wget -qO- http://web:3000 | head -c 120
```

`docker compose ps web` should say **(healthy)** after about 30 seconds. The last line should print the start of an HTML page (`<!DOCTYPE html>…`). If it says `bad address 'web'`, Caddy and the app are on different networks: send `docker-compose.yml` to whoever is helping you.

## 4. Point Caddy at the app, with a password on /admin

Make a password hash. This asks for the password twice and prints a line starting with `$2a$`:

```bash
docker compose exec caddy caddy hash-password
```

Back up the Caddyfile and open it:

```bash
cp Caddyfile Caddyfile.bak
nano Caddyfile
```

Inside the block for `app.nightfall-lightspeedai.xyz` (or `{$DOMAIN}`), delete the whole `respond` directive: the word `respond`, the quotes and everything between them, and any number after them such as `200`. If the text runs over several lines, delete all of them. Put these lines in its place, with your hash in place of `PASTE_HASH_HERE`:

```caddyfile
	basic_auth /admin* {
		admin PASTE_HASH_HERE
	}
	reverse_proxy web:3000
```

The finished block looks like this (keep any other lines, such as `encode` or `header`, that were already there):

```caddyfile
app.nightfall-lightspeedai.xyz {
	basic_auth /admin* {
		admin $2a$14$...your hash...
	}
	reverse_proxy web:3000
}
```

If the site shows these lines as text, they are still inside the `respond` quotes. Save with Ctrl+O, Enter, then exit with Ctrl+X.

Check the file and restart Caddy:

```bash
docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose restart caddy
```

`validate` should end with `Valid configuration`. If it doesn't, put the backup back with `cp Caddyfile.bak Caddyfile` and restart Caddy.

## 5. Open it

- https://app.nightfall-lightspeedai.xyz shows the student app.
- https://app.nightfall-lightspeedai.xyz/admin asks for a username (`admin`) and the password from step 4.

## Updating after a change on GitHub

```bash
cd /opt/routing-stack/web && git pull
cd /opt/routing-stack && docker compose up -d --build web
```

## If something goes wrong

```bash
docker compose logs --tail=50 web caddy
```

- **502 Bad Gateway:** the app isn't running yet or crashed. Check `docker compose ps web` and the `web` logs.
- **The build stops with "killed" or runs out of memory:** check swap with `free -h`. The VM needs its swap file switched on to build.
- **Back to "Coming soon":** the Caddyfile edit didn't take effect. Run the `validate` command, then `docker compose restart caddy`.
