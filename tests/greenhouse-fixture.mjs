import { createServer } from "node:http";

const states = new Set(["updated", "failure", "incomplete", "closed", "reopened", "stale"]);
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

    const listings = ["closed", "incomplete", "stale"].includes(state) ? [] : jobs.map((job) => (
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
