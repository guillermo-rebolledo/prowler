import { createServer } from "node:http";

let failJobs = false;
createServer((request, response) => {
  response.setHeader("Content-Type", "application/json");

  if (request.url === "/failure" && request.method === "POST") {
    failJobs = true;
    response.end("{}");
    return;
  }

  if (request.url === "/v1/boards/fixture") {
    response.end(JSON.stringify({ name: "Fixture Studio" }));
    return;
  }

  if (request.url === "/v1/boards/fixture/jobs?content=true") {
    if (failJobs) {
      response.writeHead(404).end("{}");
      return;
    }

    response.end(JSON.stringify({
      jobs: [{
        id: 401,
        title: "Product Engineer",
        location: { name: "Mexico City" },
        absolute_url: "https://job-boards.greenhouse.io/fixture/jobs/401",
        content: "&lt;p&gt;Build accessible tools for designers.&lt;/p&gt;",
        updated_at: "2026-01-07T10:00:00Z",
      }],
    }));
    return;
  }

  response.end("{}");
}).listen(3147, "127.0.0.1");
