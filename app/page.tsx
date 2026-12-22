import Link from "next/link";
import { connection } from "next/server";
import { z } from "zod";
import { getOpportunity, listOpportunities, listRuns, type ScoutingRun } from "../lib/db";
import { configuredBoard } from "../lib/greenhouse";
import { save, scoutNow } from "./actions";
import { Drawer } from "./drawer";
import { RefreshRuns } from "./refresh-runs";
import { ScoutButton } from "./scout-button";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function runOutcome(run: ScoutingRun) {
  switch (run.status) {
    case "succeeded":
      return `Succeeded · ${run.posting_count} ${run.posting_count === 1 ? "posting" : "postings"}`;
    case "failed":
      return `Failed · ${run.failure}`;
    case "running":
      return "Scouting…";
    case "queued":
      return "Queued";
  }
}

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection();
  const { view, opportunity } = await searchParams;
  const saved = view === "saved";
  const activeUrl = saved ? "/?view=saved" : "/";
  const selected = z.uuid().safeParse(opportunity);
  const board = configuredBoard();

  const [opportunities, runs, detail] = await Promise.all([
    listOpportunities(saved),
    listRuns(),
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
        <p className="intro">Discover open roles and save the ones you want to revisit.</p>

        <div className="columns">
          <section aria-label="Opportunities">
            <nav className="tabs" aria-label="Opportunity views">
              <Link href="/" aria-current={saved ? undefined : "page"}>Awaiting assessment</Link>
              <Link href="/?view=saved" aria-current={saved ? "page" : undefined}>Saved</Link>
            </nav>

            {opportunities.length === 0 ? (
              <p className="empty">
                {saved ? "No saved opportunities yet." : "No opportunities awaiting assessment."}
              </p>
            ) : (
              <ul className="postings">
                {opportunities.map((item) => (
                  <li key={item.id} className="posting">
                    <h2>
                      <Link
                        href={{ pathname: "/", query: { ...(saved ? { view: "saved" } : {}), opportunity: item.id } }}
                        scroll={false}
                      >
                        {item.title}
                      </Link>
                    </h2>
                    {saved ? null : <span className="badge">Assessment pending</span>}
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
        <Drawer closeUrl={activeUrl}>
          <div className="drawer-content">
            <span className="badge">Assessment pending</span>
            <h2 id="opportunity-title">{detail.title}</h2>
            <p className="muted">{detail.company_name}{detail.location && ` · ${detail.location}`}</p>

            <div className="drawer-links">
              <a href={detail.source_url} target="_blank" rel="noreferrer">Original listing</a>
              {detail.company_website && (
                <a href={detail.company_website} target="_blank" rel="noreferrer">Company website</a>
              )}
            </div>

            <div aria-live="polite">
              {detail.saved ? <span className="badge">Saved</span> : (
                <form action={save.bind(null, detail.id)}><button>Save opportunity</button></form>
              )}
            </div>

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
