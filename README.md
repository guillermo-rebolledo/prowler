<img src="assets/icon.svg" width="64" height="64" alt="">

# Prowler

Prowler is a private, single-user app for scouting tech jobs. Prowler fetches the latest monthly Hacker News “Who is hiring?” thread and the configured Greenhouse, Lever, and Ashby boards daily at 12:00 UTC. **Scout now** requests the same refresh. One Scouting Run can be active at a time, and manual starts are 30 minutes apart. The Scouting panel shows recent source results and the last successful fetch for each configured source. Open an Opportunity to read the job description and visit the original listing. **Save** keeps it in Saved, **Review later** moves it to the Later Queue, and **Dismiss** removes it from the inbox.

**Candidate Profile** imports your background from a résumé (PDF with selectable text, plain text, or Markdown), the CSV files of a LinkedIn data export (`Positions.csv` and `Skills.csv`), and the public GitHub repositories you select. Uploads are limited to 512 KB per file. For a scanned résumé, upload plain text or Markdown. Every import lands as draft facts with the excerpt and source reference behind them. Use **Save fact** or **Save all facts** to move drafts into **Saved facts**. Select **Approve profile** to make facts eligible for matching. Saving a change to an approved fact moves it to **Saved facts** for approval again. Prowler reads uploads in memory during the import request, discards the originals, and stores the facts and their excerpts.

GitHub repository lookups are unauthenticated, so GitHub rate-limits them by IP.

**Settings** holds your Search Preferences for role, seniority, compensation, location, and work arrangement. Mark each one Required or Preferred. When a posting explicitly conflicts with a Required Criterion, the Opportunity moves to **Screened out** before a paid Fit Assessment. Preferred mismatches inform fit. The drawer lists each criterion as Match, Conflict, or Unresolved with the wording it relied on. Prowler reads English phrases and country or US state names, so a location such as "London" stays unresolved. Changing preferences updates unreviewed Opportunities and keeps your Review Decisions.

**Review Inbox** shows strong fits first, with possible fits below. Inspect low fits in **Low fits** and unassessed postings in **Awaiting assessment**. The drawer shows fit reasons, posting quotes, relevant approved profile facts, and unresolved Search Preferences. Prowler sends selected approved fact text with contact details removed. Scouting runs and changes to matching inputs reassess open Opportunities and reuse current evaluations.

Matching uses the OpenAI Responses API when `OPENAI_API_KEY` is configured. The app reserves estimated usage in PostgreSQL before each call and shares a **$5 monthly budget**, **100 daily calls**, and **200,000 daily tokens** across matching workflows. Limits use UTC. Intake continues when a budget or provider rate limit pauses matching. Later runs pick up pending Opportunities. [Model pricing](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

The next complete employer job list confirms whether a posting is open or closed. If a board fetch fails, previously open postings from that board show **Needs verification**. Hacker News roles without a confirmed employer listing also show **Needs verification**. When Hacker News and an employer board point to the same listing, the Opportunity uses the employer’s details and links to both sources. Saved and deferred Opportunities remain accessible as their availability changes.

Select **Visa sponsorship only** in any Opportunity view to show roles whose job descriptions explicitly offer sponsorship. The details drawer shows the wording that matched. Prowler reads common English phrases and applies this filter to the current posting, so employers with different policies across roles can appear in some results.

## Opt-in startup boards

Set `LEVER_BOARDS` and `ASHBY_BOARDS` in `.env.local` or in your deployment environment. Each value is a JSON object mapping the slug in an employer’s board URL to its display name. Set either variable independently and remove any employers you don’t want to scout. Prefix the slug with `eu/` for a board on `jobs.eu.lever.co`.

```dotenv
LEVER_BOARDS='{"supermove":"Supermove","backerkit":"BackerKit"}'
ASHBY_BOARDS='{"linear":"Linear","resend":"Resend"}'
```

| Startup | Product | Employer board |
| --- | --- | --- |
| Supermove | Operations software for moving companies | [Lever](https://jobs.lever.co/supermove) |
| BackerKit | Crowdfunding tools for creators | [Lever](https://jobs.lever.co/backerkit) |
| Linear | Product planning and issue tracking | [Ashby](https://jobs.ashbyhq.com/linear) |
| Resend | Email infrastructure for developers | [Ashby](https://jobs.ashbyhq.com/resend) |

After adding boards, restart or redeploy the app and select **Scout now**, or wait for the daily Scouting Run. The Scouting panel reports each board separately.

## Local development

Use Node.js 24 and PostgreSQL. Copy `.env.example` to `.env.local`, set `DATABASE_URL`, and optionally set `GREENHOUSE_BOARD_TOKEN` to the employer token in its Greenhouse board URL. Set `GREENHOUSE_COMPANY_WEBSITE` when the employer's website is known. The app takes the employer's name from the Greenhouse board API.

```sh
npm ci
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). The Workflow SDK runs workflows locally in development.

Run the browser tests against a fresh, disposable PostgreSQL database. They start Next.js, the local workflow runtime, and a controlled Greenhouse, Hacker News, Lever, Ashby, GitHub, and OpenAI fixture on loopback.

```sh
npx playwright install chromium
TEST_DATABASE_URL=postgres://localhost/prowler_test npm test
```

## Private deployment

Use a Vercel Pro project that only the job seeker can access. Enable **Vercel Authentication** with **All Deployments** protection before deploying. Check the production URL in a signed-out session to verify it asks for authentication. A shared Vercel project requires an app-level sign-in restricted to the job seeker before deployment. [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication)

Connect a Neon database and set the production `DATABASE_URL` for the app and `DATABASE_URL_UNPOOLED` for migrations. Set `GREENHOUSE_BOARD_TOKEN`, optional `GREENHOUSE_COMPANY_WEBSITE`, and `OPENAI_API_KEY` to enable matching. Vercel builds and deploys pushes to `main` from GitHub. The build compiles Next.js and the Workflow endpoints, then applies pending SQL migrations. A migration failure blocks the new deployment. Automatic previews are disabled. Give previews a separate database and direct migration connection before enabling them.

Append each schema change as the next numbered SQL file in `db/`, wrapped in `BEGIN;` and `COMMIT;`. Keep the statements compatible with the previous app release, which can still serve requests during a build or after a rollback. Run `npm run db:migrate` against a local or disposable database using its direct connection as `DATABASE_URL`. The migration runner records each applied file and checks its checksum on subsequent runs. To roll back app code, promote the previous ready deployment. Apply any schema correction as a new migration.

The daily Vercel Schedule publishes to the `daily-scouting` queue. If another Scouting Run is active, the queue retries delivery. Use **Run Schedule** on a preview with a disposable database to verify the hosted trigger before promoting it. [Vercel Schedules and Workflows](https://vercel.com/docs/schedules/workflows)

See the [private release verification](docs/private-release-verification.md) for the production check and first-week measures.
