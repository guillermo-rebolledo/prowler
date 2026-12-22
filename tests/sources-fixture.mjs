import { createServer } from "node:http";

const states = new Set(["updated", "failure", "incomplete", "closed", "reopened", "stale", "screening"]);
for (const state of ["matching", "matching-updated", "matching-rate-limited", "matching-budget-limited"]) states.add(state);
let state = "initial";
let matchingCalls = [];
const evidence = "Build observability dashboards for distributed systems.";
let heldBoardResponse;

const jobs = ["Product Engineer", "Design Engineer", "Platform Engineer"].map((title, index) => ({
  id: 401 + index,
  title,
  location: { name: "Mexico City" },
  absolute_url: `https://job-boards.greenhouse.io/fixture/jobs/${401 + index}`,
  content: "&lt;p&gt;Build accessible tools for designers.&lt;/p&gt;",
  updated_at: "2026-01-07T10:00:00Z",
}));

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
    if (state === "failure") {
      response.writeHead(404).end("{}");
      return;
    }

    const listings = ["closed", "incomplete", "stale"].includes(state) ? [] : state === "screening" ? screeningJobs : state.startsWith("matching") ? matchingJobs() : jobs.map((job) => (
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
