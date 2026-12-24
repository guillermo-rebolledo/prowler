import { ChevronRight, FileUser, Upload } from "lucide-react";
import styles from "./evidence.module.css";
import { connection } from "next/server";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { listProfileFacts, type ProfileFact } from "../../lib/db";
import { fetchRepositories, githubLogin, repositoryLabel } from "../../lib/github";
import { profileUploadLimitKilobytes } from "../../lib/profile";
import { Dashboard } from "../dashboard";
import { addRepositories, importLinkedin, importResume } from "./actions";
import { FactEditor, FactForm, ProfileApproval } from "./fact-editor";
import { ImportForm } from "./import-form";

const sourceLabels = {
  resume: "Résumé",
  linkedin: "LinkedIn export",
  github: "GitHub",
};

function Facts({ label, facts }: { label: string; facts: ProfileFact[] }) {
  return (
    <section aria-label={label}>
      <Card className="gap-0 p-0">
        <CardHeader className="border-b bg-muted/50 py-3">
          <CardTitle><h2 className="font-semibold">{label}</h2></CardTitle>
        </CardHeader>
        <ul role="list" className="divide-y">
          {facts.map((item) => (
            <li key={item.id} className="p-4">
              <FactForm id={item.id} fact={item.fact} status={item.status}>
                <details className={`${styles.evidence} text-sm text-muted-foreground wrap-anywhere`}>
                  <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 hover:text-foreground pointer-coarse:min-h-11">
                    <ChevronRight aria-hidden className="size-4" />
                    {sourceLabels[item.source]} · evidence
                  </summary>
                  {item.excerpt !== item.fact && (
                    <blockquote className="mt-2 border-s-2 ps-3 whitespace-pre-wrap">{item.excerpt}</blockquote>
                  )}
                  <p className="mt-1">{item.source_reference}</p>
                </details>
              </FactForm>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

export default async function Profile({ searchParams }: PageProps<"/profile">) {
  await connection();
  const { github } = await searchParams;
  const owner = githubLogin(github);
  const invalidLogin = github !== undefined && !owner;
  const [facts, repositories] = await Promise.all([
    listProfileFacts(),
    owner ? fetchRepositories(owner) : undefined,
  ]);
  const drafts = facts.filter(({ status }) => status === "draft");
  const saved = facts.filter(({ status }) => status === "saved");
  const approved = facts.filter(({ status }) => status === "approved");

  return (
    <Dashboard
      title="Candidate Profile"
      intro="Review and approve the facts Prowler uses to assess your fit for a role."
    >
      <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(0,1fr)_18rem] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {facts.length > 0 && (
            <section aria-label="Approval">
              <Alert role="group" aria-label="Profile approval">
                <AlertTitle>Profile approval</AlertTitle>
                <ProfileApproval
                  message={approved.length === 0
                    ? "No facts are approved, so matching stays paused."
                    : `${approved.length} approved ${approved.length === 1 ? "fact is" : "facts are"} eligible for matching.`}
                >
                  {(drafts.length > 0 || saved.length > 0) && (
                    <p className="text-muted-foreground">
                      {drafts.length > 0 && `${drafts.length} imported ${drafts.length === 1 ? "draft" : "drafts"}. `}
                      {saved.length > 0 && `${saved.length} saved ${saved.length === 1 ? "fact awaits" : "facts await"} approval. `}
                      Review the evidence, save any edits, and remove contact details before approving.
                    </p>
                )}
              </ProfileApproval>
            </Alert>
            </section>
          )}

          {facts.length === 0 ? (
            <Card>
              <Empty className="min-h-36 md:min-h-52">
                <EmptyMedia variant="icon"><FileUser aria-hidden /></EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle>No profile facts yet.</EmptyTitle>
                  <EmptyDescription>
                    <a href="#import-title" className="font-medium text-primary">Import your background</a> to add facts for review.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </Card>
          ) : (
            <FactEditor>
              {drafts.length > 0 && <Facts label="Draft facts" facts={drafts} />}
              {saved.length > 0 && <Facts label="Saved facts" facts={saved} />}
              {approved.length > 0 && <Facts label="Approved facts" facts={approved} />}
            </FactEditor>
          )}
        </div>

        <aside aria-labelledby="import-title" className="min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 id="import-title" tabIndex={-1} className="flex items-center gap-2">
                  <Upload aria-hidden className="size-4 text-primary" />Import sources
                </h2>
              </CardTitle>
              <CardDescription>Prowler keeps the extracted facts and excerpts. Imported files are discarded.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <ImportForm action={importResume} submit="Import résumé" feedbackId="resume-feedback">
                <Field>
                  <FieldLabel htmlFor="resume">Résumé (PDF, plain text, or Markdown)</FieldLabel>
                  <Input
                    id="resume"
                    name="resume"
                    type="file"
                    accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
                    aria-describedby="resume-help resume-feedback"
                  />
                  <FieldDescription id="resume-help">
                    Up to {profileUploadLimitKilobytes} KB. PDFs need selectable text. Lines containing only contact details are skipped.
                  </FieldDescription>
                </Field>
              </ImportForm>

              <div className="border-t pt-4">
                <ImportForm action={importLinkedin} submit="Import LinkedIn export" feedbackId="linkedin-feedback">
                  <Field>
                    <FieldLabel htmlFor="linkedin">LinkedIn export (CSV files)</FieldLabel>
                    <Input id="linkedin" name="export" type="file" accept=".csv,text/csv" multiple aria-describedby="linkedin-feedback" />
                  </Field>
                </ImportForm>
              </div>

              <div className="border-t pt-4">
                <form>
                  <FieldGroup className="items-start gap-2">
                    <Field data-invalid={invalidLogin || undefined}>
                      <FieldLabel htmlFor="github">GitHub username</FieldLabel>
                      <Input
                        id="github"
                        name="github"
                        type="text"
                        defaultValue={owner ?? ""}
                        autoComplete="off"
                        aria-invalid={invalidLogin || undefined}
                        aria-describedby={invalidLogin ? "github-login-error" : undefined}
                      />
                      {invalidLogin && <FieldError id="github-login-error">That GitHub username is not valid.</FieldError>}
                    </Field>
                    <Button type="submit" variant="outline">Find repositories</Button>
                  </FieldGroup>
                </form>

                {repositories && ("failure" in repositories ? (
                  <Alert className="mt-3" variant="destructive">
                    <AlertDescription>{repositories.failure}</AlertDescription>
                  </Alert>
                ) : repositories.repositories.length === 0 ? (
                  <p className="mt-3 text-muted-foreground">No public repositories found for {owner}.</p>
                ) : (
                  <div className="mt-3">
                    <ImportForm action={addRepositories} submit="Add selected repositories" feedbackId="repository-feedback">
                      <input type="hidden" name="login" value={owner ?? ""} />
                      <FieldSet aria-describedby="repository-feedback">
                        <FieldLegend variant="label">Public repositories you own, forks aside</FieldLegend>
                        <FieldGroup className="gap-2">
                          {repositories.repositories.map((repository) => (
                            <Field key={repository.name} orientation="horizontal">
                              <FieldLabel className="items-start wrap-anywhere">
                                <input
                                  type="checkbox"
                                  name="repository"
                                  value={repository.name}
                                  className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                />
                                {repositoryLabel(repository)}
                              </FieldLabel>
                            </Field>
                          ))}
                        </FieldGroup>
                      </FieldSet>
                    </ImportForm>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </Dashboard>
  );
}
