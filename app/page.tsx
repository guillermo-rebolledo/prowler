import Link from "next/link";
import { connection } from "next/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { getOpportunity, getPreferences, listOpportunities, listRuns, type ReviewDecision, type ScoutingRun } from "../lib/db";
import { configuredBoard } from "../lib/greenhouse";
import { criterionLabels } from "../lib/preferences";
import { isScreenedOut, screen, type CriterionResult } from "../lib/screening";
import { review, scoutNow } from "./actions";
import { Dashboard } from "./dashboard";
import { Drawer } from "./drawer";
import { RefreshRuns } from "./refresh-runs";
import { ScoutButton } from "./scout-button";
import descriptionStyles from "./job-description.module.css";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const views = [
  { value: null, decision: null, label: "Awaiting assessment", href: "/", empty: "No opportunities awaiting assessment." },
  { value: "saved", decision: "saved", label: "Saved", href: "/?view=saved", empty: "No saved opportunities yet." },
  { value: "later", decision: "later", label: "Later Queue", href: "/?view=later", empty: "No opportunities to review later." },
  { value: "screened", decision: null, label: "Screened out", href: "/?view=screened", empty: "No opportunities conflict with your required criteria." },
] as const;

const reviewDecisions = {
  saved: { label: "Saved", action: "Save opportunity" },
  later: { label: "Review later", action: "Review later" },
  dismissed: { label: "Dismissed", action: "Dismiss" },
} satisfies Record<ReviewDecision, { label: string; action: string }>;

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

function AssessmentBadge({ screenedOut }: { screenedOut: boolean }) {
  return screenedOut
    ? <Badge variant="destructive">Screened out</Badge>
    : <Badge variant="secondary">Assessment pending</Badge>;
}

