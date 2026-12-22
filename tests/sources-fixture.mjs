import { createServer } from "node:http";

const states = new Set(["updated", "failure", "incomplete", "closed", "reopened", "stale", "screening"]);
let state = "initial";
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

createServer((request, response) => {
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
    response.end("{}");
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

    const listings = ["closed", "incomplete", "stale"].includes(state) ? [] : state === "screening" ? screeningJobs : jobs.map((job) => (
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
