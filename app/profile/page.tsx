import { connection } from "next/server";
import { listProfileFacts, type ProfileFact } from "../../lib/db";
import { fetchRepositories, githubLogin, repositoryLabel } from "../../lib/github";
import { addRepositories, approve, importLinkedin, importResume, removeFact, saveFact } from "./actions";
import { FactEditor } from "./fact-editor";
import { ImportForm } from "./import-form";

const sourceLabels = {
  resume: "Résumé",
  linkedin: "LinkedIn export",
  github: "GitHub",
};

function Facts({ label, facts }: { label: string; facts: ProfileFact[] }) {
  return (
    <section className="facts" aria-label={label}>
      <h2>{label}</h2>
      <ul className="fact-list">
        {facts.map((item) => (
          <li key={item.id}>
            <form className="fact" action={saveFact.bind(null, item.id)}>
              <textarea
                name="fact"
                rows={2}
                maxLength={300}
                defaultValue={item.fact}
                aria-label={item.fact}
                data-fact-id={item.id}
                data-fact-status={item.status}
              />
              <div className="fact-actions">
                <button className="secondary">Save fact</button>
                <button className="secondary" formAction={removeFact.bind(null, item.id)}>Remove fact</button>
              </div>
            </form>
            <details>
              <summary>{sourceLabels[item.source]} · evidence</summary>
              {item.excerpt !== item.fact && <blockquote>{item.excerpt}</blockquote>}
              <p className="muted">{item.source_reference}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function Profile({ searchParams }: PageProps<"/profile">) {
  await connection();
  const owner = githubLogin((await searchParams).github);
  const [facts, repositories] = await Promise.all([
    listProfileFacts(),
    owner ? fetchRepositories(owner) : undefined,
  ]);
  const drafts = facts.filter(({ status }) => status === "draft");
  const saved = facts.filter(({ status }) => status === "saved");
  const approved = facts.filter(({ status }) => status === "approved");

  return (
    <main className="wrap dashboard">
      <h1 className="page-title">Candidate Profile</h1>
      <p className="intro">
        Import your background, check the evidence behind every fact, then approve the profile.
        Prowler keeps the facts and their excerpts, never the files you import.
      </p>

      <div className="columns">
        <div>
          <section className="approval" aria-label="Approval">
            <p role="status">
              {approved.length === 0
                ? "No facts are approved, so matching stays paused."
                : `${approved.length} approved ${approved.length === 1 ? "fact is" : "facts are"} eligible for matching.`}
            </p>
            {(drafts.length > 0 || saved.length > 0) && (
              <form action={approve}>
                <p className="muted">
                  {drafts.length > 0 && `${drafts.length} unsaved ${drafts.length === 1 ? "draft" : "drafts"}. `}
                  {saved.length > 0 && `${saved.length} saved ${saved.length === 1 ? "fact awaits" : "facts await"} approval. `}
                  Check facts and remove any contact details before approving.
                </p>
                <button>Approve profile</button>
              </form>
            )}
          </section>

          {facts.length === 0 ? <p className="empty">No profile facts yet.</p> : (
            <FactEditor>
              {drafts.length > 0 && <Facts label="Draft facts" facts={drafts} />}
              {saved.length > 0 && <Facts label="Saved facts" facts={saved} />}
              {approved.length > 0 && <Facts label="Approved facts" facts={approved} />}
            </FactEditor>
          )}
        </div>

        <aside className="scouting" aria-labelledby="import-title">
          <h2 id="import-title">Import</h2>
          <ImportForm action={importResume} submit="Import résumé">
            <label htmlFor="resume">Résumé (PDF, plain text, or Markdown)</label>
            <p className="muted" id="resume-help">Up to 512 KB. PDFs need selectable text. Lines containing only contact details are skipped.</p>
            <input
              id="resume"
              name="resume"
              type="file"
              accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
              aria-describedby="resume-help"
            />
          </ImportForm>

          <ImportForm action={importLinkedin} submit="Import LinkedIn export">
            <label htmlFor="linkedin">LinkedIn export (CSV files)</label>
            <input id="linkedin" name="export" type="file" accept=".csv,text/csv" multiple />
          </ImportForm>

          <form className="import">
            <label htmlFor="github">GitHub username</label>
            <input id="github" name="github" type="text" defaultValue={owner ?? ""} autoComplete="off" />
            <button>Find repositories</button>
          </form>

          {repositories && ("failure" in repositories ? (
            <p className="run-outcome run-failed">{repositories.failure}</p>
          ) : repositories.repositories.length === 0 ? (
            <p className="muted">No public repositories found for {owner}.</p>
          ) : (
            <ImportForm action={addRepositories} submit="Add selected repositories">
              <input type="hidden" name="login" value={owner ?? ""} />
              <fieldset className="repositories">
                <legend>Public repositories you own, forks aside</legend>
                {repositories.repositories.map((repository) => (
                  <label key={repository.name}>
                    <input type="checkbox" name="repository" value={repository.name} />
                    {repositoryLabel(repository)}
                  </label>
                ))}
              </fieldset>
            </ImportForm>
          ))}
        </aside>
      </div>
    </main>
  );
}