function CriteriaEvidence({ results }: { results: CriterionResult[] }) {
  if (results.length === 0) return null;

  return (
    <section className="mt-6 border-t pt-4" aria-labelledby="criteria-title">
      <h3 id="criteria-title" className="text-base font-semibold">Search Preferences</h3>
      <ul role="list" className="mt-2 divide-y">
        {results.map(({ criterion, importance, verdict, evidence }) => (
          <li key={criterion} className="flex flex-col gap-1 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{criterionLabels[criterion]}</span>
              <span className="text-sm text-muted-foreground">{importance === "required" ? "Required" : "Preferred"}</span>
              <Badge variant={verdictBadges[verdict].variant}>{verdictBadges[verdict].label}</Badge>
            </div>
            {evidence.length === 0
              ? <p className="text-sm text-muted-foreground">The posting has no clear evidence.</p>
              : evidence.map((quote) => (
                <blockquote key={quote} className="border-s-2 ps-3 text-sm text-muted-foreground wrap-anywhere">{quote}</blockquote>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function runOutcome(run: ScoutingRun) {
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
  const board = configuredBoard();

  // A terminal run must be followed by reads that can see its committed posting changes.
  const runs = await listRuns();
  const [listed, detail, preferences] = await Promise.all([
    listOpportunities(activeView.decision),
    selected.success ? getOpportunity(selected.data) : undefined,
    getPreferences(),
  ]);
  // Screening on read keeps unreviewed Opportunities current as postings and preferences change.
  // ponytail: rereads every unreviewed description per render. Store results if boards grow to thousands of postings.
  const opportunities = activeView.decision === null
    ? listed.filter((item) => isScreenedOut(screen(item, preferences)) === (activeView.value === "screened"))
    : listed;
  const criteriaResults = detail ? screen(detail, preferences) : [];

  const activeRun = runs.some((run) => run.status === "queued" || run.status === "running");

  return (
    <>
      <Dashboard title="Opportunities" intro="Scout Greenhouse and review opportunities at your own pace.">
        <section aria-label="Opportunities" className="min-w-0">
          <nav className="flex flex-wrap gap-x-4 border-b" aria-label="Opportunity views">
            {views.map(({ href, label }) => {
              const active = href === activeView.href;
              return (
                <Link
                  key={href}
                  href={href}
                  id={active ? activeViewLinkId : undefined}
                  aria-current={active ? "page" : undefined}
                  className="rounded-none border-b-2 border-transparent px-1 py-2 text-sm font-semibold text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {opportunities.length === 0 ? (
            <Empty className="mt-4 border">
              <EmptyDescription>{activeView.empty}</EmptyDescription>
            </Empty>
          ) : (
            <ul role="list" className="divide-y border-b">
              {opportunities.map((item) => (
                <li key={item.id} className="grid gap-x-3 gap-y-1 py-4 min-[32rem]:grid-cols-[minmax(0,1fr)_auto] min-[32rem]:items-baseline">
                  <h2 className="text-lg font-semibold wrap-anywhere">
                    <Link
                      id={opportunityLinkId(item.id)}
                      className="underline-offset-4 hover:text-primary hover:underline"
                      href={{ pathname: "/", query: { view: activeView.value ?? undefined, opportunity: item.id } }}
                      scroll={false}
                    >
                      {item.title}
                    </Link>
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {activeView.decision === null && <AssessmentBadge screenedOut={activeView.value === "screened"} />}
                    {(activeView.decision !== null || item.availability !== "open") && (
                      <AvailabilityBadge availability={item.availability} />
                    )}
                  </div>
                  <p className="col-span-full text-sm text-muted-foreground wrap-anywhere">
                    {item.company_name}{item.location && ` · ${item.location}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside aria-labelledby="scouting-title" className="min-w-0">
          <Card>
            <CardHeader>
              <CardTitle><h2 id="scouting-title">Scouting</h2></CardTitle>
              <CardDescription className="wrap-anywhere">
                {board ? `Greenhouse · ${board.token}` : "Configure a Greenhouse board to begin."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <form action={scoutNow}><ScoutButton disabled={!board || activeRun} /></form>
              <section aria-labelledby="runs-title">
                <h3 id="runs-title" className="font-semibold">Recent runs</h3>
                <div aria-live="polite">
                  {runs.length === 0 ? (
                    <p className="mt-2 text-muted-foreground">No scouting runs yet.</p>
                  ) : (
                    <ol role="list" className="mt-2 divide-y border-t">
                      {runs.map((run) => (
                        <li key={run.id} className="flex flex-col gap-1 py-2 wrap-anywhere">
                          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
                            <span>Greenhouse · {run.board_token}</span>
                            <time dateTime={run.requested_at.toISOString()}>{dateFormat.format(run.requested_at)} UTC</time>
                          </div>
                          <p className={cn(run.status === "failed" && "text-destructive")}>{runOutcome(run)}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>
              {activeRun && <RefreshRuns />}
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
          title={detail.title}
          subtitle={detail.location ? `${detail.company_name} · ${detail.location}` : detail.company_name}
        >
          <div className="flex flex-wrap gap-1.5">
            <AssessmentBadge screenedOut={detail.decision === null && isScreenedOut(criteriaResults)} />
            <AvailabilityBadge availability={detail.availability} />
          </div>
          <div className="my-5 flex flex-wrap gap-x-5 gap-y-2 text-primary underline underline-offset-4">
            <a href={detail.source_url} target="_blank" rel="noreferrer">Original listing</a>
            {detail.company_website && (
              <a href={detail.company_website} target="_blank" rel="noreferrer">Company website</a>
            )}
          </div>
          <div role="status" className="mb-2 empty:mb-0">
            {detail.decision && <Badge>{reviewDecisions[detail.decision].label}</Badge>}
          </div>
          <form className="flex flex-wrap gap-2" action={review.bind(null, detail.id)}>
            {Object.entries(reviewDecisions).map(([decision, { action }]) => (
              <Button
                key={decision}
                type="submit"
                name="decision"
                value={decision}
                variant={decision === "saved" ? "default" : "outline"}
              >
                {action}
              </Button>
            ))}
          </form>
          <CriteriaEvidence results={criteriaResults} />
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
