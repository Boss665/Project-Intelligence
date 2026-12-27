# Nightfall Study

A student AI study app for Singapore, primary to JC: a chat home screen, Study, Worksheets, Tutoring, Syllabus and Plans for students; **Nightfall Chat**, an everyday-chat site on its own subdomain; **Nightfall Worldbuilder**, for building the settings of stories and games (in private testing); and one admin panel for both, covering access, providers and API keys, AI tiers, system prompts, plans and usage.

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

## Test launch

The app starts in a test launch (`testLaunch()` in `src/lib/config.ts`): only the Lite AI tier, with Standard and Pro marked "Coming soon" (the admin can still use them); payments marked unavailable; the sign-up pages replaced by "email contact@nightfall-lightspeedai.xyz to ask for access"; and Study open for Primary 1 to 6, with Secondary and JC marked "Coming soon". The server enforces all four, not just the screens. The admin makes accounts for people who email under Users & access → Add an account. Build with `NEXT_PUBLIC_TEST_LAUNCH=0` to end it ([DEPLOY.md](DEPLOY.md#ending-the-test-launch)).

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
| `/chat` | Moved: sends people to the Chat site |
| `/contact` | Support email and beta notes |
| `/plans` | Plans, the student's trial or paid status, their parent link code, and a promo code box |
| `/family` | Parents: add or link children, see their trial and usage, choose and pay for plans |
| `/admin/users` | Approve sign-ups from both sites; change plans; suspend or remove students and chat members |
| `/admin/providers` | Gateway address and key; providers, their order and API keys |
| `/admin/tiers` | Model, reply length, prices and plan access for each AI tier |
| `/admin/prompts` | Edit the shared rules, the Primary / Secondary / JC level rules, each tier's prompt and the Primary Study / Worksheets / Tutoring prompts, with version history |
| `/admin/plans` | Which products each plan covers (Study, Chat or both), prices, 5-hour/daily/weekly usage limits and included tiers; add or remove plans; promo codes; limit reset codes |
| `/admin/payments` | Confirm parents' PayNow payments; PayNow details and free-trial settings |
| `/admin/usage` | Usage and estimated cost by tier, provider, plan and student; spend limit |

## The Chat site

Nightfall Chat lives at `chat.nightfall-lightspeedai.xyz` and is served by this same app (locally: http://chat.localhost:3000). Its pages are in `src/app/chat-app`; `src/proxy.ts` shows them at the site's own paths (`/` is the chat, `/plans` its plans, `/login` its sign-in) and sends Study pages back to `app.`.

## The admin panel

One admin panel covers Study, the Chat site and Worldbuilder, at `home.nightfall-lightspeedai.xyz`. `src/proxy.ts` sends `/admin` (and the admin's `/login/recovery`) there from the other sites, and any other page on `home.` to Study. On your own computer the panel works at http://localhost:3000/admin as before (or http://home.localhost:3000). Set `ADMIN_HOSTS` empty to serve it on every host again.

| Address (on `chat.`) | Screen |
| --- | --- |
| `/login`, `/signup`, `/forgot`, `/reset`, `/pending` | Sign in, or ask for an account |
| `/` | Everyday chat, with a history of recent chats (kept 7 days; how many depends on the plan) |
| `/plans` | Chat members choose a plan and subscribe or pay; students see the plan a parent pays for |

- **Accounts.** One account works on both sites, with a separate sign-in on each. People who sign up on the Chat site are **chat members** (no school level; they pay for themselves). Students and parents still sign up on Study. Every sign-up waits for the admin under Users & access.
- **Plans.** Each plan covers Study, the Chat site or both (`products` on the plan; set on Plans & limits). The app ships with three plans: **Light** (S$6; Study only, the Lite tier, L1 test papers, no drills or Tutoring), **Standard** (S$11; Study and Chat, Lite and Standard tiers, everything in Practice) and **Plus** (S$22; every tier, no peak-hour rate), with one set of limits shared across the two sites. On Light and Standard, usage on weekdays from 5pm to 9pm (Singapore time) counts 1.5x. Parents see the plans that cover Study; chat members see the ones that cover Chat. The **Contributor** plan isn't sold: the admin is always on it, and the admin can give it to testers, who then keep access without paying. Chat members start on the **chat trial plan** (Payments screen); students on the student trial plan.
- **Prompts.** The Chat site starts with its own rules (`chat_shared`, "Chat site · Rules" on System prompts) instead of Study's shared rules, then the everyday-chat block.
- **Study's Chat page** (`/chat`) now redirects to the Chat site. Chats saved there show up in the Chat site's history. The study-help chat on Study's home screen stays.

## Worldbuilder

Nightfall Worldbuilder lives at `worldbuilder.nightfall-lightspeedai.xyz` and is served by this same app (locally: http://worldbuilder.localhost:3000). It works like the Chat site: pages in `src/app/world-app`, shown at the site's own paths by `src/proxy.ts`, with the same accounts, usage limits and admin panel.

It's in private testing. Only the admin and people on the **Contributor** plan get in (set the plan on Users & access); the server refuses everyone else, and the main website says "In testing". To open it to paid plans, change `planIncludes` in `src/lib/products.ts`.

| Address (on `worldbuilder.`) | Screen |
| --- | --- |
| `/login`, `/forgot`, `/reset`, `/pending` | Sign in. There is no sign-up here |
| `/` | Your worlds, those you've joined, and invitations |
| `/world?id=…` | **Wiki**: pages for places, peoples, characters, factions, events, items and rules, or categories of your own with an icon, linked with `[[Page name]]` |
| `/world?id=…&tab=map` | **Map**: land, regions, routes and landmarks, each of which can be a page's place on the map |
| `/world?id=…&tab=timeline` | **Timeline**: eras, and events by year |
| `/world?id=…&tab=storyboard` | **Storyboard**: a story's chapters and scenes, each with a sketch, a note and the wiki pages in it. Drag scenes into order |
| `/world?id=…&tab=write` | **Write**: the story chapter by chapter, with a spell checker, a personal dictionary and Lightspeed beside it |
| `/world?id=…&tab=lightspeed` | **Lightspeed**: chat with the AI that reads the world, and check it for contradictions |

- **Private.** Only the person who made a world, and the people they invite, can open it. Not even the admin panel shows it.
- **Sharing.** The owner invites people by email address with the Share button at the top of a world (`src/server/people.ts`). The invitation waits at the top of that person's list of worlds until they join or decline; an email tells them, if email is set up. They need to be let in to Worldbuilder like anyone else. People who've joined can add, change and delete pages, the map, the timeline and what's in a story. Only the owner can rename or delete the world, delete a story, and invite or remove people. Everyone has their own conversation with Lightspeed, on their own plan's usage, and their own dictionary. What someone wrote stays when they leave or delete their account.
- **Two people at once.** A shared world is fetched again every 30 seconds. A save never passes over someone else's: a page or the eras changed meanwhile are refused, and for the map, a storyboard or a chapter the person picks which version to keep. There's no live typing together.
- **Lightspeed is the AI's name here.** It always runs on the Standard tier, whatever the plan's own tiers are, and counts towards the plan's usage at Standard's rate. If the admin switches Standard off, it uses the plan's default tier, at that tier's rate. There is no model to pick.
- **Lightspeed proposes, the person decides.** Pages it suggests arrive as cards, and what it writes for a chapter shows beside it. Nothing is added or changed until the person presses the button.
- **What Lightspeed reads.** About 24,000 characters per question (`canonFor` in `src/server/worlds.ts`): every page's name and one-line summary, the eras, rules, dated events and what the map shows, then full pages, starting with the ones the question names. A contradiction check says how many pages it read in full. For a chapter it also gets the scenes planned for it, the text around where the story is, and the meanings in the person's dictionary (`src/server/stories.ts`).
- **Prompt.** One block, "Worldbuilder" on System prompts, replaces all of Study's.
- **Spelling** is checked in the browser, in British English, by `nspell` in a web worker. The word list is SCOWL's en_GB-ise (`src/components/world/spelling/`, with its licence). It accepts -ise and -ize, every name in the world, and the person's dictionary, which all their worlds share.
- **Saving.** The map, storyboard and chapters save by themselves a few seconds after a change (`autosave.ts`). If the same thing was changed in another tab or by someone else, the person picks which to keep.
- **Limits.** 20 worlds each, 10 invited people per world, 400 pages and 400 map shapes per world, 6,000 characters per article (`WORLD_LIMITS` in `src/lib/worlds.ts`); 20 stories per world, 100 chapters each, 100,000 characters per chapter (`STORY_LIMITS` in `src/lib/stories.ts`).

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
  app/chat-app/         The Chat site (chat. subdomain), shown at its own paths by proxy.ts
  components/chat-site/ The Chat site's Plans page
  app/world-app/        Worldbuilder (worldbuilder. subdomain), shown at its own paths by proxy.ts
  components/world/     Worldbuilder's screens: wiki, map, timeline, storyboard, Write, Lightspeed, its icons and the chart backdrop
  lib/worlds.ts         Worldbuilder's shapes and limits; wiki.ts has its [[links]], world-map.ts its geometry, stories.ts its stories
  server/worlds.ts      Worldbuilder on the server: saving, and what Lightspeed is told; stories.ts has stories and the dictionary, people.ts invitations
  lib/products.ts       Which product (Study, Chat or Worldbuilder) a request is for, and whether a plan covers it
  app/site/             The main website (products page)
  components/site/      The website's starfield, product art, chat preview and motion
  lib/motion.ts         GSAP, registered once (use it inside useGSAP only)
  proxy.ts              Shows the website on the main domain, the Chat site on chat. and Worldbuilder on worldbuilder.; sends signed-out visitors to /login
```

To rename the app, change `APP_NAME` in `src/lib/config.ts`. To change colours, edit the tokens at the top of `src/app/globals.css`. [DESIGN.md](DESIGN.md) explains the look (a night sky, moonlight silver and one lamplight-gold signal) and when to use each colour.

## Main website

The same app also serves the main website for `nightfall-lightspeedai.xyz`. It shows every Nightfall product: Study (waitlist, at `app.`), Chat (open, at `chat.`), Worldbuilder (in testing) and Tactical Simulator (coming soon, planned at `tactical.`).

- `src/proxy.ts` checks the address each visitor asked for. On the main domain (and `www.`), `/` shows the website from `src/app/site`; any other path is sent to the same path on `app.`, so an old link such as `/login` still works.
- On the admin panel's **Website** page you can show a maintenance or launch announcement at the top of the website, and see who joined the Study waitlist. The product statuses themselves are written in `src/app/site/page.tsx`.
- On any other address, the website is at `/site`. Locally, open http://localhost:3000/site.
- The domain, company name and Study address are in `src/lib/config.ts` (`MAIN_DOMAIN`, `COMPANY_NAME`, `STUDY_URL`).
- To serve the website on other hosts (a staging domain, say), set `SITE_HOSTS` to a comma-separated list, and `APP_ORIGIN` to where app paths should go.

DEPLOY.md has the Caddy and DNS steps.

## How the server works

- **Accounts.** Students and parents sign up and wait; an admin approves them under Users & access. Parents can also make logins for their children, which are ready at once. Students and parents can delete their own account (Settings, or the Family page) after typing their password; the admin account can only be changed on the server. Anyone can turn on two-step sign-in with an authenticator app (`src/server/totp.ts`); the admin can turn it off for someone who lost their phone.
- **Question bank.** The admin uploads questions (CSV, JSON, papers or photos), reviews them, and can generate more modelled on the bank with a **private question writer**: an OpenAI-compatible model the admin runs on their own machine or a rented GPU (`privateWriter()` in `src/server/ai.ts`). Once it is set up, every question the app writes comes from it, and bank questions are only ever sent to it. **Question templates** (`src/server/templates.ts`) are question patterns whose answers the app works out in code (`src/lib/template-math.ts`, arithmetic only): the Pro tier writes them, the admin approves them, and drills make fresh questions from them before asking any AI. Students report unclear or wrong questions from Practice; three reports take a question out of drills until the admin looks (`src/server/question-reports.ts`). An admin can send an AI-written question back to the AI with a note on what's wrong (`reviseWithAI()` in `src/server/question-bank.ts`) and save the fix after comparing it with the original.
- **Trials and payments.** Each student gets one free trial (3 days on the Free trial plan by default, with a usage limit that never resets). After it, the AI is locked until a parent pays: by a card subscription through Stripe that renews every 30 days until turned off, by a one-off Stripe Checkout payment (PayNow or card), or by a PayNow transfer with a reference code that an admin confirms. Each payment adds 30 days; on a change of plan, paid time still left is converted by price. A plan the admin sets on Students leaves the paid time as it is. Deleting an account ends its subscriptions first. Refunds follow the policy at `/refunds` (48 hours, under 10% of usage, S$2 fee); the admin approves them on Payments, and a refund takes the time back and ends any subscription. Stripe is in `src/server/stripe.ts`. Starting a payment is in `src/server/payments.ts`. The rules are in `src/server/billing.ts`. The admin account comes from the `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings, not from sign-up. Passwords are stored hashed.
- **Every message is checked on the server** before anything is sent to a provider: signed in, approved, plan includes the tier, under the plan's 5-hour, daily and weekly usage limits (tokens x tier multiplier, counted from the last limit reset the student used; see `src/server/resets.ts`), under the monthly spend limit. Marking practice answers runs on the Standard tier and counts on the weekly limit only.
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
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Online payments through Stripe Checkout (DEPLOY.md, online payments) |
| `RESEND_API_KEY`, `MAIL_FROM`, `APP_ORIGIN` | Send password-reset emails and Worldbuilder invitations through Resend; `APP_ORIGIN` is the address put in the link (DEPLOY.md, password-reset email) |
| `ADMIN_BACKUP_HASH` | Hash of the admin's backup code, a second way to sign in as the admin if the password or phone is lost (DEPLOY.md step 9) |
| `DATA_DIR` | Where the database and files are kept |
| `APP_SECRET` | Secret used to encrypt saved API keys (optional) |
| `APP_TIMEZONE` | Time zone for "today", the daily and weekly limits (default `Asia/Singapore`) |
| `SITE_HOSTS` | Hosts that show the main website (default the main domain and its `www.`) |
| `APP_ORIGIN` | Where the main website sends app paths (default `https://app.` + the main domain) |
| `CHAT_HOSTS` | Hosts that show the Chat site (default `chat.` + the main domain, and `chat.localhost`) |
| `ADMIN_HOSTS` | Hosts that show the admin panel (default `home.` + the main domain, and `home.localhost`); empty serves it everywhere |
| `ADMIN_ORIGIN` | Where `/admin` on the other sites is sent (default `https://home.` + the main domain) |
| `CHAT_ORIGIN` | The Chat site's address, for Study's old `/chat` link and reset emails asked for there (default `https://chat.` + the main domain) |
| `WORLD_HOSTS` | Hosts that show Worldbuilder (default `worldbuilder.` + the main domain, and `worldbuilder.localhost`) |
| `WORLD_ORIGIN` | Worldbuilder's address, for invitations and reset emails asked for there (default `https://worldbuilder.` + the main domain) |

### The AI's system prompt

The prompt the app ships with is in `src/lib/prompts.ts`. The server fills the database with it the first time it starts; after that the admin edits it on the System prompts screen. For each message the server calls `buildSystemPrompt()`, which joins the shared rules, the study help block, the level block for the student's stage (Primary, Secondary or JC; only their own is sent), the tier block (Lite, Standard or Pro), the primary block for the mode (Primary 1–6 in Study, Worksheets or Tutoring only) and a session line with the mode, subject, level, effort, the syllabus topics for a primary level and subject, the student's profile and their saved syllabus (trimmed to 600 words). The primary blocks summarise the MOE Primary syllabi and PSLE formats (English 0001, Maths 0008, Science 0009); the per-level topics live in `src/lib/syllabus-primary.ts`, and only the student's own level and subject is sent. The admin preview uses the same function, so what you see there is what the AI gets.

### Not built yet

- **PayNow subscriptions.** Subscriptions are card only; PayNow payments are one-off.
- **Streaming.** A reply appears when it is complete, not word by word.
- **Files in chat.** The home chat doesn't take attachments. Study sets do. Syllabus files are emailed in and added by the admin; they must be PDF, `.docx` or text, and scanned PDFs are marked as having no readable text.
- **Spend alerts by email.** The admin panel shows a warning at the alert level and at the limit, but nothing is emailed.

## Placeholders to fill in

A few values are still placeholders, such as the subject list in `src/lib/config.ts`. AI model IDs and prices per million tokens are entered in the admin panel.

## Built with

[Next.js](https://nextjs.org/) 16, React 19, Tailwind CSS 4, [SWR](https://swr.vercel.app/) for data loading, SQLite (built into Node.js) for storage, [Lucide](https://lucide.dev/) icons, and the Inter, Archivo and JetBrains Mono fonts (self-hosted through Fontsource).
