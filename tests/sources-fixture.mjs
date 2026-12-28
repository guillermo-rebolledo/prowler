import { createServer } from "node:http";

const states = new Set(["updated", "failure", "incomplete", "closed", "reopened", "stale", "screening"]);
for (const state of ["matching", "matching-updated", "matching-rate-limited", "matching-budget-limited"]) states.add(state);
for (const state of ["hn-first", "hn-second", "hn-both", "hn-edited"]) states.add(state);
for (const state of ["employer-boards", "employer-boards-updated"]) states.add(state);
let state = "initial";
let matchingCalls = [];
const evidence = "Build observability dashboards for distributed systems.";
let heldBoardResponse;
let greenhouseAttempts = [];
let hackerNewsFetches = 0;

const jobs = ["Product Engineer", "Design Engineer", "Platform Engineer"].map((title, index) => ({
  id: 401 + index,
  title,
  location: { name: "Mexico City" },
  absolute_url: `https://job-boards.greenhouse.io/fixture/jobs/${401 + index}`,
  content: "&lt;p&gt;Build accessible tools for designers.&lt;/p&gt;",
  updated_at: "2026-01-07T10:00:00Z",
}));

const employerJobs = ["Systems Engineer", "Release Engineer", "Systems Engineer"].map((title, index) => ({
  ...jobs[index],
  id: 711 + index,
  title,
  absolute_url: `https://job-boards.greenhouse.io/fixture/jobs/${711 + index}`,
  content: `<p>Employer ${["systems", "release", "other systems"][index]} description.</p>`,
}));

const hiringComments = {
  7011: `Fixture Studio | Hacker News Systems Engineer | Remote<p>Build systems from the HN description.
    <p>Apply at <a href="https://boards.greenhouse.io/fixture/jobs/711?gh_src=hn#app">Greenhouse</a>.
    <p>See all openings on our <a href="https://fixture.example/careers">careers page</a>.
    <p>Security Engineer<p>Email jobs@fixture.example to apply.`,
  7012: `Fixture Studio | Release Engineer | Remote<p><a href="https://job-boards.greenhouse.io/fixture/jobs/712">Apply here</a>.`,
  7013: `Fixture Studio | Systems Engineer | Remote<p>Apply by email to other@fixture.example.
    <p>For an unrelated role see <a href="https://job-boards.greenhouse.io/fixture/jobs/713">Systems Engineer listing</a>.`,
  7014: "Fixture Studio | Data Engineer | Remote<p>We are designing our next product.",
  7015: "Fixture Studio | Support Engineer | Remote<p>Apply by email to jobs@fixture.example.",
  7016: "Staffing Agency | QA Engineer | Remote<p>Our client is hiring. Email jobs@fixture.example to apply.",
  7017: "We're Fixture Research, and we're hiring a Staff Researcher.<p>Email research@fixture.example to apply.",
  7018: "Fixture Research | Frontend Engineer, Backend Engineer | Remote<p>Frontend Engineer: Build the web app.<p>Backend Engineer: Build the API.<p>Email jobs@fixture.example to apply.",
  7020: `Fixture Studio | Cloud Engineer
    <p>Apply at <a href="https://job-boards.greenhouse.io/fixture/jobs/711">this listing</a>
    or <a href="https://job-boards.greenhouse.io/fixture/jobs/713">this listing</a>.`,
  7019: `Fixture Studio | Design Engineer, Design Engineer | Remote
    <p>Design Engineer: <a href="https://job-boards.greenhouse.io/fixture/jobs/715">Apply here</a> to design mobile screens.
    <p>Design Engineer: <a href="https://job-boards.greenhouse.io/fixture/jobs/716">Apply here</a> to design enterprise workflows.`,
  7021: `Lever Startup | Hacker News Startup Engineer | Remote<p>Apply at <a href="https://jobs.lever.co/first/c3b5782b-32dd-424a-8bfe-ff1e4861de1a/apply?lever-source=hn">Lever</a>.`,
};

const screeningJobs = [
  { title: "Senior Product Engineer", location: "Remote", content: "<p>This is a US-only remote role.</p>" },
  { title: "Senior Platform Engineer", location: "Remote", content: "<p>Work remotely on our data platform.</p>" },
  { title: "Junior Product Engineer", location: "Remote - Mexico", content: "<p>Salary range: $60,000 - $80,000 USD per year.</p>" },
].map(({ title, location, content }, index) => ({
  ...jobs[0],
  id: 501 + index,
  title,
  location: { name: location },
  absolute_url: `https://job-boards.greenhouse.io/fixture/jobs/${501 + index}`,
  content,
}));

