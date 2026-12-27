# Staging copy for security testing

A throwaway copy of the app for an AI pentest tool such as [ARTEX](https://github.com/BaaRai/ARTEX) to attack. **Never point the tool at the live site.**

Use two machines: this copy on its **own** Ubuntu server (not the live VPS), and ARTEX on your computer.

## 1. Server and addresses

1. Get an Ubuntu server (4 GB of memory is a comfortable size).
2. Point `staging`, `app.staging`, `chat.staging`, `home.staging` and `worldbuilder.staging` (all under nightfall-lightspeedai.xyz) at its IP. On Cloudflare, set them to **DNS only**.
3. In the server provider's firewall, allow port 443 and SSH from your IP only, and port 80 from anywhere (for the HTTPS certificate).

## 2. Start the app (on the server)

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
git clone https://github.com/Boss665/Project-Intelligence.git web
```

```bash
cd web/deploy/staging && cp web.env.example web.env && nano web.env
```

Set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` (12 characters or more), then:

```bash
sudo docker compose up -d --build
```

## 3. Test data

1. Sign in at https://home.staging.nightfall-lightspeedai.xyz and set up two-step sign-in.
2. Connect the AI with a **separate key that has a small spending cap**.
3. Under Users & access, add two students, a parent, a chat member and two Worldbuilder users. Put recognisable text in each, so a leak between accounts is obvious.

## 4. Run ARTEX (on your computer, with Docker)

Follow [ARTEX's install guide](https://github.com/BaaRai/ARTEX/blob/main/INSTALL.md) (on Windows, inside WSL):

```bash
git clone https://github.com/BaaRai/ARTEX.git
```

```bash
cd ARTEX && ./install.sh
```

Choose all-Docker, open http://localhost:8787 and add an AI key. On Mac or Windows, ARTEX needs its `docker-compose.desktop.yml` file included.

## 5. The test

Create a task and approve **only the five staging addresses** in Task Scope. Some links in the app still point to the live site: never approve those. Give it the student, parent and chat logins (not the admin's) and this brief:

> Test only the approved staging addresses. No denial-of-service. Do not attack Stripe, Cloudflare, the AI gateway or the email provider. In order of priority:
> 1. Access between accounts: another user's chats, worksheets, tutoring sessions, uploads or worlds; a parent adding a child who isn't theirs.
> 2. Admin panel and admin API as a student or signed out; faked Host or forwarded-IP headers; recovery sign-in and two-factor; reading AI provider keys.
> 3. Sign-in: guessing limits, reset links, cookies across subdomains, getting in before approval, CSRF.
> 4. Money and limits: faked Stripe webhooks, PayNow confirmation, reusing promo or reset codes, extending trials, locked AI tiers, usage limits under many requests at once.
> 5. Uploads and AI: malicious or oversized files, script injection in chat, worksheets or world entries, prompts that leak system prompts or other users' data.

## 6. Afterwards

Save ARTEX's findings, then delete the server, its DNS records and the test keys.
