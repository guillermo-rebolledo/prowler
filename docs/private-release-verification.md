# Private release verification

## Production launch, December 23, 2026 UTC

- Applied the Neon migrations and configured the OpenAI key as a sensitive production environment variable. The key had access to the configured model. Deployed the current app and confirmed that the home, profile, and settings pages redirect signed-out requests to Vercel Authentication.
- Confirmed that the static `daily-scouting` schedule is active at 12:00 UTC and targets the `daily-scouting` queue. Invoked it at 00:31 UTC. Greenhouse succeeded with 21 postings, and Hacker News succeeded with 226.
- The production database had no approved Candidate Profile or saved Search Preferences during the check. The matching ledger recorded zero calls and a $0 app estimate. The live fit assessment, manual rerun, Review Decisions, confirmed deduplication, and actual OpenAI spend still need verification after onboarding.

## Initial production check, December 22, 2026

| Check | Result |
| --- | --- |
| Private access | Vercel Authentication covers all deployments. A signed-out request to the production alias redirected to Vercel sign-in. Vercel listed one team member (Owner), zero direct project members, and no configured protection bypass. |
| Daily trigger | Vercel listed zero production schedules in the default namespace. The production build predates the merge that added `daily-scouting`. |
| Scout now with both sources | Pending. The configured Neon database has the initial posting and review tables but lacks the Candidate Profile, Search Preferences, matching, and `scouting_executions` tables. Vercel lists the Greenhouse board configuration. Production has no `OPENAI_API_KEY`. |
| Live review and repeat run | Pending. Fit evidence, source attribution, uncertainties, saved, dismissed, and deferred decisions, and confirmed duplicate handling still need verification on the current production release. |
| Initial OpenAI usage | Pending. The production database lacks the matching usage ledger, and actual OpenAI project usage has yet to be checked. |

## Finish the production check

1. Apply the checked-in migrations to production, configure an OpenAI project key in Vercel, and deploy the current release. In Production Schedules, confirm `daily-scouting` is enabled at 12:00 UTC and targets the `daily-scouting` queue. After the schedule fires, confirm both sources show a successful **Scheduled** result in the Scouting panel.
2. Sign in as the job seeker, save and approve their real Candidate Profile, and save their Search Preferences. Run **Scout now** and confirm that Greenhouse and Hacker News each show a successful Manual source result, posting count, and last successful fetch. Record the UTC run time and source counts.
3. Open an assessed live Opportunity from each source. Compare the drawer's Fit Assessment with its posting and approved profile evidence. Check the original source links and how the drawer represents missing Search Preference evidence or availability that needs verification. If both sources refer to the same employer listing, verify that one Opportunity shows both links and uses the employer details. If no confirmed overlap appears, record that the live duplicate check is pending.
4. Save one Opportunity, dismiss another, and put a third in the Later Queue. Record their drawer URLs privately before taking each action. After the manual cooldown, run **Scout now** again. Confirm both sources finish and the same saved and deferred Opportunities appear in Saved and Later Queue. Reopen the dismissed Opportunity using its drawer URL and confirm it still shows **Dismissed** and stays out of the Review Inbox. Check that listings seen in both runs keep their existing Opportunity IDs. For a confirmed cross-source match, check that both postings still resolve to one Opportunity.
5. Record OpenAI usage for the Prowler API project over the same UTC window as the Scouting Runs. Compare actual project cost with the app's estimated spend and the $5 monthly application limit. Keep profile evidence, Opportunity IDs, account information, and credentials out of the public repository.

Run this read-only query in the production database to get the UTC month-to-date estimate used by the app's budget check.

```sql
SELECT count(*) AS matching_calls,
       coalesce(sum(estimated_microusd), 0) / 1000000.0 AS estimated_usd
FROM matching_calls
WHERE reserved_at >= date_trunc('month', now(), 'UTC');
```

For a shorter OpenAI usage window, filter `reserved_at` with the same inclusive UTC start and exclusive UTC end as the OpenAI report. Use the month-to-date query to check how much of the $5 budget remains.

## First week

- Record the time spent reviewing jobs each day, how many Opportunities were reviewed, and how many were worth following up. Compare minutes per reviewed Opportunity and total review time with the previous manual search, using comparable search days.
- Record scheduled and manual run outcomes, source failures, and the number of Opportunities left awaiting assessment. Note whether missing evidence or duplicate listings send the job seeker back to the original posting.
- Record actual OpenAI project spend and the app's estimated spend each day in UTC. Use the first week's actual spend and expected run frequency to estimate monthly cost. Compare that estimate with $5 and note any days when limits left assessments pending.
