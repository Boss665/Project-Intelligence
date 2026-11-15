# Putting the app on the VPS

This runs the app as one more container in the routing stack at `/opt/routing-stack`, next to Caddy, NewAPI, Postgres and Redis. Caddy already holds the HTTPS certificate for `app.nightfall-lightspeedai.xyz`.

The app keeps its own data (accounts, settings, saved work, uploaded files) in a Docker volume called `web-data`. It does not touch NewAPI's Postgres.

**Already running the sample-data version?** Go to [Upgrading from the sample-data version](#upgrading-from-the-sample-data-version).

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

## 2. Choose the admin sign-in

The admin account isn't created by signing up. It comes from a small settings file that only the server reads. Use a long password (12 characters or more) without a `'` in it.

```bash
cd /opt/routing-stack
read -p "Admin email: " AE
read -s -p "Admin password: " AP; echo
printf "ADMIN_EMAIL=%s\nADMIN_PASSWORD='%s'\n" "$AE" "$AP" > web.env
chmod 600 web.env; unset AP
```

To change the admin password later, edit `web.env` and run `docker compose up -d web`.

## 3. Add the app to the stack

This adds a `web` service without touching `docker-compose.yml`. Docker Compose reads the override file automatically. The app joins the same Docker networks as Caddy, so Caddy can reach it by the name `web`. (This step needs Caddy running.)

```bash
cd /opt/routing-stack
NETS=$(docker inspect routing-stack-caddy-1 --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' | sed 's/routing-stack_//g')
echo "Caddy's networks: $NETS"
{
  echo "services:"
  echo "  web:"
  echo "    build: ./web"
  echo "    restart: unless-stopped"
  echo "    env_file: ./web.env"
  echo "    volumes:"
  echo "      - web-data:/data"
  echo "    networks:"
  for n in $NETS; do echo "      - $n"; done
  echo "volumes:"
  echo "  web-data:"
} > docker-compose.override.yml
cat docker-compose.override.yml
docker compose config --services
```

The list should include `web`.

## 4. Build and start it

The first build takes a few minutes on the Arm VM.

```bash
docker compose up -d --build web
docker compose ps web
docker compose exec caddy wget -qO- http://web:3000/api/health
```

`docker compose ps web` should say **(healthy)** after about 30 seconds. The last line should print `{"ok":true}`. If it says `bad address 'web'`, the app isn't on Caddy's network: check that `docker-compose.override.yml` lists the same networks Caddy is on.

## 5. Point Caddy at the app

This replaces the Caddyfile with a complete, known-good one. The original is kept in `Caddyfile.bak`. It keeps a second password in front of `/admin`, on top of the app's own admin sign-in.

```bash
cd /opt/routing-stack
[ -f Caddyfile.bak ] || cp Caddyfile Caddyfile.bak
read -s -p "Choose a password for the /admin gate: " PW; echo
HASH=$(docker run --rm caddy:2 caddy hash-password --plaintext "$PW"); unset PW
echo "${HASH:0:4}"
```

The last line should print `$2a$`. Then write the file, check it and restart Caddy:

```bash
printf 'app.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\tbasic_auth /admin* {\n\t\tadmin %s\n\t}\n\treverse_proxy web:3000\n}\n' "$HASH" > Caddyfile
docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro,Z" caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose restart caddy
```

`validate` should end with `Valid configuration`.

## 6. Sign in and connect the AI

1. Open https://app.nightfall-lightspeedai.xyz and sign in with the admin email and password from step 2. Opening `/admin` also asks for the Caddy gate (`admin` and the password from step 5).
2. **Providers & API keys:** enter the gateway address and a gateway key, then press **Test connection** and **Save gateway**.
   - From inside the stack, the gateway's address is `http://SERVICE:3000`, where `SERVICE` is NewAPI's name in the output of `docker compose config --services`.
   - Create the key in NewAPI's own console, with a quota on it.
   - Provider keys go into NewAPI's Channels page. The Providers list in this app is optional: anything you add there is called directly when there is no gateway, or as a fallback if the gateway fails.
3. **AI tiers:** give Lite, Standard and Pro a model ID each (the names your gateway knows), and the price per million tokens so cost estimates work.
4. **System prompts:** replace the bracketed placeholders such as `[REGION]`.
5. Send a test message from the home screen ("Back to the app").

Students then sign up at `/signup` and appear under **Users & access** for you to approve.

## Upgrading from the sample-data version

The old version had no data to keep, so this is: pull the code, add the admin sign-in and the data volume, rebuild.

```bash
cd /opt/routing-stack/web && git pull
```

Then do **step 2**, **step 3** and **step 4** above, and continue from **step 6**. Your Caddyfile from before already works, so skip step 5.

## Updating after a change on GitHub

```bash
cd /opt/routing-stack/web && git pull
cd /opt/routing-stack && docker compose up -d --build web
```

Your data stays in the `web-data` volume across rebuilds.

## Backing up

Everything the app stores is in the `web-data` volume. This saves a copy into the current folder:

```bash
docker run --rm -v routing-stack_web-data:/data -v "$PWD":/backup alpine tar czf /backup/web-data-$(date +%F).tgz -C /data .
```

Keep backups somewhere off the server. They contain student accounts and the secret that unlocks the saved API keys.

## If something goes wrong

```bash
docker compose logs --tail=50 web caddy
```

- **Can't sign in as admin:** the log says `No admin account yet` when `web.env` wasn't read. Check the file exists, that `docker-compose.override.yml` has the `env_file` line, then run `docker compose up -d web`.
- **"The AI couldn't answer just now":** the `web` log has a line starting `[ai]` with the gateway's or provider's error.
- **502 Bad Gateway:** if the Caddy log says `lookup web ... no such host`, the app isn't on Caddy's network: redo step 3, then `docker compose up -d web`. Otherwise the app isn't running yet or crashed: check `docker compose ps web` and the `web` logs.
- **The build stops with "killed" or runs out of memory:** check swap with `free -h`. The VM needs its swap file switched on to build.
- **Everything was reset after a rebuild:** the data volume isn't attached. Check `docker-compose.override.yml` has the `volumes` lines from step 3.
