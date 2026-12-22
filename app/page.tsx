import Link from "next/link";
import { connection } from "next/server";
import { z } from "zod";
import { getOpportunity, listOpportunities, listRuns, type ReviewDecision, type ScoutingRun } from "../lib/db";
import { configuredBoard } from "../lib/greenhouse";
import { review, scoutNow } from "./actions";
import { Drawer } from "./drawer";
import { RefreshRuns } from "./refresh-runs";
import { ScoutButton } from "./scout-button";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const views = [
  { value: null, label: "Awaiting assessment", href: "/", empty: "No opportunities awaiting assessment." },
  { value: "saved", label: "Saved", href: "/?view=saved", empty: "No saved opportunities yet." },
  { value: "later", label: "Later Queue", href: "/?view=later", empty: "No opportunities to review later." },
] as const;

const reviewDecisions = {
  saved: { label: "Saved", action: "Save opportunity" },
  later: { label: "Review later", action: "Review later" },
  dismissed: { label: "Dismissed", action: "Dismiss" },
} satisfies Record<ReviewDecision, { label: string; action: string }>;

const availabilityLabels = {
  open: "Open",
  closed: "Closed",
  needs_verification: "Needs verification",
};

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
  const [opportunities, detail] = await Promise.all([
    listOpportunities(activeView.value),
    selected.success ? getOpportunity(selected.data) : undefined,
  ]);

  const activeRun = runs.some((run) => run.status === "queued" || run.status === "running");

  return (
    <>
      <header className="masthead">
        <div className="wrap"><span className="wordmark">Prowler</span></div>
      </header>

      <main className="wrap dashboard">
        <h1 className="page-title">Opportunities</h1>
        <p className="intro">Scout Greenhouse and review opportunities at your own pace.</p>

        <div className="columns">
          <section aria-label="Opportunities">
            <nav className="tabs" aria-label="Opportunity views">
              {views.map(({ href, label }) => (
                <Link key={href} href={href} aria-current={href === activeView.href ? "page" : undefined}>
                  {label}
                </Link>
              ))}
            </nav>

            {opportunities.length === 0 ? (
              <p className="empty">{activeView.empty}</p>
            ) : (
              <ul className="postings">
                {opportunities.map((item) => (
                  <li key={item.id} className="posting">
                    <h2>
                      <Link
                        href={{ pathname: "/", query: { view: activeView.value ?? undefined, opportunity: item.id } }}
                        scroll={false}
                      >
                        {item.title}
                      </Link>
                    </h2>
                    <div className="badges">
                      {activeView.value === null && <span className="badge">Assessment pending</span>}
                      {(activeView.value !== null || item.availability !== "open") && (
                        <span className="badge availability" data-state={item.availability}>
                          {availabilityLabels[item.availability]}
                        </span>
                      )}
                    </div>
                    <p className="muted">{item.company_name}{item.location && ` · ${item.location}`}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="scouting" aria-labelledby="scouting-title">
            <h2 id="scouting-title">Scouting</h2>
            <p className="muted">{board ? `Greenhouse · ${board.token}` : "Configure a Greenhouse board to begin."}</p>
            <form action={scoutNow}><ScoutButton disabled={!board || activeRun} /></form>

            <h3>Recent runs</h3>
            <div aria-live="polite">
              {runs.length === 0 ? <p className="empty">No scouting runs yet.</p> : (
                <ol className="runs">
                  {runs.map((run) => (
                    <li key={run.id}>
                      <div className="run-heading">
                        <span>Greenhouse · {run.board_token}</span>
                        <time dateTime={run.requested_at.toISOString()}>{dateFormat.format(run.requested_at)} UTC</time>
                      </div>
                      <p className={run.status === "failed" ? "run-outcome run-failed" : "run-outcome"}>
                        {runOutcome(run)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {activeRun && <RefreshRuns />}
          </aside>
        </div>
      </main>

      {detail && (
        <Drawer closeUrl={activeView.href}>
          <div className="drawer-content">
            <div className="badges">
              <span className="badge">Assessment pending</span>
              <span className="badge availability" data-state={detail.availability}>
                {availabilityLabels[detail.availability]}
              </span>
            </div>
            <h2 id="opportunity-title">{detail.title}</h2>
            <p className="muted">{detail.company_name}{detail.location && ` · ${detail.location}`}</p>

            <div className="drawer-links">
              <a href={detail.source_url} target="_blank" rel="noreferrer">Original listing</a>
              {detail.company_website && (
                <a href={detail.company_website} target="_blank" rel="noreferrer">Company website</a>
              )}
            </div>

            <div role="status">
              {detail.decision && <span className="badge review-status">{reviewDecisions[detail.decision].label}</span>}
            </div>
            <form className="review-actions" action={review.bind(null, detail.id)}>
              {Object.entries(reviewDecisions).map(([decision, { action }]) => (
                <button key={decision} name="decision" value={decision} className={decision === "saved" ? undefined : "secondary"}>
                  {action}
                </button>
              ))}
            </form>

            <section className="description" aria-labelledby="description-title">
              <h3 id="description-title">Job description</h3>
              {detail.description_html
                ? <div dangerouslySetInnerHTML={{ __html: detail.description_html }} />
                : <p className="muted">No description provided.</p>}
            </section>
          </div>
        </Drawer>
      )}
    </>
  );
}
