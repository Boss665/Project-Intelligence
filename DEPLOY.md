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

This adds a `web` service without touching `docker-compose.yml`. Docker Compose reads the override file automatically. The app joins the same Docker networks as Caddy, so Caddy can reach it by the name `web`. (This step needs Caddy running, which it is after the routing stack's own setup.)

```bash
cd /opt/routing-stack
NETS=$(docker inspect routing-stack-caddy-1 --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' | sed 's/routing-stack_//g')
echo "Caddy's networks: $NETS"
{
  echo "services:"
  echo "  web:"
  echo "    build: ./web"
  echo "    restart: unless-stopped"
  echo "    networks:"
  for n in $NETS; do echo "      - $n"; done
} > docker-compose.override.yml
cat docker-compose.override.yml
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

`docker compose ps web` should say **(healthy)** after about 30 seconds. The last line should print the start of an HTML page (`<!DOCTYPE html>…`). If it says `bad address 'web'`, the app isn't on Caddy's network: check that `docker-compose.override.yml` lists the same networks Caddy is on.

## 4. Point Caddy at the app, with a password on /admin

This replaces the Caddyfile with a complete, known-good one. The original is kept in `Caddyfile.bak`.

```bash
cd /opt/routing-stack
[ -f Caddyfile.bak ] || cp Caddyfile Caddyfile.bak
read -s -p "Choose an admin password: " PW; echo
HASH=$(docker run --rm caddy:2 caddy hash-password --plaintext "$PW"); unset PW
echo "${HASH:0:4}"
```

The last line should print `$2a$`. Then write the file, check it and restart Caddy:

```bash
cat > Caddyfile <<EOF
app.nightfall-lightspeedai.xyz {
	encode zstd gzip
	basic_auth /admin* {
		admin $HASH
	}
	reverse_proxy web:3000
}
EOF
docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro,Z" caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose restart caddy
```

`validate` should end with `Valid configuration`.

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

- **502 Bad Gateway:** if the Caddy log says `lookup web ... no such host`, the app isn't on Caddy's network: redo step 2, then `docker compose up -d web`. Otherwise the app isn't running yet or crashed: check `docker compose ps web` and the `web` logs.
- **The build stops with "killed" or runs out of memory:** check swap with `free -h`. The VM needs its swap file switched on to build.
- **The site shows Caddyfile lines as text, or still says "Coming soon":** the new Caddyfile isn't loaded. Redo step 4.
