# Project Intelligence: student AI app

The front end for a student AI study app: a chat home screen, Study, Worksheets, Tutoring, Syllabus, Projects and Plans for students, and an admin panel for access, providers and API keys, AI tiers, system prompts, plans and usage.

Every screen works now on **sample data held in the browser**, so you can click through the whole app before the backend exists. Changes reset when the page reloads.

## Run it

You need [Node.js](https://nodejs.org/) 20.9 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. The admin panel is at http://localhost:3000/admin.

To put it on the VPS, follow [DEPLOY.md](DEPLOY.md).

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the production version |
| `npm start` | Serves the production build (run `npm run build` first) |
| `npm run lint` | Checks the code for common mistakes |

## Screens

| Address | Screen |
| --- | --- |
| `/` | Home: chat with the AI, with Model (Lite, Standard, Pro) and Effort pickers |
| `/study` | Turn notes into flashcards or quizzes |
| `/worksheets` | Make practice sheets by subject, level and topic |
| `/tutoring` | Step-by-step tutoring sessions |
| `/syllabus` | Save syllabus documents |
| `/projects` | Group chats into projects |
| `/plans` | Basic and Pro plans, plus a promo code box |
| `/admin/users` | Approve sign-ups; change plans; suspend or remove students |
| `/admin/providers` | Gateway address and key; providers, their order and API keys |
| `/admin/tiers` | Model, reply length, prices and plan access for each AI tier |
| `/admin/prompts` | Edit the shared rules and each tier's prompt, with version history |
| `/admin/plans` | Plan prices, daily caps and included tiers; promo codes |
| `/admin/usage` | Usage and estimated cost by tier, provider, plan and student; spend limit |

Sample promo codes to try on the Plans page: `SAMPLE10` works, `PILOT50` is used up.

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
    api.ts              The only place screens get data from (see below)
    types.ts            The shape of every piece of data
    sample-data.ts      The made-up data used for now
    config.ts           App name, subjects, school levels, region, limits
    prompts.ts          The AI's system prompt and how it's assembled
```

To rename the app, change `APP_NAME` in `src/lib/config.ts`. To change colours, edit the tokens at the top of `src/app/globals.css`. [DESIGN.md](DESIGN.md) explains the look (midnight black, silver and one green signal) and when to use each colour.

## Connecting the real backend

Every screen reads and writes data only through the functions in `src/lib/api.ts`. Right now they change sample data in the browser. To go live:

1. Build the server side: sign-in, the database and the calls to your NewAPI gateway. Next.js route handlers (`src/app/api/.../route.ts`) can hold this in the same project.
2. Replace the body of each function in `src/lib/api.ts` with a call to that server, returning the same shape as in `src/lib/types.ts`.
3. Delete `src/lib/sample-data.ts` and the "Sample data" banner in `src/app/admin/layout.tsx`.

The screens don't need to change.

### The AI's system prompt

The prompt lives in `src/lib/prompts.ts`, not in the sample data, so it stays when you delete `sample-data.ts`. For each message the server should call:

```ts
buildSystemPrompt(
  { tier, mode, subject, level: student.level, syllabusText },
  currentPromptBlocks, // the admin's saved version of each block from the database
);
```

It joins the shared rules, the tier block (Lite, Standard or Pro) and a session line with the mode, subject, level and the student's syllabus (trimmed to 1,500 words). Any block the database doesn't have yet falls back to `DEFAULT_PROMPTS`. The admin System prompts screen uses the same function for its preview, so what you see there is what the AI gets.

### Before anyone else uses it

- **Protect `/admin`.** There is no sign-in yet, so anyone with the address can open the admin panel. Add an admin login (ideally with a second step such as an authenticator code) before the app is on the internet.
- **Keep API keys on the server.** The admin screens send a new key once and then show only its last 4 characters. The server must store keys securely and never send them back to the browser.
- **Enforce limits on the server.** The plan, tier and daily-cap checks shown in the app must also run on the server, so they can't be bypassed.

## Placeholders to fill in

Bracketed values such as `[Level 1]` and `[Private provider 1]` are placeholders. Most are in `src/lib/config.ts` and `src/lib/sample-data.ts`; AI tier prices and model IDs are entered in the admin panel. The app name is set in `APP_NAME` and the plan prices (S$5 and S$10 a month before GST) in `src/lib/sample-data.ts` until the backend stores them.

## Built with

[Next.js](https://nextjs.org/) 16, React 19, Tailwind CSS 4, [SWR](https://swr.vercel.app/) for data loading, [Lucide](https://lucide.dev/) icons, and the Inter and Archivo fonts (self-hosted through Fontsource).
