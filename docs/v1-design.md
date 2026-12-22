# Prowler v1 design

Prowler is a private, single-user web app for discovering and reviewing tech jobs. It scouts while the job seeker is away, explains why each opportunity surfaced, and keeps review decisions across repeat runs. The job seeker applies through the original listing.

## Profile and preferences

- Build an editable Candidate Profile from a résumé, LinkedIn export, and selected public GitHub repositories. Let the job seeker approve it before matching. Keep approved profile facts and supporting references or excerpts, and discard the original résumé and LinkedIn export after import.
- Provide a Settings page for role, seniority, compensation, location, and work arrangement. Let the job seeker mark criteria as required or preferred. A confirmed conflict with a required criterion excludes the opportunity from the inbox. Missing facts remain unknown and are visible during review.

## Discovery and review

- Fetch configured employer boards through the [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html). Read top-level posts from the monthly “Who is hiring?” thread through the [Hacker News API](https://github.com/HackerNews/API). A post can contain several roles. An employer-authored post with a specific role and a way to apply can surface on its own, with availability marked **Needs verification** when it cannot be confirmed.
- Merge postings when they link to the same confirmed employer listing. Preserve the source links and prefer the employer listing for job details. Treat matching titles and company names as insufficient evidence to merge. Update existing opportunities on refresh. Mark confirmed closures **Closed** and keep saved opportunities visible with their availability. [Opportunity identity decision](adr/0001-separate-postings-opportunities-and-review-decisions.md)
- Show strong and possible fits in the Review Inbox, with strong fits first. Make low fits available for inspection. A details drawer shows the job description, company name and website when available, source link, fit evidence, and unresolved criteria.
- Offer **Save**, **Dismiss**, and **Review later**. Later is a separate queue the job seeker can revisit at any time. Source changes and fit reassessments preserve those decisions.

## Deployment and background runs

- Use one TypeScript and Next.js repo. Deploy privately on the existing Vercel Pro plan, with Neon Free for PostgreSQL. Use Vercel Authentication with All Deployments protection when project access is limited to the job seeker. A shared project calls for app-level sign-in restricted to the job seeker.
- Use Vercel Schedules for a daily trigger and Vercel Workflows for execution. The schedule and **Scout now** use the same workflow, with run state and source results persisted in PostgreSQL.
- Allow one active scouting run and a 30-minute cooldown on manual starts. Fetch in bounded batches, honor `Retry-After` where supplied, and back off on transient failures. Successful sources persist independently, and a failed source can retry without repeating successful sources. Reprocessing a posting updates the existing record.

## Matching and API usage

- Use the OpenAI API to extract structured facts where needed and explain fit against the approved Candidate Profile. Send only the approved professional summary and relevant evidence for ongoing matching. Exclude personal contact details. Keep posting evidence with the assessment.
- Apply required criteria in application code using explicit evidence. Screen known disqualifiers before requesting a fit assessment. Reuse assessments while the posting, approved profile, and preferences are unchanged. Reassess known open jobs as those inputs change.
- Start with a **$5 monthly estimated OpenAI API budget**, enforced in the app alongside shared daily call and token limits. Show when assessment is pending. At the cap, keep scouting and queue opportunities for later assessment.

## First release check

Configure a real profile and preferences, scout both sources, and review real opportunities in one inbox. Verify that the drawer makes fit and uncertainty understandable and that a repeat run preserves decisions without adding confirmed duplicates. Use the first week to judge review time and actual API usage.

## Follow-up

Consider importing LinkedIn recommendation emails the job seeker chooses to share and resolving opportunities to employer listings where possible. V1 uses LinkedIn as a source for the Candidate Profile and keeps signed-in browsing out of the scouting workflow.
