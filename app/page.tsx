import { Bookmark, Check, ChevronDown, ChevronRight, CircleSlash, Clock3, Inbox, ListFilter, Timer, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { getFitAssessments, getMatchingContext, getOpportunity, getScoutingStatus, lastSuccessfulFetches, listOpportunities, listSourceResults, type ReviewDecision, type ScoutingSourceResult } from "../lib/db";
import { sourceLabels } from "../lib/employer-boards";
import { matchingInput, type FitAssessment, type FitRating } from "../lib/fit";
import { configuredScoutingSources } from "../lib/start-scouting";
import { criterionLabels } from "../lib/preferences";
import { isScreenedOut, screen, visaSponsorshipEvidence, type CriterionResult } from "../lib/screening";
import { DecisionFeedback } from "./action-feedback";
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
  { value: null, decision: null, icon: Inbox, label: "Review Inbox", empty: "No strong or possible fits awaiting review." },
  { value: "saved", decision: "saved", icon: Bookmark, label: "Saved", empty: "No saved opportunities yet." },
  { value: "later", decision: "later", icon: Clock3, label: "Later Queue", empty: "No opportunities to review later." },
  { value: "pending", decision: null, icon: Timer, label: "Awaiting assessment", empty: "No opportunities awaiting assessment." },
  { value: "low", decision: null, icon: ListFilter, label: "Low fits", empty: "No low fits awaiting review." },
  { value: "screened", decision: null, icon: CircleSlash, label: "Screened out", empty: "No opportunities conflict with your required criteria." },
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
  const { view, opportunity, visa } = await searchParams;
  const activeView = views.find(({ value }) => value === view) ?? views[0];
  const sponsorshipOnly = visa === "sponsored";
  const opportunityUrl = (view: string | null, visaOnly: boolean, id?: string) => {
    const params = new URLSearchParams();
    if (view) params.set("view", view);
    if (visaOnly) params.set("visa", "sponsored");
    if (id) params.set("opportunity", id);
    return params.size ? `/?${params}` : "/";
  };
  const selected = z.uuid().safeParse(opportunity);
  const { sources, warnings } = configuredScoutingSources();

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
    if (sponsorshipOnly && !visaSponsorshipEvidence(item.description_html)) return false;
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
  const sponsorshipQuote = detail && visaSponsorshipEvidence(detail.description_html);

  const awaitingReassessment = Boolean(process.env.OPENAI_API_KEY) && assessmentKeys.some(({ id }) =>
    postings.get(id)?.availability !== "closed" && !assessments.has(id));

  return (
    <>
      <Dashboard
        title="Opportunities"
        intro="Review roles Prowler finds from your configured sources."
        actions={<ScoutForm active={activeRun} coolingDown={Boolean(cooldownUntil)} />}
      >
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <section aria-label="Opportunities" className="min-w-0">
            <nav className="mb-4 grid grid-cols-3 gap-1 sm:mb-5 sm:flex sm:flex-wrap" aria-label="Opportunity views">
              {views.map(({ value, label, icon: Icon }) => {
                const active = value === activeView.value;
                return (
                  <Link
                    key={label}
                    href={opportunityUrl(value, sponsorshipOnly)}
                    id={active ? activeViewLinkId : undefined}
                    aria-current={active ? "page" : undefined}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1.5 text-center text-[13px]/4 font-medium text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-primary sm:px-2.5"
                  >
                    <Icon aria-hidden className="hidden size-3.5 shrink-0 min-[400px]:block" />
                    {label}
                  </Link>
                );
              })}
            </nav>

            <Card className="gap-0 py-0">
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-4 sm:px-5">
                <h2 className="text-base font-semibold">{activeView.label}</h2>
                <span className="mr-auto shrink-0 text-sm tabular-nums text-muted-foreground">
                  {opportunities.length} {opportunities.length === 1 ? "role" : "roles"}
                </span>
                <Link
                  href={opportunityUrl(activeView.value, !sponsorshipOnly)}
                  scroll={false}
                  className={buttonVariants({ variant: sponsorshipOnly ? "secondary" : "outline" })}
                  aria-label={sponsorshipOnly ? "Visa sponsorship only, clear visa sponsorship filter" : undefined}
                >
                  {sponsorshipOnly && <Check aria-hidden />}
                  Visa sponsorship only
                </Link>
              </div>
              {opportunities.length === 0 ? (
                <Empty className="min-h-64">
                  <EmptyMedia variant="icon"><activeView.icon aria-hidden /></EmptyMedia>
                  <EmptyHeader>
                    <EmptyTitle>{sponsorshipOnly ? "No roles explicitly offer visa sponsorship in this view." : activeView.empty}</EmptyTitle>
                    {!sponsorshipOnly && activeView.value === null && context.approvedFacts.length === 0 && (
                      <EmptyDescription>
                        <Link href="/profile" className="font-medium text-primary">Approve your Candidate Profile</Link> to start getting fit assessments.
                      </EmptyDescription>
                    )}
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul role="list" className="divide-y">
                  {opportunities.map((item) => (
                    <li key={item.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 hover:bg-muted/70 focus-within:bg-muted/70 sm:flex sm:px-5">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base/6 font-semibold wrap-anywhere">
                          <Link
                            id={opportunityLinkId(item.id)}
                            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring focus-visible:after:-outline-offset-2"
                            href={opportunityUrl(activeView.value, sponsorshipOnly, item.id)}
                            scroll={false}
                          >
                            {item.title}
                          </Link>
                        </h3>
                        <p className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">
                          {item.company_name}{item.location && ` · ${item.location}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5 empty:hidden max-sm:col-span-2 sm:shrink-0 sm:justify-end">
                        {activeView.decision === null && <AssessmentBadge screenedOut={activeView.value === "screened"} rating={assessments.get(item.id)?.rating} />}
                        {(activeView.decision !== null || item.availability !== "open") && (
                          <AvailabilityBadge availability={item.availability} />
                        )}
                      </div>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground max-sm:col-start-2 max-sm:row-start-1" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <aside aria-labelledby="scouting-title" className="min-w-0">
            <Card>
              <CardHeader>
                <CardTitle><h2 id="scouting-title">Scouting activity</h2></CardTitle>
                <p id="scouting-status" className="text-sm/5 text-muted-foreground" role="status">
                  {activeRun ? "Scouting is in progress." : cooldownUntil ? (
                    <>Scout now available at <time dateTime={cooldownUntil.toISOString()}>{dateFormat.format(cooldownUntil)} UTC</time>.</>
                  ) : "Prowler checks your sources daily."}
                </p>
              </CardHeader>
              <CardContent>
                {warnings.map((warning) => (
                  <p key={warning} className="mb-2 text-sm text-destructive">{warning}</p>
                ))}
                <p className="mb-2 text-xs font-medium text-muted-foreground">Last successful fetch</p>
                <dl className="flex flex-col gap-2.5">
                  {sources.map(({ label, source, boardToken }) => {
                    const checkedAt = lastFetches.find((row) => row.source === source && row.board_token === boardToken)?.checked_at;
                    return (
                      <div key={`${source}:${boardToken}`}>
                        <dt className="font-medium wrap-anywhere">
                          {label}
                          <span className="sr-only"> last successful fetch</span>
                        </dt>
                        <dd className="text-xs/5 text-muted-foreground">
                          {source !== "hacker-news" && <span className="block">{boardToken}</span>}
                          {checkedAt ? <time dateTime={checkedAt.toISOString()}>{dateFormat.format(checkedAt)} UTC</time> : "No successful fetch yet."}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </CardContent>
              <CardFooter className="block py-0">
                {sourceResults.length === 0 ? (
                  <p className="py-3 text-sm text-muted-foreground">No scouting runs yet.</p>
                ) : (
                  <details className="group/history">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-medium">
                      Recent source results
                      <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground group-open/history:rotate-180" />
                    </summary>
                    <section aria-label="Recent source results" aria-live="polite">
                      <ol role="list" className="divide-y border-t">
                        {sourceResults.map((run) => (
                          <li key={run.id} className="flex flex-col gap-1 py-2.5 wrap-anywhere">
                            <div className="text-xs/5 text-muted-foreground">
                              <p>
                                {sourceLabels[run.source]}
                                {run.source !== "hacker-news" && ` · ${run.board_token}`}
                                {run.trigger && ` · ${run.trigger === "scheduled" ? "Scheduled" : "Manual"}`}
                              </p>
                              <time dateTime={run.requested_at.toISOString()}>{dateFormat.format(run.requested_at)} UTC</time>
                            </div>
                            <p className={cn(run.status === "failed" && "text-destructive")}>{sourceOutcome(run)}</p>
                          </li>
                        ))}
                      </ol>
                    </section>
                  </details>
                )}
              </CardFooter>
            </Card>
            <RefreshRuns active={activeRun} awaitingReassessment={awaitingReassessment}
              cooldownUntil={cooldownUntil?.getTime()} />
          </aside>
        </div>
      </Dashboard>

      {detail && (
        <Drawer
          key={detail.id}
          closeUrl={opportunityUrl(activeView.value, sponsorshipOnly)}
          returnFocusId={opportunityLinkId(detail.id)}
          fallbackFocusId={activeViewLinkId}
          footer={
            <DecisionFeedback
              action={review.bind(null, detail.id)}
              decision={detail.decision}
              message={detail.decision && <Badge>{reviewDecisions[detail.decision].label}</Badge>}
            >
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
            </DecisionFeedback>
          }
          title={detail.title}
          subtitle={detail.location ? `${detail.company_name} · ${detail.location}` : detail.company_name}
        >
          <div className="flex flex-wrap gap-1.5">
            <AssessmentBadge screenedOut={detail.decision === null && isScreenedOut(criteriaResults)} rating={detailAssessment?.rating} />
            <AvailabilityBadge availability={detail.availability} />
          </div>
          <div className="my-5 flex flex-wrap gap-x-5 gap-y-2 text-primary underline underline-offset-4">
            {detail.source !== "hacker-news" && (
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
          {sponsorshipQuote && (
            <section className="mt-6 border-t pt-4" aria-labelledby="sponsorship-title">
              <h3 id="sponsorship-title" className="text-base font-semibold">Visa sponsorship</h3>
              <blockquote className="mt-2 border-s-2 ps-3 text-sm text-muted-foreground wrap-anywhere">{sponsorshipQuote}</blockquote>
            </section>
          )}
          {detailAssessment && <FitEvidence assessment={detailAssessment} />}
          <section className="mt-6 border-t pt-4" aria-labelledby="description-title">
            <h3 id="description-title" className="text-base font-semibold">Job description</h3>
            {detail.description_html
              ? <div className={cn(descriptionStyles.body, "overflow-x-auto")} dangerouslySetInnerHTML={{ __html: detail.description_html }} />
              : <p className="mt-2 text-muted-foreground">No description provided.</p>}
          </section>
          <CriteriaEvidence results={criteriaResults} facts={detailAssessment?.facts ?? []} />
        </Drawer>
      )}
    </>
  );
}
