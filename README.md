# Nightfall Study

A student AI study app for Singapore, primary to JC: a chat home screen, Study, Worksheets, Tutoring, Syllabus and Plans for students, and an admin panel for access, providers and API keys, AI tiers, system prompts, plans and usage.

The app has its own server built in: sign-up with admin approval, a database, and the calls to your AI gateway. Nothing is sample data any more.

## Run it

You need [Node.js](https://nodejs.org/) 22.13 or newer.

```bash
npm install
npm run dev
```

Set an admin sign-in first, then start it:

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' npm run dev
```

Then open http://localhost:3000 and sign in. Data is kept in a `data/` folder (ignored by git).

**Guides:**

- [DEPLOY.md](DEPLOY.md): install, upgrade, back up and fix the app on the VPS.
- [SETUP.md](SETUP.md): sign in as admin, connect the AI, set up tiers, prompts, plans and limits, and let students in.
- [DESIGN.md](DESIGN.md): the look, and when to use each colour.

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the production version |
| `npm start` | Serves the production build (run `npm run build` first) |
| `npm run lint` | Checks the code for common mistakes |
| `npm test` | Runs the server tests (time windows, billing, AI limits, request checks) on a throwaway database |

## Screens

| Address | Screen |
| --- | --- |
| `/site` | The main website: all Nightfall products. Shown at the root of the main domain |
| `/login`, `/signup` | Sign in, or ask for an account |
| `/pending` | Shown until an admin approves the account |
| `/` | Home: chat with the AI, with Model (Lite, Standard, Pro) and Effort pickers |
| `/study` | Turn notes into flashcards or quizzes |
| `/worksheets` | Make practice sheets by subject, level and topic (mixed MCQ, short-answer, structured and open-ended questions), downloadable as PDF or Word with working space and an optional answer key |
| `/tutoring` | Step-by-step tutoring sessions |
| `/syllabus` | The student's syllabus documents. Students email them in; the admin adds them from Users & access |
| `/chat` | Everyday chat about anything, not just schoolwork |
| `/contact` | Support email and beta notes |
| `/plans` | Plans, the student's trial or paid status, their parent link code, and a promo code box |
| `/family` | Parents: add or link children, see their trial and usage, choose and pay for plans |
| `/admin/users` | Approve sign-ups; change plans; suspend or remove students |
| `/admin/providers` | Gateway address and key; providers, their order and API keys |
| `/admin/tiers` | Model, reply length, prices and plan access for each AI tier |
| `/admin/prompts` | Edit the shared rules, each tier's prompt and the Primary Study / Worksheets / Tutoring prompts, with version history |
| `/admin/plans` | Plan prices, 5-hour/daily/weekly usage limits and included tiers; promo codes |
| `/admin/payments` | Confirm parents' PayNow payments; PayNow details and free-trial settings |
| `/admin/usage` | Usage and estimated cost by tier, provider, plan and student; spend limit |

## Where things live

```
src/
  app/                  One folder per screen (Next.js App Router)
    (student)/          Student screens and their shared sidebar
    admin/              Admin screens and their shared sidebar
    globals.css         Colours and fonts (design tokens)
  components/
    ui/                 Buttons, cards, form fields, switches, menus, dialogs
    chat/               Chat thread, message box, Model and Effort pickers
    student/            Student screens
    admin/              Admin screens
  lib/
    api.ts              The only place screens get data from: calls /api
    types.ts            The shape of every piece of data
    config.ts           App name, subjects, school levels, region, limits
    prompts.ts          The AI's system prompt and how it's assembled
    syllabus-primary.ts Primary 1–6 syllabus topics (Maths, Science, English) from the MOE documents
    profile.ts          The student profile: fields, limits and cleaning
  server/               Runs on the server only
    routes.ts           Every /api address and who may call it
    ai.ts               Checks, system prompt, gateway call, usage record
    billing.ts          Free trials, access checks, parent link codes, payments
    worksheet-export.ts Worksheet PDF (pdfkit, DejaVu Sans font) and Word (docx) files
    auth.ts             Sign-in sessions
    db.ts               The database (SQLite) and its tables
    crypto.ts           Password hashing and API key encryption
    extract.ts          Reads text from uploaded PDF, Word and text files
  app/site/             The main website (products page)
  components/site/      The website's starfield, product art, chat preview and motion
  lib/motion.ts         GSAP, registered once (use it inside useGSAP only)
  proxy.ts              Shows the website on the main domain; sends signed-out visitors to /login
```

To rename the app, change `APP_NAME` in `src/lib/config.ts`. To change colours, edit the tokens at the top of `src/app/globals.css`. [DESIGN.md](DESIGN.md) explains the look (a night sky, moonlight silver and one lamplight-gold signal) and when to use each colour.

## Main website

The same app also serves the main website for `nightfall-lightspeedai.xyz`. It shows every Nightfall product: Study (live, at `app.`), and Worldbuilder and Tactical Simulator (coming soon, planned at `worldbuilder.` and `tactical.`).

- `src/proxy.ts` checks the address each visitor asked for. On the main domain (and `www.`), `/` shows the website from `src/app/site`; any other path is sent to the same path on `app.`, so an old link such as `/login` still works.
- On any other address, the website is at `/site`. Locally, open http://localhost:3000/site.
- The domain, company name and Study address are in `src/lib/config.ts` (`MAIN_DOMAIN`, `COMPANY_NAME`, `STUDY_URL`).
- To serve the website on other hosts (a staging domain, say), set `SITE_HOSTS` to a comma-separated list, and `APP_ORIGIN` to where app paths should go.

DEPLOY.md has the Caddy and DNS steps.

## How the server works

- **Accounts.** Students and parents sign up and wait; an admin approves them under Users & access. Parents can also make logins for their children, which are ready at once. Students and parents can delete their own account (Settings, or the Family page) after typing their password; the admin account can only be changed on the server. Anyone can turn on two-step sign-in with an authenticator app (`src/server/totp.ts`); the admin can turn it off for someone who lost their phone.
- **Trials and payments.** Each student gets one free trial (3 days on the Free trial plan by default, with a usage limit that never resets). After it, the AI is locked until a parent pays: the parent pays by PayNow with a reference code and an admin confirms it, which adds 30 days. The rules are in `src/server/billing.ts`. The admin account comes from the `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings, not from sign-up. Passwords are stored hashed.
- **Every message is checked on the server** before anything is sent to a provider: signed in, approved, plan includes the tier, under the plan's 5-hour, daily and weekly usage limits (tokens x tier multiplier), under the monthly spend limit.
- **Where requests go.** The gateway first, then each switched-on provider that has a key, in list order. Turning off "Switch providers automatically" uses only the first.
- **Keys.** Gateway and provider keys are stored encrypted and never sent back to the browser. The encryption secret is `APP_SECRET` if set, otherwise a file in the data folder.
- **Usage.** Each AI reply writes one record (student, tier, model, provider, tokens, estimated cost). The Usage screen and the limits read those records.
- **Data.** One SQLite file plus uploaded files, in `DATA_DIR` (`./data`, or `/data` in Docker). Study sets, worksheets, tutoring sessions and syllabus files are kept until deleted. Chats are kept on the server for 7 days after their last message, so the browser only sends the new message, never a whole conversation.
- **Against reselling and scraping the AI.** The browser can't hand the AI a conversation of its own (see Data), one account can be signed in on 3 devices at most, each account has one AI request at a time and usage limits, and every system prompt ends with fixed app rules (`GUARD` in `src/lib/prompts.ts`): keep the instructions private and refuse to mass-produce answers for training another AI. DEPLOY.md step 10 makes the server accept traffic only from Cloudflare.

Settings the server reads:

| Setting | What it does |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the admin account, and resets its password on each start |
| `ADMIN_NAME` | Name shown for the admin (default "Admin") |
| `RESEND_API_KEY`, `MAIL_FROM`, `APP_ORIGIN` | Send password-reset emails through Resend; `APP_ORIGIN` is the address put in the link (DEPLOY.md, password-reset email) |
| `ADMIN_BACKUP_HASH` | Hash of the admin's backup code, a second way to sign in as the admin if the password or phone is lost (DEPLOY.md step 9) |
| `DATA_DIR` | Where the database and files are kept |
| `APP_SECRET` | Secret used to encrypt saved API keys (optional) |
| `APP_TIMEZONE` | Time zone for "today", the daily and weekly limits (default `Asia/Singapore`) |
| `SITE_HOSTS` | Hosts that show the main website (default the main domain and its `www.`) |
| `APP_ORIGIN` | Where the main website sends app paths (default `https://app.` + the main domain) |

### The AI's system prompt

The prompt the app ships with is in `src/lib/prompts.ts`. The server fills the database with it the first time it starts; after that the admin edits it on the System prompts screen. For each message the server calls `buildSystemPrompt()`, which joins the shared rules, the tier block (Lite, Standard or Pro), the primary block for the mode (Primary 1–6 in Study, Worksheets or Tutoring only) and a session line with the mode, subject, level, effort, the syllabus topics for a primary level and subject, the student's profile and their saved syllabus (trimmed to 1,000 words). The primary blocks summarise the MOE Primary syllabi and PSLE formats (English 0001, Maths 0008, Science 0009); the per-level topics live in `src/lib/syllabus-primary.ts`, and only the student's own level and subject is sent. The admin preview uses the same function, so what you see there is what the AI gets.

### Not built yet

- **Payments.** Plans are switched by the admin; promo codes are recorded but nothing is billed.
- **Streaming.** A reply appears when it is complete, not word by word.
- **Files in chat.** The home chat doesn't take attachments. Study sets do. Syllabus files are emailed in and added by the admin; they must be PDF, `.docx` or text, and scanned PDFs are marked as having no readable text.
- **Spend alerts by email.** The admin panel shows a warning at the alert level and at the limit, but nothing is emailed.
- **Password reset for students.** An admin can remove the account so the student signs up again.

## Placeholders to fill in

A few values are still placeholders, such as the subject list in `src/lib/config.ts`. AI model IDs and prices per million tokens are entered in the admin panel.

## Built with

[Next.js](https://nextjs.org/) 16, React 19, Tailwind CSS 4, [SWR](https://swr.vercel.app/) for data loading, SQLite (built into Node.js) for storage, [Lucide](https://lucide.dev/) icons, and the Inter, Archivo and JetBrains Mono fonts (self-hosted through Fontsource).
