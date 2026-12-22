import { Bookmark, ChevronRight, CircleSlash, Clock3, Inbox, ListFilter, Radar, Timer, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { getFitAssessments, getMatchingContext, getOpportunity, getScoutingStatus, lastSuccessfulFetches, listOpportunities, listSourceResults, type ReviewDecision, type ScoutingSourceResult } from "../lib/db";
import { matchingInput, type FitAssessment, type FitRating } from "../lib/fit";
import { configuredScoutingSources } from "../lib/start-scouting";
import { criterionLabels } from "../lib/preferences";
import { isScreenedOut, screen, type CriterionResult } from "../lib/screening";
import { ActionFeedback } from "./action-feedback";
import { review } from "./actions";
import { Dashboard } from "./dashboard";
import { Drawer } from "./drawer";
import { RefreshRuns } from "./refresh-runs";
import { ScoutForm } from "./scout-form";
import descriptionStyles from "./job-description.module.css";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const views = [
  { value: null, decision: null, icon: Inbox, label: "Review Inbox", href: "/", empty: "No strong or possible fits awaiting review." },
  { value: "pending", decision: null, icon: Timer, label: "Awaiting assessment", href: "/?view=pending", empty: "No opportunities awaiting assessment." },
  { value: "low", decision: null, icon: ListFilter, label: "Low fits", href: "/?view=low", empty: "No low fits awaiting review." },
  { value: "saved", decision: "saved", icon: Bookmark, label: "Saved", href: "/?view=saved", empty: "No saved opportunities yet." },
  { value: "later", decision: "later", icon: Clock3, label: "Later Queue", href: "/?view=later", empty: "No opportunities to review later." },
  { value: "screened", decision: null, icon: CircleSlash, label: "Screened out", href: "/?view=screened", empty: "No opportunities conflict with your required criteria." },
] as const;

const reviewDecisions = {
  saved: {
    icon: Bookmark,
    label: "Saved",
    action: <span>Save<span className="max-sm:sr-only"> opportunity</span></span>,
  },
  later: { icon: Clock3, label: "Review later", action: "Review later" },
  dismissed: { icon: X, label: "Dismissed", action: "Dismiss" },
} satisfies Record<ReviewDecision, { label: string; action: ReactNode; icon: typeof Bookmark }>;

const availabilityBadges = {
  open: { label: "Open", variant: "secondary" },
  closed: { label: "Closed", variant: "destructive" },
  needs_verification: { label: "Needs verification", variant: "outline" },
} as const;

const verdictBadges = {
  match: { label: "Match", variant: "secondary" },
  conflict: { label: "Conflict", variant: "destructive" },
  unresolved: { label: "Unresolved", variant: "outline" },
} as const;

const activeViewLinkId = "active-opportunity-view";

function opportunityLinkId(id: string) {
  return `opportunity-${id}`;
}

function AvailabilityBadge({ availability }: { availability: keyof typeof availabilityBadges }) {
  const { label, variant } = availabilityBadges[availability];
  return <Badge variant={variant}>{label}</Badge>;
}

const fitBadges = {
  strong: { label: "Strong fit", variant: "default", order: 0 },
  possible: { label: "Possible fit", variant: "secondary", order: 1 },
  low: { label: "Low fit", variant: "outline", order: 2 },
} as const;

function AssessmentBadge({ screenedOut, rating }: { screenedOut: boolean; rating?: FitRating }) {
  if (screenedOut) return <Badge variant="destructive">Screened out</Badge>;
  if (!rating) return <Badge variant="secondary">Assessment pending</Badge>;

  const { label, variant } = fitBadges[rating];
  return <Badge variant={variant}>{label}</Badge>;
}

function FitEvidence({ assessment }: { assessment: FitAssessment }) {
  return (
    <section className="mt-6 border-t pt-4" aria-labelledby="fit-title">
      <h3 id="fit-title" className="text-base font-semibold">Fit Assessment</h3>
      {assessment.reasons.every(({ profileFact }) => profileFact === null) && (
        <p className="mt-2 text-sm text-muted-foreground">No relevant approved profile fact was available for this assessment.</p>
      )}
      <ul role="list" className="mt-2 divide-y">
        {assessment.reasons.map(({ reason, postingQuote, profileFact }, index) => (
          <li key={index} className="flex flex-col gap-2 py-3 wrap-anywhere">
            <p>{reason}</p>
            <div className="text-sm text-muted-foreground">
              <p className="font-medium">Posting evidence</p>
              <blockquote className="border-s-2 ps-3">{postingQuote}</blockquote>
            </div>
            {profileFact && (
              <div className="text-sm text-muted-foreground">
                <p className="font-medium">Approved profile evidence</p>
                <blockquote className="border-s-2 ps-3">{profileFact}</blockquote>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CriteriaEvidence({ results, facts }: { results: CriterionResult[]; facts: FitAssessment["facts"] }) {
  if (results.length === 0) return null;

  return (
    <section className="mt-6 border-t pt-4" aria-labelledby="criteria-title">
      <h3 id="criteria-title" className="text-base font-semibold">Search Preferences</h3>
      <ul role="list" className="mt-2 divide-y">
        {results.map(({ criterion, importance, verdict, evidence }) => {
          const extracted = facts.filter((fact) => fact.criterion === criterion);
          const quotes = [...new Set([...evidence, ...extracted.map(({ postingQuote }) => postingQuote)])];
          return (
            <li key={criterion} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{criterionLabels[criterion]}</span>
                <span className="text-sm text-muted-foreground">{importance === "required" ? "Required" : "Preferred"}</span>
                <Badge variant={verdictBadges[verdict].variant}>{verdictBadges[verdict].label}</Badge>
              </div>
              {extracted.map(({ fact }) => <p key={fact} className="text-sm wrap-anywhere">{fact}</p>)}
              {quotes.length === 0
                ? <p className="text-sm text-muted-foreground">The posting has no clear evidence.</p>
                : quotes.map((quote) => (
                  <blockquote key={quote} className="border-s-2 ps-3 text-sm text-muted-foreground wrap-anywhere">{quote}</blockquote>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function sourceOutcome(run: ScoutingSourceResult) {
  if (run.assessment_pending) return `Assessing fits · ${run.posting_count} postings fetched`;
  switch (run.status) {
    case "succeeded":
      return `Succeeded · ${run.posting_count} ${run.posting_count === 1 ? "posting" : "postings"}`;
    case "failed":
      return `Failed · ${run.failure}`;
    case "superseded":
      return "Superseded by a newer source result";
    case "running":
      return "Scouting…";
    case "queued":
      return "Queued";
  }
}

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection();
  const { view, opportunity } = await searchParams;
  const activeView = views.find(({ value }) => value === view) ?? views[0];
  const selected = z.uuid().safeParse(opportunity);
  const sources = configuredScoutingSources();
  const board = sources.find(({ source }) => source === "greenhouse");

  // A terminal run must be followed by reads that can see its committed posting changes.
  const { active: activeRun, cooldownUntil } = await getScoutingStatus();
  const [sourceResults, lastFetches] = await Promise.all([listSourceResults(), lastSuccessfulFetches()]);
  const [listed, detail, context] = await Promise.all([
    listOpportunities(activeView.decision),
    selected.success ? getOpportunity(selected.data) : undefined,
    getMatchingContext(),
  ]);
  const postings = new Map(listed.map((item) => [item.id, item]));
  if (detail) postings.set(detail.id, detail);
  const results = new Map([...postings].map(([id, item]) => [id, screen(item, context.preferences)]));
  const assessmentKeys = [...postings].flatMap(([id, item]) => {
    const input = matchingInput(item, context, results.get(id));
    return input ? [{ id, key: input.key }] : [];
  });
  const assessments = await getFitAssessments(assessmentKeys);

  const opportunities = listed.filter((item) => {
    if (activeView.decision !== null) return true;
    if (item.availability === "closed") return false;
    const screened = isScreenedOut(results.get(item.id) ?? []);
    if (activeView.value === "screened") return screened;
    if (screened) return false;

    const rating = assessments.get(item.id)?.rating;
    if (activeView.value === "pending") return !rating;
    if (activeView.value === "low") return rating === "low";
    return rating === "strong" || rating === "possible";
  });
  if (activeView.value === null) {
    opportunities.sort((a, b) =>
      fitBadges[assessments.get(a.id)!.rating].order - fitBadges[assessments.get(b.id)!.rating].order);
  }

  const detailAssessment = detail && assessments.get(detail.id);
  const criteriaResults = detail ? results.get(detail.id) ?? [] : [];

  const awaitingReassessment = Boolean(process.env.OPENAI_API_KEY) && assessmentKeys.some(({ id }) =>
    postings.get(id)?.availability !== "closed" && !assessments.has(id));

  return (
    <>
      <Dashboard
        title="Opportunities"
        actions={
          <>
            <ScoutForm active={activeRun} coolingDown={Boolean(cooldownUntil)} />
            <p className="w-full text-xs text-muted-foreground empty:hidden sm:text-right" role="status">
              {activeRun ? "Scouting is in progress." : cooldownUntil && (
                <>Scout now available at <time dateTime={cooldownUntil.toISOString()}>{dateFormat.format(cooldownUntil)} UTC</time>.</>
              )}
            </p>
          </>
        }
      >
        <section aria-label="Opportunities" className="grid min-w-0 items-start gap-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-1 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-1" aria-label="Opportunity views">
            {views.map(({ href, label, icon: Icon }) => {
              const active = href === activeView.href;
              return (
                <Link
                  key={href}
                  href={href}
                  id={active ? activeViewLinkId : undefined}
                  aria-current={active ? "page" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-muted-foreground hover:bg-foreground/5 aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-primary sm:px-3 sm:text-sm"
                >
                  <Icon aria-hidden className="size-4 shrink-0 max-[365px]:hidden" />
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="min-w-0 rounded-xl bg-card ring-1 ring-foreground/10">
            <div className="flex items-center justify-between gap-2 border-b px-5 py-4">
              <p className="font-semibold">{activeView.label}</p>
              <span className="text-sm tabular-nums text-muted-foreground">
                {opportunities.length} {opportunities.length === 1 ? "role" : "roles"}
              </span>
            </div>
            {opportunities.length === 0 ? (
              <Empty className="min-h-52 gap-3">
                <activeView.icon aria-hidden className="size-8 text-primary" strokeWidth={1.5} />
                <EmptyDescription>{activeView.empty}</EmptyDescription>
              </Empty>
            ) : (
              <ul role="list" className="divide-y">
                {opportunities.map((item) => (
                  <li key={item.id} className="relative flex items-center gap-3 px-5 py-4 last:rounded-b-xl hover:bg-muted/70 focus-within:bg-muted/70">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-base/6 font-semibold wrap-anywhere">
                        <Link
                          id={opportunityLinkId(item.id)}
                          className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
                          href={{ pathname: "/", query: { view: activeView.value ?? undefined, opportunity: item.id } }}
                          scroll={false}
                        >
                          {item.title}
                        </Link>
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">
                        {item.company_name}{item.location && ` · ${item.location}`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {activeView.decision === null && <AssessmentBadge screenedOut={activeView.value === "screened"} rating={assessments.get(item.id)?.rating} />}
                        {(activeView.decision !== null || item.availability !== "open") && (
                          <AvailabilityBadge availability={item.availability} />
                        )}
                      </div>
                    </div>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside aria-labelledby="scouting-title" className="min-w-0">
          <Card>
            <CardHeader>
              <CardTitle><h2 id="scouting-title" className="flex items-center gap-2 font-semibold"><Radar aria-hidden className="size-5 text-primary" />Scouting</h2></CardTitle>
              <CardDescription className="wrap-anywhere">
                {board ? `Hacker News and Greenhouse · ${board.boardToken}` : "Hacker News"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <dl className="space-y-3 border-y py-4 text-sm">
                {sources.map(({ label, source, boardToken }) => {
                  const checkedAt = lastFetches.find((row) => row.source === source && row.board_token === boardToken)?.checked_at;
                  return (
                    <div key={source}>
                      <dt className="font-medium">{label} last successful fetch</dt>
                      <dd className="text-muted-foreground">
                        {checkedAt ? <time dateTime={checkedAt.toISOString()}>{dateFormat.format(checkedAt)} UTC</time> : "No successful fetch yet."}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              <section aria-labelledby="runs-title">
                <h3 id="runs-title" className="font-semibold">Recent source results</h3>
                <div aria-live="polite">
                  {sourceResults.length === 0 ? (
                    <p className="mt-2 text-muted-foreground">No scouting runs yet.</p>
                  ) : (
                    <ol role="list" className="mt-2 divide-y border-t">
                      {sourceResults.map((run) => (
                        <li key={run.id} className="flex flex-col gap-1 py-2 wrap-anywhere">
                          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
                            <span>
                              {run.source === "greenhouse" ? `Greenhouse · ${run.board_token}` : "Hacker News"}
                              {run.trigger && ` · ${run.trigger === "scheduled" ? "Scheduled" : "Manual"}`}
                            </span>
                            <time dateTime={run.requested_at.toISOString()}>{dateFormat.format(run.requested_at)} UTC</time>
                          </div>
                          <p className={cn(run.status === "failed" && "text-destructive")}>{sourceOutcome(run)}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>
              <RefreshRuns active={activeRun} awaitingReassessment={awaitingReassessment}
                cooldownUntil={cooldownUntil?.getTime()} />
            </CardContent>
          </Card>
        </aside>
      </Dashboard>

      {detail && (
        <Drawer
          key={detail.id}
          closeUrl={activeView.href}
          returnFocusId={opportunityLinkId(detail.id)}
          fallbackFocusId={activeViewLinkId}
          footer={
            <ActionFeedback
              kind="decision"
              result={detail.decision}
              message={detail.decision && <Badge>{reviewDecisions[detail.decision].label}</Badge>}
            >
              <form className="flex flex-wrap gap-2" action={review.bind(null, detail.id)}>
                {Object.entries(reviewDecisions).map(([decision, { action, icon: Icon }]) => (
                  <Button
                    key={decision}
                    className="max-sm:flex-1 max-sm:px-2"
                    type="submit"
                    name="decision"
                    value={decision}
                    variant={decision === "saved" ? "default" : "outline"}
                  >
                    <Icon aria-hidden className="max-sm:hidden" />
                    {action}
                  </Button>
                ))}
              </form>
            </ActionFeedback>
          }
          title={detail.title}
          subtitle={detail.location ? `${detail.company_name} · ${detail.location}` : detail.company_name}
        >
          <div className="flex flex-wrap gap-1.5">
            <AssessmentBadge screenedOut={detail.decision === null && isScreenedOut(criteriaResults)} rating={detailAssessment?.rating} />
            <AvailabilityBadge availability={detail.availability} />
          </div>
          <div className="my-5 flex flex-wrap gap-x-5 gap-y-2 text-primary underline underline-offset-4">
            {detail.source === "greenhouse" && (
              <a href={detail.source_url} target="_blank" rel="noreferrer">Original listing</a>
            )}
            {detail.hacker_news_urls.map((url, index) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {detail.hacker_news_urls.length === 1 ? "Hacker News" : `Hacker News comment ${index + 1}`}
              </a>
            ))}
            {detail.company_website && (
              <a href={detail.company_website} target="_blank" rel="noreferrer">Company website</a>
            )}
          </div>
          {detailAssessment && <FitEvidence assessment={detailAssessment} />}
          <CriteriaEvidence results={criteriaResults} facts={detailAssessment?.facts ?? []} />
          <section className="mt-6 border-t pt-4" aria-labelledby="description-title">
            <h3 id="description-title" className="text-base font-semibold">Job description</h3>
            {detail.description_html
              ? <div className={cn(descriptionStyles.body, "overflow-x-auto")} dangerouslySetInnerHTML={{ __html: detail.description_html }} />
              : <p className="mt-2 text-muted-foreground">No description provided.</p>}
          </section>
        </Drawer>
      )}
    </>
  );
}
