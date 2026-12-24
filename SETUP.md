# Setting up Nightfall Study

This guide takes you from a freshly installed app to students using it: signing in as admin, connecting the AI, setting up tiers, prompts and plans, and approving students. To install or upgrade the app on the server first, see [DEPLOY.md](DEPLOY.md).

Work through it in order the first time. Each part says which admin screen it's on. All admin screens are in the sidebar after you sign in.

**Contents**

1. [Sign in as admin](#1-sign-in-as-admin)
2. [Connect the AI](#2-connect-the-ai)
3. [Choose a model for each AI tier](#3-choose-a-model-for-each-ai-tier)
4. [Check the system prompts](#4-check-the-system-prompts)
5. [Set up plans, limits and promo codes](#5-set-up-plans-limits-and-promo-codes)
6. [Set a monthly spend limit](#6-set-a-monthly-spend-limit)
7. [Send a test message](#7-send-a-test-message)
8. [Let students in](#8-let-students-in)
9. [Look after students](#9-look-after-students)
10. [Before you invite the pilot](#10-before-you-invite-the-pilot)

---

## How signing in works

There are two kinds of account:

| | Admin (you) | Students |
| --- | --- | --- |
| **How the account is made** | From `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the server's `web.env` file ([DEPLOY.md](DEPLOY.md#2-choose-the-admin-sign-in)) | They fill in **Ask for an account** at `/signup` |
| **Before they can use the app** | Ready straight away | Wait until you approve them |
| **What they see** | The admin panel, plus the student app (with every AI tier, for testing) | The student app only |

Signing in lasts 30 days on each device, or until the person presses **Sign out** (the arrow next to their name at the bottom of the sidebar). Passwords are stored hashed: nobody, including you, can read them back.

The admin panel is at https://home.nightfall-lightspeedai.xyz (`/admin` on Study or the Chat site sends you there). It has two locks. Opening any `/admin` page first asks for the Caddy gate password (user `admin`, set in [DEPLOY.md](DEPLOY.md#5-point-caddy-at-the-app)). Then the app checks you're signed in as the admin. Even if a student learns the gate password, the app still refuses them.

## 1. Sign in as admin

1. Open **https://app.nightfall-lightspeedai.xyz**. Anyone who isn't signed in is sent to the **Sign in** page.
2. Enter the admin email and password from `web.env`, then press **Sign in**.
3. You land on the admin panel, at **Users & access**. When your browser asks for the `/admin` gate, use `admin` and the gate password.

To get from the admin panel to the student app, use **Back to the app** at the bottom of the admin sidebar. To get back, use **Admin panel** in the student sidebar.

## 2. Connect the AI

The app sends every AI request to your NewAPI gateway, using one gateway key. NewAPI holds the providers' own keys and passes each request on.

```
Student → Nightfall Study → NewAPI gateway → your providers
                         ↘ (backup) providers listed in the app
```

### 2a. In NewAPI's console

**Open the console.** NewAPI's dashboard isn't on the internet: it only listens on the server itself, so nobody else can reach it. You open it through an SSH tunnel, which passes it privately to your own computer.

1. On **your computer** (Git Bash on Windows), run this and leave the window open:

   ```bash
   ssh -i "$HOME/.ssh/oracle_vps.key" -L 3000:127.0.0.1:3000 opc@213.35.114.162
   ```

   It signs you in to the server as usual. While that window stays open, the tunnel stays open.
2. In your browser, go to **http://localhost:3000**. That's NewAPI's dashboard, coming through the tunnel.
3. Sign in with the NewAPI admin account you made in its setup wizard. (This is NewAPI's own account, separate from the Nightfall Study admin.)
4. When you're done, close the dashboard tab and type `exit` in the SSH window. The tunnel closes with it.

If the browser says the address is already in use or shows something else, another program on your computer is using port 3000. Use a different local port: change `-L 3000:` to `-L 3300:` in the command, then go to http://localhost:3300 instead.

**Then, in the dashboard:**

1. **Add each provider as a channel** (on NewAPI's **Channels** page): its API key, and the model names it serves. Give your bulk-token providers a higher priority than OpenRouter so they're tried first.
2. **Create a key for the app** (NewAPI calls these tokens). Give it a **quota**, so a mistake can't run up an unlimited bill, and name it something like `nightfall-study`.
3. **Write down the model names** exactly as NewAPI lists them (for example the name of your Sonnet-class and Opus-class models). You'll need them in [part 3](#3-choose-a-model-for-each-ai-tier).

### 2b. Check the app can reach the gateway

The app talks to NewAPI inside Docker, not over the internet, at the address **`http://new-api:3000`** (`new-api` is NewAPI's name in your routing stack). For that to work, the app has to share a Docker network with NewAPI. Check from the server:

```bash
cd /opt/routing-stack
docker compose exec web wget -qO- http://new-api:3000/api/status | head -c 60; echo
```

- **If it prints something starting with `{"data":`** (or includes `"success":true`), the app can reach NewAPI. Use `http://new-api:3000` in 2c.
- **If it says `bad address 'new-api'`**, they don't share a network yet. Redo [step 3 of the upgrade](DEPLOY.md#step-3-give-the-app-its-settings-and-a-data-volume) in DEPLOY.md (it now joins NewAPI's network too), run `docker compose up -d web`, then run the check again.

### 2c. In the app: **Providers & API keys**

1. **Gateway address:** `http://new-api:3000` (from 2b).
2. **Gateway key:** paste the key from 2a.
3. Press **Test connection**. It should say **Connected at** and the time. If it says the key was refused, the key is wrong or switched off in NewAPI.
4. Press **Save gateway**. The key is stored encrypted and never shown again. The screen only shows its last four characters, as `••••abcd`. To change it, paste a new one and save; leave the field empty to keep the saved one.
5. **Switch providers automatically when one fails:** leave this on. If the gateway fails, the app tries the providers listed underneath, in order.

**The Providers list is optional.** It's a backup for when the gateway itself is down. OpenRouter is listed already, without a key. To use it as a backup:

- **Base URL:** already filled in for OpenRouter.
- **API key:** an OpenRouter key.
- **Models it serves:** the model names from part 3, as OpenRouter names them, separated by commas.
- Press **Test** on its row, then **Save providers**.

Use the arrows to change the order, and the switch to turn a provider off without deleting it.

## 3. Choose a model for each AI tier

**Screen: AI tiers.** Students pick a tier in the **Model** menu above the chat box. Each tier needs a model before anyone can use it.

For each of **Lite**, **Standard** and **Pro**:

| Field | What to put |
| --- | --- |
| **Offer the … tier** (switch) | On to offer it. Off hides it from every student. |
| **Model ID** | The model name exactly as NewAPI lists it. A typo here makes every message in that tier fail. |
| **Longest reply** | Optional cap on reply length, in tokens (about ¾ of a word each). Leave empty for the model's own limit. |
| **Input / Output price per 1M tokens** | From your provider's price list, in US$. Only used to estimate cost on the **Usage** screen and for the spend limit. |
| **Provider pricing** (top of the screen) | **Input and output prices** uses the two prices above. **Credits x model multiplier** is for a reseller that sells credits at one price per 1M tokens and charges each model a multiplier of it, the same for input, cached input and output: enter the credit price (US$5 for 50M tokens is 0.10) and each tier's **Model multiplier** from its price list. Either way, only used to estimate cost and for the spend limit. |
| **Usage multiplier** | How many times each token on this tier counts against a plan's usage limits. Starts at 1 for Lite, 3 for Standard and 6 for Pro. |

**Tier for new chats** is the tier a chat starts on. Press **Save changes** when done.

A simple starting point that fits your plan: a fast, cheap model for Lite, a Sonnet-class model for Standard, and an Opus-class model for Pro.

## 4. Check the system prompts

**Screen: System prompts.** The system prompt is the AI's standing instructions. It's already written for Nightfall Study: Singapore, primary to JC, plain-text maths, the right helplines, and a block for each tier. You don't have to change anything, but read it once.

- **Shared rules** go first in every message, then **Study help**. **Level · Primary**, **Level · Secondary** and **Level · JC** pitch answers to the student's stage; only their own level's block is sent. **Lite**, **Standard** and **Pro** each add their own block.
- **Primary · Study, Primary · Worksheets and Primary · Tutoring** are extra blocks for Primary 1–6 students, one per mode, built from the MOE primary syllabi and PSLE formats. They're only sent in that mode, after the tier block.
- **What the AI receives** at the bottom shows the full prompt for any tier, mode, subject and level, including edits you haven't saved. Use it to check a change before saving.
- Words in double braces, such as `{{level}}`, are filled in by the app. Keep them exactly as written.
- **Save** creates a new version. Students get it from their next message. Every saved version is listed under **Version history**; **Restore** brings an old one back as a new version.
- **Reset to default** loads the original text into the editor (it isn't saved until you press **Save**).

**Check the homework rule.** The shared rules tell the AI to teach the method on graded homework and tests, and let the student finish their own answer. Change that line if your policy is different.

## 5. Set up plans, limits and promo codes

**Screen: Plans & limits.**

### Plans

The app ships with three plans for sale. Each price is rounded up to cover card, PayNow and subscription fees:

- **Light** (S$6): Study only, the Lite AI tier, the L1 (easiest) test papers, no Tutoring and no question bank drills.
- **Standard** (S$11): Study and the Chat site, the Lite and Standard tiers, Tutoring, question bank drills and every test paper. 3x the usage of Light.
- **Plus** (S$22): everything in Standard, every AI tier and no peak-hour rate. 8x the usage of Light.

Parents see the plans that cover Study; chat members see the plans that cover the Chat site (Standard and Plus).

There are also two plans nobody buys. **Free trial** is what new students and chat members start on (it covers both sites, without Tutoring). **Contributor** is for the admin, who is always on it, and for testers: give someone Contributor in the **Plan** column on **Users & access** and they keep access without paying, even after their trial ends. For each plan:

| Field | What it does |
| --- | --- |
| **Plan name** | Shown to students. |
| **Price per month** | Shown on the **Plans** pages and charged at checkout. Leave it empty on Free trial and Contributor. This is the full amount parents pay; no GST is added. |
| **Usage limits, in tokens** | Four limits: **Every 5 hours** (a rolling window over the last 5 hours), **Per day** (resets at midnight), **Per week** (resets Monday at midnight), Singapore time, and **In total** (never resets; used by the Free trial). Every token a message uses (input, cached input and output) counts once on Lite, 3 times on Standard and 6 times on Pro (the multipliers in **AI tiers**). Leave a limit empty for no limit. |
| **AI tiers included** | Which tiers the plan can use. A student can see other tiers in the menu, marked with the plan that unlocks them, but can't use them. |
| **Tools: Tutoring** | Whether the plan includes Tutoring. Off on the Free trial and Light. |
| **Question bank practice** | Whether the plan includes topic drills from the question bank. Off on Light. |
| **Peak-hour multiplier** | On weekdays from 5pm to 9pm, Singapore time, usage counts this many times over, on top of the tier multiplier. 1.5 on the Free trial, Light and Standard; 1 (none) on Plus and Contributor. |
| **All test papers** | Off means the plan only sees L1 papers. You set a paper's level (L1, L2 or L3) on **Test papers**; papers made before levels existed are L2. Off on Light. |

Press **Save plans**.

The starting limits are:

| Plan | Every 5 hours | Per day | Per week | In total |
| --- | --- | --- | --- | --- |
| Free trial | – | – | – | 150,000 |
| Light | 125,000 | 200,000 | 500,000 | – |
| Standard | 375,000 | 600,000 | 1,500,000 | – |
| Plus | – | 1,600,000 | 4,000,000 | – |
| Contributor | – | 1,600,000 | 4,000,000 | – |

The daily limit is 40% of the week and the 5-hour limit 25%, so a long homework sitting isn't cut short. Plus (and Contributor) have no 5-hour limit. On Light and Standard, usage on weekdays from 5pm to 9pm counts 1.5x; Plus has no peak rate.

**Marking practice answers** always runs on the Standard tier, whatever the student's plan includes (or their own tier if Standard is switched off or has no model). It counts on the weekly limit (and the free trial's total) only, never the 5-hour or daily ones, so a student who hits those can still hand in a paper. Answers the app can mark itself, such as MCQ letters and short answers that match the key, don't use the AI at all.

A typical message uses roughly 1,500 to 3,000 tokens, including the system prompt and the chat so far. Check the limits against your provider's prices before launch: a student who uses a full weekly limit on Pro every week can cost more than their plan brings in.

**Parents subscribe by card or pay online by PayNow or card through Stripe, or by PayNow transfer that you confirm.** See [Free trials and parent payments](#free-trials-and-parent-payments) below. You can still change a student's plan by hand in the **Plan** column on **Users & access**.

When this version first starts, anyone on an earlier plan moves to the closest new one: Study Basic to Light; Study Pro and Chat to Standard; Study Max, Chat Pro and Unified to Plus. Plans you added yourself stay as they are.

### Promo codes

Fill in **Code** (such as `WELCOME10`), **Discount (%)**, **Uses allowed** and **Expires**, then press **Add code**. In the list you can turn a code off and on, or delete it. Each student can use a code once, and the code stops working once its uses run out or it expires.

Students see "Code applied: 10% off your next bill". The next time their parent chooses a plan, the amount comes out lower (for example "S$4.50 (10% off with WELCOME10)"). The code is used up once you confirm that payment; if the payment is cancelled or rejected, the discount stays for next time.

### Limit resets

A reset clears a student's limits when they hit one. There are two kinds:

- **5-hour reset:** clears the 5-hour limit. Students buy it in the points shop (**Boosts**, 300 points). Plans with no 5-hour limit, like Plus, can't buy it.
- **Full reset:** clears the 5-hour, daily and weekly limits. Parents buy it online on their **Family** page (a **Buy a full reset** button on each child's card, at the price under **Payments → Price of a full limit reset**, S$4 by default; blank stops sales; Stripe must be set up).

A free trial's total is never reset. Every reset lasts **7 days** from when the student gets it; after that an unused one is gone. Students see and use theirs under **Limit resets** on their **Plans** page (the sidebar meter links there when a limit is full). The app won't let them waste one: it refuses if nothing it clears has been used, or if a 5-hour reset couldn't help because the day or week is used up too.

**Giving resets:** on **Users & access**, press **Give resets** under a student's **Access**, pick 5-hour or full and how many (up to 10). The **Access** column shows how many unused resets each person has.

**Reset codes** (on **Plans**, under the promo codes): a shared code with a kind and a number of uses, such as `EXAMWEEK`, full, 50 uses. Each student can enter a code once, under **Limit resets** on their Plans page, until its uses run out. Turn a code off or delete it in the list; resets already given from it stay.

A full reset a parent bought can be refunded under the usual policy while it's unused; the refund takes the reset back. Once used, it can't be refunded.

**Playtesting as the admin.** Admin accounts have unlimited points (the balance shows "Unlimited"; anything in the shop or a locked paper costs nothing), every revision round in Games is free, and the relax games have no daily time limit. Students keep their normal points, costs and time limit.

### Free trials and parent payments

**Screen: Payments.**

1. **Turn on online payments:** add your Stripe keys on the server ([DEPLOY.md, online payments](DEPLOY.md#online-payments-stripe)). Parents and chat members can then subscribe by card (renews every 30 days) or pay once by PayNow or card, and the time is added automatically.
2. **Fill in PayNow transfer and free trial:** the trial length (3 days by default, 0 turns it off), the plan used during the trial (Free trial), how many days each payment adds (30) and, if you keep **Offer the PayNow transfer** on, your PayNow UEN or mobile number, the name people see in their bank app and a short note. Press **Save**.
3. **How a trial starts:** when you approve a student, or straight away when a parent makes a login for their child. Each student gets one trial. When it ends, the study tools are locked and the student is told to ask a parent.
4. **How a parent pays:** on their **Family** page they press **Choose a plan** and pick one, then:
   - **Subscribe (card):** Stripe takes a card and charges it again every 30 days until they turn renewal off (**Turn off renewal** under **Subscriptions**; the paid time already bought stays). **Change card** opens Stripe's page for updating it. Each renewal adds 30 days and shows under **Last 90 days** as *Stripe · Subscription*. A subscription keeps the price it started at; a promo code only comes off the first payment.
   - **Pay for 30 days:** a one-off payment by PayNow QR code or card that never renews.
   Either way, when it goes through the child moves to that plan with 30 more days, counted from when their trial or current paid time ends.
   - **PayNow transfer (if on):** they press **PayNow transfer instead** and get your PayNow details, the amount and a reference such as `NS-7KQ2MX`. Check it arrived in your bank app, then press **Confirm** under **Waiting to confirm**. **Reject** if no money came in.
5. **Extra time by hand:** on **Users & access**, **Add 30 days** under a student's **Access** gives them 30 paid days without a payment (for pilot students or to fix a mistake).

Students who were already approved before this update got a 7-day trial from the moment you upgraded, so nobody was locked out.

### Refunds, Terms and Conditions

The **Terms and Conditions** (`/terms`) and **Refund policy** (`/refunds`) are open on every site without signing in, and are linked from the sign-up form, the Plans and Family pages and the website footer. Read both before launch and change anything that doesn't fit how you run things; they are in `src/app/(legal)`. The refund rules themselves are in `src/lib/refunds.ts`.

The refund policy: a payer can ask within **48 hours** of a payment going through, if no more than **10%** of the usage it paid for has been used (the plan's weekly limit over the days it added), and gets the amount back less a **S$2 administrative fee**. Only the latest payment for an account can be refunded, once.

- Parents ask on the **Family** page and chat members on the **Plans** page, under **Recent payments**. The page checks the rules and refuses straight away if they don't apply.
- Requests show under **Refund requests** on **Payments**. For a Stripe payment, press **Refund via Stripe**: it goes back to the card or PayNow account it came from. If Stripe can't refund it, pay it back yourself and press **I paid it back myself**. For a PayNow transfer, pay it back by PayNow, then press **Paid back by PayNow**. Or **Decline**. Refunding a subscription payment also ends the subscription.
- Once refunded, the days that payment added are taken off the account, and it goes back to the plan it was on before.

## 6. Set a monthly spend limit

**Screen: Usage**, under **Monthly spend limit**.

1. **Monthly spend limit (US$):** the most you want the AI to cost in a month, by the app's estimate.
2. **Alert me at this share of the limit (%):** once this month's estimated cost passes this share (80% is a good start), a yellow warning appears at the top of every admin screen. It turns red at the limit.
3. **Block new messages when the limit is reached:** on means students see "try again later" once the limit is reached, until next month or until you raise it. Off means only the warning shows.
4. Press **Save limit**.

The estimate comes from the token counts each provider reports and the prices you entered in [part 3](#3-choose-a-model-for-each-ai-tier). Check it against NewAPI's own usage logs and your providers' bills now and then. NewAPI's quota on the app's key (part 2a) is a second safety net that doesn't depend on the estimate.

The rest of the **Usage** screen shows messages, active students, estimated cost and who is at a usage limit right now, for **Today**, **This week** or **This month**, broken down by tier, provider, plan and student.

## 7. Send a test message

1. Press **Back to the app** at the bottom of the admin sidebar.
2. Type a question in the chat box and press Enter. Try each tier from the **Model** menu (as admin you can use all three).
3. Back in the admin panel, **Usage** should show your messages.

### If the AI doesn't answer

The student sees a short message. The exact cause is in the server log:

```bash
cd /opt/routing-stack && docker compose logs --tail=50 web | grep "\[ai\]"
```

| The student sees | Usually means |
| --- | --- |
| "The AI isn't connected yet" | No gateway saved, and no provider with a key. Do [part 2c](#2c-in-the-app-providers--api-keys). |
| "… isn't set up yet. Ask your admin to choose its model" | That tier has no **Model ID**. Do [part 3](#3-choose-a-model-for-each-ai-tier). |
| "The AI couldn't answer just now" | The gateway and every provider failed. The log line shows why: `HTTP 401` is a wrong key, `HTTP 404` or "model not found" is a wrong **Model ID**, and a quota error means the app's NewAPI key has run out. |
| "The app has reached its limit for this month" | The spend limit in [part 6](#6-set-a-monthly-spend-limit). |
| "You've used your 5-hour / daily / weekly limit" | That plan's usage limits in [part 5](#plans). The message says when the student can send more, or they can use a [limit reset](#limit-resets). |

## 8. Let students and parents in

1. **Share the link:** https://app.nightfall-lightspeedai.xyz/signup. On the sign-up page people choose **Student** or **Parent**.
2. **Students fill in Ask for an account:** their name, email, school level and a password of at least 8 characters. For the level, they tap **Primary**, **Secondary** or **JC**, then their year: P1–P6, Sec 1–5 or JC 1–2. They then see **Waiting for approval**.
3. **You approve them:** on **Users & access**, everyone waiting is listed under **Waiting for approval** with their email and level. Press **Approve** to let them in, or **Decline** to delete the request.
4. **They're in:** the next time they open the app, or press **Check again** on the waiting page, it lets them in. You'll need to tell them you've approved them, since the app doesn't send emails yet. From then on they sign in at the normal address.

**Parents** don't pick a level. Once you approve them they sign in to a **Family** page instead of the study app. There they can **Add a child**: either make a new login for them (ready at once, trial starts straight away, no approval needed) or link an account the child already has, using the 6-letter code on the child's **Plans** page. Each parent account can have up to 6 children. On the Family page they see each child's trial or paid status and usage, and choose plans. Parents can't use the study tools themselves.

New students start on the **Free trial** plan: 3 days, with one usage limit that never resets. Their level is sent to the AI with every message, so answers match what they're taught. They can change it any time under **Settings → Region & level**, and pick a different level for a single worksheet or syllabus document. Under **Settings → Profile** they can change their name and, optionally, tell the AI what to call them, their course (Standard or Foundation in Primary; G1–G3 in Secondary), how detailed explanations should be, their interests and their goals. This is added to the AI's prompt as preferences, never as instructions.

## 9. Look after students

**Screen: Users & access**, under **Students**. Search by name or email.

| To… | Do this |
| --- | --- |
| Change a student's plan | Pick it in the **Plan** column. It applies straight away. |
| Pause a student | **Suspend**. They're signed out on every device at once, and if they sign in again they see "Your account is paused". **Restore** lets them back in. |
| Give a student more time | **Add 30 days** under **Access**. |
| Pause or remove a parent | Use **Suspend** or **Remove** under **Parents**. Removing a parent keeps their children's accounts but unlinks them. |
| Delete a student | **Remove**, then **Confirm remove**. This deletes their account and everything they saved: study sets, worksheets, tutoring sessions and syllabus files. Any subscription is ended in Stripe first; if Stripe can't be reached, nothing is deleted and you can try again. It can't be undone. |

**A student forgot their password.** There's no password reset yet. For now, remove their account and ask them to sign up again with the same email, which also deletes their saved work. A proper reset is a good next thing to add before the pilot grows.

**Built-in protection:**

- Eight wrong passwords for one email within 15 minutes pauses sign-in for that email for 15 minutes.
- Five sign-ups an hour from one internet address; no more than 500 people waiting at once.
- Each student can keep up to 10 syllabus documents of up to 20 MB each: PDF, Word (.docx) or text. Scanned PDFs (photos of pages) have no text the AI can read, so the app marks them **No readable text**.

## 9a. Fill the question bank

**Screen: Question bank.** Pick the subject and level at the top first: everything you upload or generate goes under them. Students only ever get approved questions.

**Uploading in bulk.** Press **download the CSV template**, fill one row per question and upload it (up to 500 questions a file; Excel and Google Sheets can both save as CSV). The columns are `topic`, `difficulty` (easy, medium or hard), `type` (`mcq` or `structured`), `text`, `options` (MCQ choices separated by ` | `), `parts` (sub-questions, also separated by ` | `), `marks`, `answer` and `explanation`. Only `text` is required. A JSON list with the same fields works too. You can also upload a past paper as a PDF or Word file, or up to 20 photos of one paper's pages, and the AI reads the questions out of it. Everything waits under **Waiting for review** until you approve it; **Undo** on an upload removes its questions you haven't approved yet.

**Question templates (best for maths).** A template is a question pattern whose numbers change every time, such as "{name} had ${a} and spent {b}% of it…". The app works out each answer from the template's formula, so answers are always right and questions cost nothing to make. Under **Question templates**:

1. **Write templates:** pick a topic and press **Write templates**. The model set for the **Pro** tier on **AI tiers** writes them, so set Pro to your strongest (frontier) model. It's only told the subject, level and topic, unless you tick the box to show it up to 4 of your bank questions on that topic.
2. **Check and approve:** each template shows 3 sample questions with their answers. **Approve** the good ones, **Reject** the rest, or **Edit** one (its JSON: blanks are `pick` from a list, `min`/`max`/`step` ranges or `calc` formulas; `rules` keep numbers sensible). A template that can't make questions can't be approved.
3. **Use them:** drills that run short of bank questions now make new ones from approved templates before any AI is asked. **Make questions from templates** adds a batch straight to the bank; tick **Reword** to have your private question writer vary the wording. A rewording that changes any number is thrown away, so the worked-out answer always fits. **Retire** stops a template; the questions it made stay.

Formulas can only do arithmetic (with functions like `round`, `frac`, `money` and `isWhole`); a template can't run code.

**Your private question writer.** New questions can be written by a model you run yourself, on your own computer or a rented GPU, so your bank never goes to a shared AI service. Any server with an OpenAI-compatible API works: Ollama, vLLM, llama.cpp's server or LM Studio. Under **Private question writer** at the bottom of the screen:

1. **Address:** where the app's server can reach it, for example `http://10.0.0.5:11434/v1` for Ollama. Don't open the GPU's port to the whole internet: connect the app's server and the GPU over a private network (such as Tailscale or WireGuard) or an SSH tunnel, and use that address.
2. **Model:** the model's name on that server, for example `qwen2.5:32b-instruct`. A model of about 30B or larger, made to follow instructions, writes the most reliable answers.
3. **Key:** only if your server asks for one (vLLM's `--api-key`; always set one if the address is reachable from the internet).
4. **Longest reply, in tokens:** 16,000 by default, which leaves room for a thinking model's working. Keep it below the context length the server was started with, less about 4,000.
5. Press **Test**, then **Save**.

Once it's saved:

- **Generate more like these** writes up to 20 questions at a time on a topic. The writer is shown a few of the bank's questions on that topic and writes new ones that test the same skills, with different numbers and situations. They wait in review, so check each answer before approving. On a home computer a batch can take a few minutes.
- When a drill or test paper needs more questions than the bank has, the private writer writes them too, never the shared AI. If the writer is off or can't be reached, the drill just has fewer questions.

Without a private writer, the shared AI tops up short drills from the topic name alone, and no bank question is sent to it. Reading uploaded papers still uses the shared AI.

**Reports from students.** Every practice question has a **Report a problem** link: the answer is wrong, the question isn't clear, a typo, or something else, with a note. Reports show under **Reported by students** at the top of the Question bank screen. **Fix it** lets you edit the question and its answer, **Remove question** deletes it, and **Nothing wrong** closes the reports. When 3 different students report the same question, it's taken out of drills until you fix it or press **Nothing wrong**.

**Question IDs.** Every bank question has a short ID such as **Q-1042**, shown on it in the review queue, the bank's list and student reports (click it once to select it for copying). The search box under **In the bank** finds a question by its ID (`Q-1042`, `q1042`, `#1042` or just `1042`), its full id, or words in its text, options, answer or topic. It searches the whole bank, every subject, level and status, so an ID someone sends you always turns up.

**Fix with AI.** Any question the AI wrote has a **Fix with AI** button: in the review queue, in the bank's list (the sparkle icon) and on student reports, where the students' notes start the message for you. Say what's wrong, and the AI that writes your questions (your private writer, if it's set up) sends back a corrected version. You see it next to the original with a line on what changed. **Use this version** saves it; **Ask again** tries once more with your note; **Keep the original** changes nothing. Questions from files or typed in by you don't have the button: edit those yourself.

## 10. Before you invite the pilot

- [ ] The admin password in `web.env` is long and not used anywhere else.
- [ ] **Providers & API keys:** the gateway passes **Test connection** and is saved.
- [ ] NewAPI: the app's key has a quota.
- [ ] **AI tiers:** each tier you offer has a **Model ID** and prices.
- [ ] **System prompts:** you've read the shared rules and are happy with the homework rule.
- [ ] **Plans & limits:** usage limits, prices and tiers per plan are what you want.
- [ ] **Usage:** a monthly spend limit is set, with **Block new messages** on.
- [ ] You've sent a test message on each tier and seen it on **Usage**.
- [ ] You've made a backup and copied it off the server ([DEPLOY.md](DEPLOY.md#backing-up-and-restoring)).
- [ ] You've tried the student side yourself: sign up with a second email, approve it, sign in.
- [ ] **Payments:** your PayNow details are saved, and you've tried a parent sign-up, added a child and confirmed a test payment.

## Not built yet

- **Password reset:** students can't reset a forgotten password; see [part 9](#9-look-after-students).
- **Emails:** the app doesn't email parents when a trial is ending or a payment is confirmed.
- **Emails:** nobody is emailed when they sign up or are approved, so tell students when you've approved them.
- **Subjects:** the subject list (`SUBJECTS` in `src/lib/config.ts`) still has a placeholder, `[Your subject]`.
- **Projects:** students can create projects but can't put chats into them yet.