function matchingJobs() {
  const titles = ["Alpha", "Beta", "Excluded", "Zeta"];
  if (state.endsWith("-limited")) titles.push("Gamma", "Omega");
  return titles.map((name, index) => ({
    ...jobs[0],
    id: 601 + index,
    title: `${name} Engineer`,
    location: { name: name === "Excluded" ? "Remote - US" : "Remote - Mexico" },
    content: `<p>${evidence}</p><p>Compensation is discussed during interviews.</p>${
      name === "Zeta" && state !== "matching" ? "<p>Own incident response.</p>" : ""
    }`,
    absolute_url: `https://job-boards.greenhouse.io/fixture/jobs/${601 + index}`,
  }));
}

const repositories = [
  {
    name: "prowler",
    html_url: "https://github.com/fixture-user/prowler",
    description: "Private job scouting for one job seeker.",
    language: "TypeScript",
    fork: false,
    private: false,
  },
  { name: "design-tokens", html_url: "https://github.com/fixture-user/design-tokens", description: null, language: "CSS", fork: false, private: false },
  { name: "borrowed", html_url: "https://github.com/fixture-user/borrowed", description: "A fork.", language: "Go", fork: true, private: false },
];

createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json");
  const requestedState = request.url?.slice(1);
  if (request.url?.startsWith("/api/v3/") && request.headers.authorization === "Bearer fixture-queue-token") {
    response.writeHead(204).end();
    return;
  }
  if (request.method === "POST" && request.url === "/scouting-rate-limit") {
    state = "rate-limit";
    greenhouseAttempts = [];
    hackerNewsFetches = 0;
    response.end("{}");
    return;
  }
  if (request.url === "/scouting-attempts") {
    response.end(JSON.stringify({ greenhouseAttempts, hackerNewsFetches }));
    return;
  }
  if (request.url === "/held") {
    response.writeHead(heldBoardResponse ? 200 : 425).end("{}");
    return;
  }
  if (request.method === "POST" && request.url === "/release") {
    heldBoardResponse?.end(JSON.stringify({ name: "Fixture Studio" }));
    heldBoardResponse = undefined;
    response.end("{}");
    return;
  }
  if (request.method === "POST" && states.has(requestedState)) {
    state = requestedState;
    if (state === "matching") matchingCalls = [];
    response.end("{}");
    return;
  }

  const lever = /^\/v0\/postings\/(first|second)\?mode=json&limit=100&skip=0$/.exec(request.url);
  if (lever) {
    const slug = lever[1];
    const first = slug === "first";
    const active = state === "employer-boards" || (!first && state === "employer-boards-updated");
    response.end(JSON.stringify(active ? [{
      id: "engineer",
      text: first ? "Startup Product Engineer" : "Startup Design Engineer",
      hostedUrl: `https://jobs.lever.co/${slug}/c3b5782b-32dd-424a-8bfe-ff1e4861de1a`,
      categories: { location: "Remote - Mexico" },
      description: "<p>Own the product from discovery to launch.</p>",
      lists: [{
        text: "Benefits",
        content: first ? "<li>We offer visa sponsorship.</li>" : "<li>Visa sponsorship is not available.</li>",
      }],
    }] : []));
    return;
  }
  if (request.url === "/posting-api/job-board/third") {
    if (state === "employer-boards-updated") {
      response.writeHead(404).end("{}");
      return;
    }
    response.end(JSON.stringify({ jobs: state === "employer-boards" ? [{
      title: "Startup Infrastructure Engineer",
      location: "Remote - Mexico",
      jobUrl: "https://jobs.ashbyhq.com/third/infrastructure",
      descriptionHtml: "<p>Build developer infrastructure.</p><script>alert('remove')</script>",
      isListed: true,
    }, {
      title: "Unlisted Startup Engineer",
      location: "Remote - Mexico",
      jobUrl: "https://jobs.ashbyhq.com/third/unlisted",
      descriptionHtml: "<p>Visa sponsorship is available.</p>",
      isListed: false,
    }] : [] }));
    return;
  }

  if (request.url === "/v0/user/whoishiring.json") {
    hackerNewsFetches++;
    if (state === "hn-second") {
      response.writeHead(404).end("{}");
      return;
    }
    response.end(JSON.stringify({ submitted: [7001, 7002] }));
    return;
  }

  const hnId = Number(/^\/v0\/item\/(\d+)\.json$/.exec(request.url)?.[1]);
  if (hnId) {
    const items = {
      7001: { title: "Ask HN: Who is hiring? (December 2026)", kids: ["hn-both", "hn-edited"].includes(state) ? [7011, 7012, 7013, 7014, 7016, 7017, 7018, 7019, 7020]
        : state === "hn-first" ? [7011, 7014, 7016] : state === "employer-boards" ? [7021] : [] },
      7002: { title: "Ask HN: Who wants to be hired? (December 2026)", kids: [7015] },
    };
    const story = items[hnId];
    const comment = hnId === 7017 && state === "hn-edited"
      ? hiringComments[hnId].replace("Staff Researcher", "Principal Researcher") : hiringComments[hnId];
    response.end(JSON.stringify(story ? { id: hnId, type: "story", by: "whoishiring", ...story }
      : comment ? { id: hnId, type: "comment", parent: hnId === 7015 ? 7011 : 7001, text: comment, kids: hnId === 7011 ? [7015] : [] }
        : null));
    return;
  }

  if (request.url === "/matching-calls") {
    response.end(JSON.stringify(matchingCalls));
    return;
  }

  if (request.method === "POST" && request.url === "/v1/responses") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    const input = JSON.parse(payload.input);
    if (!state.startsWith("matching") || !matchingJobs().some(({ title }) => title === input.posting.title)) {
      response.writeHead(422).end("{}");
      return;
    }

    matchingCalls.push(input);
    if (state === "matching-rate-limited" && /^(?:Gamma|Omega)/.test(input.posting.title)) {
      response.writeHead(429, { "Retry-After": "360" }).end("{}");
      return;
    }

    const rating = input.posting.title.startsWith("Zeta") ? "strong"
      : input.posting.title.startsWith("Beta") ? "low" : "possible";
    response.end(JSON.stringify({
      status: "completed",
      usage: { input_tokens: 800, output_tokens: 200 },
      output: [{ type: "message", content: [{
        type: "output_text",
        text: JSON.stringify({
          rating,
          reasons: [{
            reason: "Your observability experience aligns with the work.",
            postingQuote: evidence,
            profileFact: input.profile[0] ?? null,
          }],
          facts: [{
            criterion: "compensation",
            fact: "Salary is discussed at the interview.",
            postingQuote: "Compensation is discussed during interviews.",
          }],
        }),
      }] }],
    }));
    return;
  }

  if (request.url?.startsWith("/users/")) {
    const owner = request.url.slice("/users/".length).split("/")[0];
    if (owner !== "fixture-user") {
      response.writeHead(404).end(JSON.stringify({ message: "Not Found" }));
      return;
    }
    response.end(JSON.stringify(repositories));
    return;
  }

  if (request.url === "/v1/boards/fixture") {
    if (state === "stale") {
      heldBoardResponse = response;
      return;
    }
    response.end(JSON.stringify({ name: "Fixture Studio" }));
    return;
  }

  if (request.url === "/v1/boards/fixture/jobs?content=true") {
    if (state === "rate-limit") {
      const attempts = greenhouseAttempts.push(Date.now());
      if (attempts === 1) {
        response.writeHead(429, { "Retry-After": "5" }).end("{}");
        return;
      }
      if (attempts === 2) {
        response.writeHead(503).end("{}");
        return;
      }
    }
    if (state === "failure" || state === "hn-first") {
      response.writeHead(404).end("{}");
      return;
    }

    const listings = state.startsWith("hn-") ? employerJobs : ["closed", "incomplete", "stale"].includes(state) ? [] : state === "screening" ? screeningJobs : state.startsWith("matching") ? matchingJobs() : jobs.map((job) => (
      state === "initial" ? job : {
        ...job,
        title: `Senior ${job.title}`,
        updated_at: "2026-01-08T10:00:00Z",
      }
    ));
    response.end(JSON.stringify({ jobs: listings, meta: { total: state === "incomplete" ? jobs.length : listings.length } }));
    return;
  }

  response.end("{}");
}).listen(3147, "127.0.0.1");
