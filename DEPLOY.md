# Putting Nightfall Study on the server

The app runs as one container, `web`, in the routing stack at `/opt/routing-stack` on the VPS, next to Caddy, NewAPI, Postgres and Redis. Caddy holds the HTTPS certificate for `app.nightfall-lightspeedai.xyz` and passes visitors to the app.

The app keeps everything it saves (accounts, settings, prompts, students' work, uploaded files) in a Docker volume called `web-data`. It does not touch NewAPI's Postgres.

This guide covers the server. Once the app is running, [SETUP.md](SETUP.md) covers signing in, connecting the AI and letting students in.

**Which part do you need?**

| Your situation | Go to |
| --- | --- |
| The server runs the earlier version on sample data (everything resets when the page reloads) | [Upgrading from the sample-data version](#upgrading-from-the-sample-data-version) |
| A new server, or the app has never been installed | [Installing from scratch](#installing-from-scratch) |
| The app already has sign-in and you've changed something on GitHub | [Updating after a change on GitHub](#updating-after-a-change-on-github) |

All commands are run on the server unless a step says otherwise. To get there, run this **on your own computer**:

```bash
ssh -i "$HOME/.ssh/oracle_vps.key" opc@213.35.114.162
```

---

## Upgrading from the sample-data version

The sample-data version has nothing worth keeping, so the upgrade is: get the new code, give the app an admin sign-in and somewhere to keep its data, then rebuild. Your Caddyfile stays as it is. Every command you need is in this section.

### Step 1: Get the new code

First merge the pull request on GitHub so the code is on `main`. Then:

```bash
cd /opt/routing-stack/web && git pull
git log --oneline -1
```

The last line should mention the backend or a merged pull request. If `git pull` says `Already up to date`, the pull request isn't merged yet.

### Step 2: Choose the admin sign-in

The admin account isn't created by signing up on the website. It comes from a small settings file, `web.env`, that only the server reads. This asks for the admin email and password (the password doesn't show as you type). Use a long password (12 characters or more) without a `'` in it.

```bash
cd /opt/routing-stack
read -p "Admin email: " AE
read -s -p "Admin password: " AP; echo
printf "ADMIN_EMAIL=%s\nADMIN_PASSWORD='%s'\nADMIN_NAME=Admin\n" "$AE" "$AP" > web.env
chmod 600 web.env; unset AP
cat web.env | sed 's/PASSWORD=.*/PASSWORD=(hidden)/'
```

The last line shows the file with the password hidden: your email and `ADMIN_PASSWORD=(hidden)`.

### Step 3: Give the app its settings and a data volume

This keeps a copy of the current `docker-compose.override.yml` as `docker-compose.override.yml.bak`, then rewrites it with two new parts: `env_file` (the admin sign-in from step 2) and `volumes` (where the app keeps its data). It also puts the app on the same Docker networks as Caddy (so visitors reach it) and NewAPI (so it can reach the AI).

```bash
cd /opt/routing-stack
cp docker-compose.override.yml docker-compose.override.yml.bak
NETS=$(for c in routing-stack-caddy-1 routing-stack-new-api-1; do docker inspect $c --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' 2>/dev/null; done | tr ' ' '\n' | sed 's/^routing-stack_//' | grep -v '^$' | sort -u | tr '\n' ' ')
echo "Networks to join: $NETS"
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

The file it prints should include `env_file: ./web.env` and `- web-data:/data`, and the list at the end should include `web`.

### Step 4: Rebuild and check

```bash
cd /opt/routing-stack
docker compose up -d --build web
docker compose ps web
docker compose exec caddy wget -qO- http://web:3000/api/health
```

The build takes a few minutes. `docker compose ps web` should say **(healthy)** after about 30 seconds (run it again if it says "starting"), and the last command should print `{"ok":true}`.

### Step 5: Sign in

Open https://app.nightfall-lightspeedai.xyz. You'll now see a **Sign in** page instead of the app. Sign in with the admin email and password from step 2, then carry on with [SETUP.md](SETUP.md).

Your Caddyfile still asks for the old `/admin` password (user `admin`) in front of the admin panel. Keep it: it's a second lock on top of the app's own admin sign-in. (The admin panel now lives on `home.`; [step 6c](#6c-put-the-admin-panel-on-home) moves this gate there.)

---

## Installing from scratch

### 1. Get the code onto the server

```bash
sudo dnf -y install git
cd /opt/routing-stack
git clone https://github.com/Boss665/Project-Intelligence.git web
```

### 2. Choose the admin sign-in

The admin account isn't created by signing up on the website. It comes from a small settings file, `web.env`, that only the server reads. Use a long password (12 characters or more) without a `'` in it.

```bash
cd /opt/routing-stack
read -p "Admin email: " AE
read -s -p "Admin password: " AP; echo
printf "ADMIN_EMAIL=%s\nADMIN_PASSWORD='%s'\nADMIN_NAME=Admin\n" "$AE" "$AP" > web.env
chmod 600 web.env; unset AP
cat web.env | sed 's/PASSWORD=.*/PASSWORD=(hidden)/'
```

The last line shows the file with the password hidden. `chmod 600` means only you (and Docker) can read it. To use your own name in the app, change `ADMIN_NAME=Admin` later (see [The settings file](#the-settings-file-webenv)).

### 3. Add the app to the stack

This adds the `web` service without touching `docker-compose.yml`, which Docker Compose combines with the override file automatically. The app joins the same Docker networks as Caddy (so Caddy can reach it by the name `web`) and as NewAPI (so the app can reach the gateway by the name `new-api`). Caddy must be running for this step.

```bash
cd /opt/routing-stack
NETS=$(for c in routing-stack-caddy-1 routing-stack-new-api-1; do docker inspect $c --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' 2>/dev/null; done | tr ' ' '\n' | sed 's/^routing-stack_//' | grep -v '^$' | sort -u | tr '\n' ' ')
echo "Networks to join: $NETS"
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

The file should show `env_file: ./web.env` and `- web-data:/data`, and the list of services should include `web`.

### 4. Build and start it

The first build takes a few minutes on the Arm VM.

```bash
docker compose up -d --build web
docker compose ps web
docker compose exec caddy wget -qO- http://web:3000/api/health
```

`docker compose ps web` should say **(healthy)** after about 30 seconds. The last line should print `{"ok":true}`. If it says `bad address 'web'`, the app isn't on Caddy's network: check that `docker-compose.override.yml` lists the same networks Caddy is on.

### 5. Point Caddy at the app

This replaces the Caddyfile with a complete, known-good one and keeps the original as `Caddyfile.bak`. It puts a second password (a "gate") in front of `/admin`, on top of the app's own admin sign-in.

```bash
cd /opt/routing-stack
[ -f Caddyfile.bak ] || cp Caddyfile Caddyfile.bak
read -s -p "Choose a password for the /admin gate: " PW; echo
HASH=$(docker run --rm caddy:2 caddy hash-password --plaintext "$PW"); unset PW
echo "${HASH:0:4}"
```

The last line should print `$2a$`. Then write the file, check it and restart Caddy:

```bash
printf 'app.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 25MB\n\t}\n\tbasic_auth /admin* {\n\t\tadmin %s\n\t}\n\treverse_proxy web:3000\n}\n' "$HASH" > Caddyfile
docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro,Z" caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose restart caddy
```

`validate` should end with `Valid configuration`.

Now open https://app.nightfall-lightspeedai.xyz, sign in with the admin email and password from step 2, and continue with [SETUP.md](SETUP.md).

### 6. Show the main website on the main domain

The app also serves the Nightfall products website. It appears at `https://nightfall-lightspeedai.xyz` (and `www.`) once Caddy sends that domain to the app too. Other paths on the main domain, such as `/login`, are sent on to `app.`.

First, at your domain registrar, add two DNS **A** records pointing to the server's address, `213.35.114.162`: one for `@` (the bare domain) and one for `www`. Check they've arrived (this can take a few minutes), on your own computer or the server:

```bash
getent hosts nightfall-lightspeedai.xyz www.nightfall-lightspeedai.xyz
```

Both lines should show `213.35.114.162`. Then add the website to the Caddyfile (it's only added once, however many times you run this), check it and restart Caddy:

```bash
cd /opt/routing-stack
PROXY='reverse_proxy web:3000'
if grep -qF '(nightfall_cloudflare)' Caddyfile; then PROXY='import nightfall_cloudflare'; fi
grep -q '^nightfall-lightspeedai.xyz' Caddyfile || printf '\nnightfall-lightspeedai.xyz, www.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 1MB\n\t}\n\t%s\n}\n' "$PROXY" >> Caddyfile
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  docker compose restart caddy
```

Caddy gets the HTTPS certificates for the new names by itself on the first visit. Open https://nightfall-lightspeedai.xyz: you should see the products page, and **Open Nightfall Study** should take you to `app.`. Until the DNS records exist, Caddy logs certificate errors for these names; the app on `app.` keeps working.

Worldbuilder has its own subdomain and Caddy block: see [step 6d](#6d-put-worldbuilder-on-worldbuilder). Tactical Simulator will get `tactical.` when it launches.

### 6b. Put the Chat site on `chat.`

The same app also serves Nightfall Chat, the everyday-chat site, at `https://chat.nightfall-lightspeedai.xyz`. It shares the database, accounts and plans with Study; the old Chat page on `app.` (`/chat`) now sends people there.

1. At your domain registrar (or in Cloudflare, if it's in front), add a DNS **A** record for `chat` pointing to `213.35.114.162`. Behind Cloudflare, turn its orange cloud on, like `app.`. Check it arrived with `getent hosts chat.nightfall-lightspeedai.xyz`.
2. Add the site to the Caddyfile (only added once), check it and restart Caddy. If the shared Cloudflare configuration from [step 10](#10-only-accept-traffic-from-cloudflare-authenticated-origin-pulls) is already in place, the command imports it.

```bash
cd /opt/routing-stack
PROXY='reverse_proxy web:3000'
if grep -qF '(nightfall_cloudflare)' Caddyfile; then PROXY='import nightfall_cloudflare'; fi
grep -q '^chat\.nightfall-lightspeedai\.xyz' Caddyfile || printf '\nchat.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 1MB\n\t}\n\t%s\n}\n' "$PROXY" >> Caddyfile
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  docker compose restart caddy
```

3. Turnstile needs nothing new if its widget lists `nightfall-lightspeedai.xyz`: a hostname there covers its subdomains too, `chat.` included. (Only if the bot check on the Chat site's sign-in shows an error, add `chat.nightfall-lightspeedai.xyz` under **Turnstile → your widget → Hostname management**.)

Open https://chat.nightfall-lightspeedai.xyz: you should see the **Nightfall Chat** sign-in. Each site has its own sign-in (the same email and password work on both).

To try the Chat site on your own computer, open http://chat.localhost:3000 (browsers send `*.localhost` to your computer).

### 6c. Put the admin panel on `home.`

The admin panel for every product (Study and the Chat site) lives at `https://home.nightfall-lightspeedai.xyz`. `/admin` on `app.` or `chat.` sends you there, and so does the admin's recovery sign-in (`/login/recovery`). Any other page on `home.` goes to Study.

1. Add a DNS **A** record for `home` pointing to `213.35.114.162` (orange cloud on, if Cloudflare is in front). Check it with `getent hosts home.nightfall-lightspeedai.xyz`.
2. Add the `home.` block to the Caddyfile, with the same `/admin` gate password as `app.`, then take the gate off `app.` (its `/admin` only redirects now, so the gate there would just ask twice). This keeps a copy first and changes nothing if run again. If the shared Cloudflare configuration is already in place, the command imports it.

```bash
cd /opt/routing-stack
cp Caddyfile Caddyfile.before-home
HASH=$(awk '/basic_auth \/admin\*/{getline; print $2; exit}' Caddyfile)
echo "${HASH:0:4}"
```

The last line should print `$2a$` (the gate's hash, copied from the `app.` block). If it prints nothing, make a new one with the two `read`/`HASH=` lines from [step 5](#5-point-caddy-at-the-app). Then:

```bash
PROXY='reverse_proxy web:3000'
if grep -qF '(nightfall_cloudflare)' Caddyfile; then PROXY='import nightfall_cloudflare'; fi
grep -q '^home\.nightfall-lightspeedai\.xyz' Caddyfile || printf '\nhome.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 25MB\n\t}\n\tbasic_auth /admin* {\n\t\tadmin %s\n\t}\n\t%s\n}\n' "$HASH" "$PROXY" >> Caddyfile
sed -i '/^app\.nightfall-lightspeedai\.xyz {/,/^}/{/^\tbasic_auth \/admin\* {/,/^\t}/d}' Caddyfile
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  docker compose restart caddy
```

To undo: `cp Caddyfile.before-home Caddyfile && docker compose restart caddy`.

3. Turnstile: as for `chat.`, `nightfall-lightspeedai.xyz` in the widget's hostnames covers `home.` too.

Open https://home.nightfall-lightspeedai.xyz: the browser asks for the gate (user `admin`), then the app's sign-in. Sign in as the admin; you land on Users & access. Each site has its own sign-in, so you sign in on `home.` once even if you're signed in on `app.`.

**Until `home.` works**, `/admin` on `app.` sends you to an address that doesn't answer yet. To keep the admin panel on `app.` for now, add `ADMIN_HOSTS=` (empty) to `web.env` and run `docker compose up -d web`; take the line out once `home.` is ready.

### 6d. Put Worldbuilder on `worldbuilder.`

The same app also serves Nightfall Worldbuilder, at `https://worldbuilder.nightfall-lightspeedai.xyz`. It's in private testing: anyone can reach the sign-in page, but only the admin and people on the **Contributor** plan get past it.

1. Add a DNS **A** record for `worldbuilder` pointing to `213.35.114.162` (orange cloud on, if Cloudflare is in front). Check it with `getent hosts worldbuilder.nightfall-lightspeedai.xyz`.
2. Add the site to the Caddyfile (only added once), check it and restart Caddy. If the shared Cloudflare configuration is already in place, the command imports it. Its size limit is 25MB, not the Chat site's 1MB, because a map or a storyboard is saved in one go; the app has its own, lower limits.

```bash
cd /opt/routing-stack
PROXY='reverse_proxy web:3000'
if grep -qF '(nightfall_cloudflare)' Caddyfile; then PROXY='import nightfall_cloudflare'; fi
grep -q '^worldbuilder\.nightfall-lightspeedai\.xyz' Caddyfile || printf '\nworldbuilder.nightfall-lightspeedai.xyz {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 25MB\n\t}\n\t%s\n}\n' "$PROXY" >> Caddyfile
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  docker compose restart caddy
```

3. Turnstile: as for `chat.`, `nightfall-lightspeedai.xyz` in the widget's hostnames covers `worldbuilder.` too.

Open https://worldbuilder.nightfall-lightspeedai.xyz and sign in as the admin. To let in a tester, put them on the Contributor plan under **Users & access**; they then see a Worldbuilder link in Study's and Chat's sidebars.

### 7. Protect against floods (DDoS)

The app limits how fast any one address or account can send requests (see `src/server/rate-limit.ts`): 300 a minute per address (kept high because a school or home network puts many students behind one address), 60 a minute per account, and 8 AI requests and 6 uploads or downloads a minute per account. Anyone who goes over is asked to wait a moment. That stops one person or script hammering the app, but it can't stop a real flood: by the time a request reaches the app, it has already used the server's bandwidth. These two steps add protection in front of the app.

**a. Cap request size in Caddy.** New installs already have this from steps 5 and 6: 25 MB on `app.` (for uploads) and 1 MB on the main website (it takes no uploads). If your Caddyfile was made before these were added, run this once (each line changes nothing if its cap is already there):

```bash
cd /opt/routing-stack
grep -A2 '^app\.nightfall-lightspeedai\.xyz {' Caddyfile | grep -q request_body || sed -i '/^app\.nightfall-lightspeedai\.xyz {/a\\trequest_body {\n\t\tmax_size 25MB\n\t}' Caddyfile
grep -A2 '^nightfall-lightspeedai\.xyz, ' Caddyfile | grep -q request_body || sed -i '/^nightfall-lightspeedai\.xyz, /a\\trequest_body {\n\t\tmax_size 1MB\n\t}' Caddyfile
docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro,Z" caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose restart caddy
```

**b. Put Cloudflare in front (free plan).** This is the real flood protection: Cloudflare sits between visitors and the server, hides the server's address and soaks up floods before they reach you.

1. Sign up at cloudflare.com, **Add a site** and enter `nightfall-lightspeedai.xyz`. Pick the Free plan.
2. Cloudflare copies your DNS records. Check there are **A** records for `app`, `@` and `www` pointing to `213.35.114.162`, each with the cloud **orange** (Proxied).
3. At your domain registrar, change the nameservers to the two Cloudflare gives you. It can take up to a day; Cloudflare emails you when it's active.
4. In Cloudflare, under **SSL/TLS → Overview**, choose **Full (strict)**. Caddy's certificates keep working behind it.
5. Configure the trusted visitor IP and authenticated HTTPS for every host as described in [step 10](#10-only-accept-traffic-from-cloudflare-authenticated-origin-pulls).
6. Restrict inbound web traffic to Cloudflare at the hosting firewall, for IPv4 and IPv6. If Docker publishes Caddy's ports, the hosting firewall or a Docker-aware firewall must enforce those restrictions. If the server uses `ufw`, this allows ports 80 and 443 only from Cloudflare's published addresses. It doesn't touch SSH (port 22), so you can't lock yourself out, but run `sudo ufw status` first: if ufw isn't active, check with your hosting provider's firewall instead.

   ```bash
   for ip in $(curl -fsS https://www.cloudflare.com/ips-v4) $(curl -fsS https://www.cloudflare.com/ips-v6); do sudo ufw allow proto tcp from "$ip" to any port 80,443; done
   sudo ufw delete allow 80/tcp
   sudo ufw delete allow 443/tcp
   sudo ufw status numbered
   ```

   The two `delete` lines remove the old "open to everyone" rules; if one says `Could not delete non-existent rule`, that's fine. The last command should list ports 80 and 443 only next to Cloudflare addresses. Docker can publish ports past ufw: if `docker compose ps caddy` shows `0.0.0.0:443->443`, also ask your hosting provider's firewall to allow 80 and 443 only from the addresses at https://www.cloudflare.com/ips/.

7. If the site is ever under attack, turn on **Security → Settings → I'm Under Attack mode** in Cloudflare until it passes.

### 8. Turnstile (bot check on sign-in and sign-up)

The sign-in and sign-up forms show Cloudflare's Turnstile check, so bots can't guess passwords or flood the app with sign-ups. The widget's public **site key** is already in the app (`TURNSTILE_SITE_KEY` in `src/lib/config.ts`). The **secret key** must only be on the server, never in git. Add it to `web.env`, then apply it:

```bash
read -s -p "Turnstile secret key: " TS; echo
echo "TURNSTILE_SECRET_KEY=$TS" >> /opt/routing-stack/web.env; unset TS
cd /opt/routing-stack && docker compose up -d web
```

Then check, in the Cloudflare dashboard under **Turnstile → your widget → Hostname management**, that `nightfall-lightspeedai.xyz` is listed (it covers `app.`, `chat.` and `home.` too), or the widget shows an error on the live site. To try it on your own computer, add `localhost` there too, or use Cloudflare's test keys: site key `1x00000000000000000000AA` (in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`) with secret `1x0000000000000000000000000000000AA`, which always pass.

If the secret is ever leaked, use **Rotate secret key** on the widget in Cloudflare and update `web.env` the same way.

### 9. Admin backup code (backup sign-in)

The backup code is a second way into the admin account, for when the password or the phone with the authenticator app is lost: on the sign-in page, open `/login/recovery` (https://home.nightfall-lightspeedai.xyz/login/recovery; nothing links to it) and enter the admin email and the code. Only the code's hash is kept, in `web.env` on the server, so nobody can change it from the website, not even someone signed in as the admin. This makes a code, shows it once on screen, and saves its hash (it replaces any earlier one):

```bash
cd /opt/routing-stack
sed -i '/^ADMIN_BACKUP_HASH=/d' web.env
docker run --rm node:24-alpine node -e 'const c=require("crypto");const code=c.randomBytes(10).toString("hex");const salt=c.randomBytes(16);console.error("Your admin backup code: "+code.match(/.{4}/g).join("-")+"  (write it down; it is shown only once)");console.log("ADMIN_BACKUP_HASH=\x27scrypt$"+salt.toString("hex")+"$"+c.scryptSync(code,salt,64).toString("hex")+"\x27");' >> web.env
docker compose up -d web
```

Write the code down (a password manager or a printout in a safe place) before you close the terminal. The dashes are optional when you type it. Keep it as safe as the password: it opens the admin account on its own.

- **Changing it, or if it's lost or leaked:** run the same four lines again. The old code stops working, and the admin is signed out everywhere.
- **Turning it off:** run `sed -i '/^ADMIN_BACKUP_HASH=/d' web.env` and `docker compose up -d web`.

#### Password-reset email

Students and parents who forget their password use **Forgot password?** on the sign-in page: they enter their email and get a link, good for one hour and one use, that lets them choose a new password (it also signs them out everywhere). To make the emails go out:

1. Make a free account at [resend.com](https://resend.com), then **Domains → Add domain** and add the DNS records it shows at your DNS provider (Cloudflare). Wait until the domain says *Verified*.
2. **API Keys → Create API key** (permission: *Sending access*). Copy the key.
3. Add both settings to `web.env` and apply them (the key is never shown on screen):

```bash
read -s -p "Resend API key: " RK; echo
echo "RESEND_API_KEY=$RK" >> /opt/routing-stack/web.env; unset RK
echo "MAIL_FROM=Nightfall Study <no-reply@nightfall-lightspeedai.xyz>" >> /opt/routing-stack/web.env
cd /opt/routing-stack && docker compose up -d web
```

The admin account is not emailed (its password is `ADMIN_PASSWORD`, and the backup code above is its way back in). Two-step sign-in stays on after a reset, so someone with only the email still can't sign in.

**Two-step sign-in (2FA).** Anyone can turn on two-step sign-in with an authenticator app: students under Settings, parents at the bottom of the Family page, the admin in the admin sidebar. Then signing in needs the password and the 6-digit code from the app. If a student or parent loses their phone, turn it off for them under **Users & access** (**Turn off 2FA**). If the admin loses theirs, sign in with the backup code and turn it off, or set it up again, in the admin sidebar.

#### Online payments (Stripe)

Parents and chat members pay online through Stripe Checkout: a card subscription that renews every 30 days until they turn it off, or a one-off payment by PayNow (QR code in their bank app) or card. Each payment adds 30 days. You don't need to make products or prices in Stripe: the app sends the plan and price with each checkout. The time is added as soon as the payment goes through, with no admin step. Without these settings only the manual PayNow transfer is offered.

Use a Stripe account you control yourself, not one made by another platform (an account that says it's "controlled by" another company can't be used this way). PayNow must be switched on under **Settings → Payment methods**.

1. **Developers → API keys:** copy the **Secret key** (`sk_live_…`; use `sk_test_…` first to try it with Stripe's test cards and test PayNow).
2. **Developers → Webhooks → Add endpoint:** endpoint URL `https://app.nightfall-lightspeedai.xyz/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `invoice.paid`, `customer.subscription.updated` and `customer.subscription.deleted`. After saving, copy its **Signing secret** (`whsec_…`).
3. **Settings → Billing → Customer portal:** press **Save** (or **Activate**) once, with **Update payment methods** on. The **Change card** button opens this page.
4. Add both to `web.env` and apply them (the keys are never shown on screen):

```bash
read -s -p "Stripe secret key: " SK; echo
read -s -p "Stripe webhook signing secret: " WS; echo
printf "STRIPE_SECRET_KEY=%s\nSTRIPE_WEBHOOK_SECRET=%s\n" "$SK" "$WS" >> /opt/routing-stack/web.env; unset SK WS
cd /opt/routing-stack && docker compose up -d web
```

5. Make a test payment from a parent account (test card `4242 4242 4242 4242`, any future date and CVC), once as **Subscribe (card)** and once as **Pay for 30 days**. It should show under **Payments → Last 90 days** as *Stripe · Confirmed*, and in the Stripe dashboard under **Payments**.

Leave Stripe's **Managed Payments** (merchant of record) off: the app opens ordinary Checkout pages, which pay Stripe's normal fees (PayNow 1.3%, Singapore cards 3.4% + S$0.50, plus Stripe Billing's 0.7% on subscription payments). The manual PayNow transfer stays available as a fallback; switch it off under **Payments → Offer the PayNow transfer**.

### 10. Only accept traffic from Cloudflare (Authenticated Origin Pulls)

Use this procedure on fresh installs and on existing Caddyfiles that already have client authentication on some hosts. It covers the apex, `www.`, `app.`, `chat.`, `home.` and `worldbuilder.` hostnames.

1. In Cloudflare DNS, confirm all six records are **Proxied**. Set **SSL/TLS → Overview** to **Full (strict)**. Enable zone-wide **Authenticated Origin Pulls** under **SSL/TLS → Origin Server**. The Caddy configuration below uses Cloudflare's shared origin-pull certificate. Keep the hosting firewall restricted to Cloudflare ranges. If the zone uses a custom origin-pull certificate, use its corresponding trust certificate instead.
2. Back up the current Caddyfile and download the trust certificate. Verify that it parses as a certificate before mounting it.

   ```bash
   cd /opt/routing-stack
   cp -p Caddyfile "Caddyfile.before-origin-lock.$(date +%Y%m%d%H%M%S)"
   curl -fsS https://developers.cloudflare.com/ssl/static/authenticated_origin_pull_ca.pem -o cloudflare-origin-pull-ca.pem
   openssl x509 -in cloudflare-origin-pull-ca.pem -noout -subject -issuer -dates
   ```

   Add `./cloudflare-origin-pull-ca.pem:/etc/caddy/cloudflare-origin-pull-ca.pem:ro` to the **existing** Caddy service's volumes in Compose. Confirm Caddy is the public HTTPS listener and `web:3000` has no publicly published port.
3. Merge the following into the Caddyfile's global options block. Replace `CLOUDFLARE_CIDRS` with the space-separated ranges from [Cloudflare's published IPv4 and IPv6 lists](https://www.cloudflare.com/ips/). Use the complete current lists and keep them up to date. These rules assume Cloudflare connects to Caddy directly. If an additional load balancer sits in front of Caddy, establish how it authenticates Cloudflare and passes the visitor address before applying these rules.

   ```caddyfile
   {
       servers :443 {
           strict_sni_host on
           trusted_proxies static CLOUDFLARE_CIDRS
           client_ip_headers CF-Connecting-IP
       }
   }
   ```

4. Copy the contents of [the shared Caddy snippet](deploy/nightfall-cloudflare.caddy) after the global options. In each public Nightfall site block, replace its existing `tls` client-auth configuration and `reverse_proxy web:3000` with `import nightfall_cloudflare`. Keep existing request body limits and the admin Basic Auth gate. The four site blocks are typically apex and `www.` together, then `app.`, `chat.` and `home.` individually. Every block needs the import. The snippet requires a verified client certificate, sends HSTS over HTTPS, and overwrites `X-Nightfall-Client-IP` with the address Caddy resolved. Caddy only reads `CF-Connecting-IP` from a trusted network peer.
5. Validate with the Compose mounts and reload Caddy. A new certificate mount requires recreating the Caddy container. If validation fails, leave the running container in place and correct the candidate configuration.

   ```bash
   docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   docker compose up -d --force-recreate caddy
   ```

   Once the new proxy config is active, replace any existing `CLIENT_IP_HEADER` line in `web.env` with `CLIENT_IP_HEADER=x-nightfall-client-ip`, then run `docker compose up -d --force-recreate web`. Keep the production `TURNSTILE_SECRET_KEY` configured.
6. Verify every host loads through Cloudflare and returns HSTS. From a network outside Cloudflare, confirm the origin firewall blocks direct connections. Also check each site's TLS policy in staging or from an approved network that can reach the origin: connections without a trusted client certificate must fail. Verify a normal sign-in and reset on a dedicated test account, confirm the same visitor maps to the same rate-limit bucket across Cloudflare edges, and check that a visiting browser can still load Turnstile and complete sign-in under the CSP.

For rollback, restore the backed-up Caddyfile and its matching `CLIENT_IP_HEADER` setting together. Keep the hosting firewall restrictions in place.

### 11. Lock down the admin panel

The app does its part on its own once this version is running:

- **Two-step sign-in is required for the admin panel.** The first time you sign in after upgrading, the panel asks you to set it up with an authenticator app (Aegis, Authy, Google Authenticator). Until you do, it shows only that screen. It can't be switched off while required; to move it to a new phone, sign in with the [backup code](#9-admin-backup-code-backup-sign-in) and set it up again. `ADMIN_REQUIRE_2FA=0` turns the requirement off (don't, in production).
- **Admin sign-ins last 12 hours** (`ADMIN_SESSION_HOURS`), not 30 days like everyone else's.
- **Every admin sign-in and every change made in the panel is logged** under Admin → Access log, kept 180 days. A sign-in from an address the admin hasn't used before is emailed to the admin (needs [password-reset email](#password-reset-email) set up).

Optionally, let only your own addresses reach the panel. Elsewhere the admin pages and API answer "not found", and the admin account can't sign in:

```bash
cd /opt/routing-stack
echo "ADMIN_ALLOWED_IPS=203.0.113.7" >> web.env   # your address (curl ifconfig.me), a range like 203.0.113.0/24, or your VPN's address
docker compose up -d web
```

This trusts the address the app sees, so check that's really yours first: sign in, open Access log, and compare the address shown with `curl ifconfig.me` on your computer. Behind Cloudflare it's only right once `CLIENT_IP_HEADER` is set as in [step 10](#10-only-accept-traffic-from-cloudflare-authenticated-origin-pulls); otherwise every visitor looks like a Cloudflare address and you'd lock yourself out. If that happens, remove the line from `web.env` over SSH and run `docker compose up -d web` again.

Home addresses change now and then. A VPN with a fixed address (WireGuard on a small instance, or Tailscale) avoids that: allow the VPN's address instead. Restricting the admin port and SSH in the Oracle Cloud security list is done in the Oracle console, not here.

**Sign-up checks.** Self sign-ups that use the same inbox as an existing account (`you+2@gmail.com`, `y.o.u@gmail.com`), a throwaway email domain, or a domain that can't receive mail are marked under Users & access → Waiting for approval, for you to look at before approving. They aren't blocked, since real people use these too. Free trials go to one inbox once, so `+tag` addresses don't get extra trials (a parent's children still each get theirs). The app knows the commonest throwaway domains; for the full list:

```bash
cd /opt/routing-stack
docker compose exec web node -e 'fetch("https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf").then(r=>{if(!r.ok)throw new Error(r.status);return r.text()}).then(t=>require("fs").writeFileSync("/data/disposable-domains.txt",t))'
echo "DISPOSABLE_DOMAINS_FILE=/data/disposable-domains.txt" >> web.env
docker compose up -d web
```

The list is saved in the `web-data` volume, so it survives rebuilds. Run the `docker compose exec` line again now and then to refresh it, then `docker compose restart web`.

## Updating after a change on GitHub

```bash
cd /opt/routing-stack/web && git pull
cd /opt/routing-stack && docker compose up -d --build web
```

Everything saved stays in the `web-data` volume across rebuilds. If the database needs changes for a new version, the app makes them itself when it starts.

## Ending the test launch

The app ships in **test launch** mode (`testLaunch()` in `src/lib/config.ts`): only the Lite AI tier (Standard and Pro show as "Coming soon"; the admin can still use them), no payments, no sign-up form (people email `contact@nightfall-lightspeedai.xyz` and you make their account), and Study for Primary 1 to 6 only (Secondary and JC show as "Coming soon").

While it's on, you make accounts by hand: when someone emails, open **Users & access → Add an account**, pick student, parent or chat member, and send them the email and password you chose (they can change it with Forgot password). Their free trial starts at once and still runs out, so give testers more time with **+30 days** on Users & access, or put them on the **Contributor** plan.

The setting is built into the app, so ending it takes a rebuild. Add a build argument to the `web` service in `docker-compose.override.yml`:

```yaml
services:
  web:
    build:
      args:
        NEXT_PUBLIC_TEST_LAUNCH: "0"
```

then rebuild:

```bash
cd /opt/routing-stack && docker compose up -d --build web
```

Take the argument out (or set it to `"1"`) and rebuild to turn the test launch back on.

## The settings file (`web.env`)

`/opt/routing-stack/web.env` holds the app's private settings. After editing it (`nano /opt/routing-stack/web.env`), apply it with:

```bash
cd /opt/routing-stack && docker compose up -d web
```

| Setting | What it does |
| --- | --- |
| `ADMIN_EMAIL` | The admin's sign-in email. |
| `ADMIN_PASSWORD` | The admin's password. Change it here; the new one works after `docker compose up -d web`. |
| `ADMIN_NAME` | The name shown for the admin in the app (optional). |
| `ADMIN_BACKUP_HASH` | The hash of the admin's backup code, a second way to sign in as the admin. Made by the command in [step 9](#9-admin-backup-code-second-sign-in-step); never type the code itself here. |
| `RESEND_API_KEY` | The API key from [Resend](https://resend.com) (starts with `re_`), used to email password-reset links and Worldbuilder invitations. Without it, "Forgot password?" says it sent an email but nothing goes out (see [password-reset email](#password-reset-email)). |
| `MAIL_FROM` | Who reset emails come from, on a domain you verified in Resend, e.g. `Nightfall Study <no-reply@nightfall-lightspeedai.xyz>`. |
| `APP_ORIGIN` | Optional. The app's public address, used for the link in reset emails. Defaults to `https://app.nightfall-lightspeedai.xyz`. |
| `CHAT_ORIGIN` | Optional. The Chat site's public address, used for reset links asked for there and for Study's old `/chat` link. Defaults to `https://chat.nightfall-lightspeedai.xyz`. |
| `CHAT_HOSTS` | Optional. Hosts that show the Chat site, comma-separated. Defaults to `chat.nightfall-lightspeedai.xyz,chat.localhost`. |
| `WORLD_ORIGIN` | Optional. Worldbuilder's public address, used in invitations and for reset links asked for there. Defaults to `https://worldbuilder.nightfall-lightspeedai.xyz`. |
| `WORLD_HOSTS` | Optional. Hosts that show Worldbuilder, comma-separated. Defaults to `worldbuilder.nightfall-lightspeedai.xyz,worldbuilder.localhost`. |
| `ADMIN_HOSTS` | Optional. Hosts that show the admin panel, comma-separated. Defaults to `home.nightfall-lightspeedai.xyz,home.localhost`. Set it empty (`ADMIN_HOSTS=`) to serve the admin panel on every host, as before (see [step 6c](#6c-put-the-admin-panel-on-home)). |
| `ADMIN_ORIGIN` | Optional. Where `/admin` on the other sites is sent. Defaults to `https://home.nightfall-lightspeedai.xyz`. |
| `APP_SECRET` | Optional. The secret that encrypts saved API keys. Leave it out and the app makes one and keeps it in the data volume, which is the simplest choice. |
| `STRIPE_SECRET_KEY` | The Stripe secret key (`sk_live_…`), for online payments by PayNow or card (see [online payments](#online-payments-stripe)). Without it only the manual PayNow transfer is offered. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret (`whsec_…`) of the Stripe webhook that tells the app a payment went through. |
| `TURNSTILE_SECRET_KEY` | The Cloudflare Turnstile **secret** key, which checks that sign-ins and sign-ups come from a person, not a bot (see [Turnstile](#turnstile-bot-check-on-sign-in-and-sign-up)). Without it the check is skipped, and the Study waitlist form on the main website is closed. |
| `CLIENT_IP_HEADER` | Optional. Where to read a visitor's real address for rate limits. Leave it out behind Caddy alone. For Cloudflare, use `x-nightfall-client-ip` only after the trusted Caddy configuration is live (see [step 10](#10-only-accept-traffic-from-cloudflare-authenticated-origin-pulls)). |
| `ADMIN_REQUIRE_2FA` | Optional. `1` (the default in production) keeps the admin panel locked until the admin turns on two-step sign-in; `0` doesn't (see [step 11](#11-lock-down-the-admin-panel)). |
| `ADMIN_SESSION_HOURS` | Optional. How long an admin sign-in lasts, in hours. Defaults to `12`. |
| `ADMIN_ALLOWED_IPS` | Optional. Addresses or ranges that may reach the admin panel, comma-separated, e.g. `203.0.113.7,2001:db8::/48`. Elsewhere it answers "not found". Unset: any address. Read [step 11](#11-lock-down-the-admin-panel) first. |
| `DISPOSABLE_DOMAINS_FILE` | Optional. A file of throwaway email domains, one a line, used to mark sign-ups for review (see [step 11](#11-lock-down-the-admin-panel)). |
| `SIGNUP_MX_CHECK` | Optional. `0` stops the check that a sign-up's email domain can receive mail. |
| `APP_TIMEZONE` | Optional. The time zone for "today" and the daily message cap. Defaults to `Asia/Singapore`. |

Two things to know:

- **Changing `ADMIN_EMAIL` adds a second admin** rather than renaming the first, so both emails can sign in as admin. To get rid of the old one, ask for a "remove admin" option to be added; there isn't one yet.
- **If you ever set `APP_SECRET`, never change or lose it.** Saved gateway and provider keys can only be read with the secret they were saved under. If it's lost, enter the keys again in the admin panel.

## Backing up and restoring

Everything the app stores is in the `web-data` volume: the database, uploaded syllabus files, and the secret that unlocks saved API keys. This saves a copy into `/opt/routing-stack`:

```bash
cd /opt/routing-stack
docker volume ls | grep web-data
docker run --rm -v routing-stack_web-data:/data -v "$PWD":/backup alpine tar czf /backup/web-data-$(date +%F).tgz -C /data .
ls -lh web-data-*.tgz
```

The first command shows the volume's full name. If it isn't `routing-stack_web-data`, use the name it shows in the second command.

Then copy the backup to your own computer. Run this **on your computer**, not the server:

```bash
scp -i "$HOME/.ssh/oracle_vps.key" "opc@213.35.114.162:/opt/routing-stack/web-data-*.tgz" .
```

Keep backups somewhere safe: they contain student accounts and their work, and the secret for your API keys.

To restore a backup (this replaces everything the app holds now):

```bash
cd /opt/routing-stack
docker compose stop web
docker run --rm -v routing-stack_web-data:/data -v "$PWD":/backup alpine sh -c "rm -rf /data/* && tar xzf /backup/web-data-2026-11-16.tgz -C /data"
docker compose start web
```

Change `web-data-2026-11-16.tgz` to the name of your backup file.

## If something goes wrong

```bash
cd /opt/routing-stack
docker compose logs --tail=50 web caddy
```

| What you see | What it means and what to do |
| --- | --- |
| Can't sign in as admin | The `web` log says `No admin account yet` when `web.env` wasn't read. Check the file exists, that `docker-compose.override.yml` has the `env_file` line, then run `docker compose up -d web`. |
| "Too many tries. Wait 15 minutes" | Wait for the 15-minute window to expire. The app caps attempts per address and email, and also caps verified credential attempts for an email across addresses. |
| "The AI couldn't answer just now" | The `web` log has a line starting `[ai]` with the gateway's or provider's error. See [SETUP.md](SETUP.md#if-the-ai-doesnt-answer). |
| 502 Bad Gateway | If the Caddy log says `lookup web ... no such host`, the app isn't on Caddy's network: redo [step 3](#3-add-the-app-to-the-stack), then `docker compose up -d web`. Otherwise the app isn't running yet or crashed: check `docker compose ps web` and the `web` logs. |
| The build stops with "killed" | The server ran out of memory while building. Check swap is on with `free -h`; the VM needs its swap file switched on to build. |
| Everything was reset after a rebuild | The data volume isn't attached. Check `docker-compose.override.yml` has the `volumes` lines from [step 3](#3-add-the-app-to-the-stack). |
| The site still looks old | Your browser kept a saved copy. Press Ctrl+Shift+R (Cmd+Shift+R on a Mac). |
