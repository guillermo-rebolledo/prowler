import { expect, test } from "@playwright/test";
import type { SearchPreferences } from "../lib/preferences";
import { screen, type Verdict } from "../lib/screening";

type Case = [verdict: Verdict, posting: { title?: string; location?: string; text?: string }];

function check(preferences: SearchPreferences, cases: Case[]) {
  for (const [verdict, { title = "Product Engineer", location = "", text = "" }] of cases) {
    const results = screen({ title, location, description_html: text.startsWith("<") ? text : `<p>${text}</p>` }, preferences);
    expect.soft(results.map((result) => result.verdict), JSON.stringify({ title, location, text })).toEqual([verdict]);
  }
}

test("location conflicts need an explicit country restriction", () => {
  check({ location: { importance: "required", value: "MX" } }, [
    ["conflict", { location: "Remote", text: "This is a US-only remote role." }],
    ["conflict", { location: "Remote", text: "You must be based in the U.S. to apply." }],
    ["conflict", { location: "Remote", text: "Candidates must reside in Canada or the United Kingdom." }],
    ["conflict", { location: "Remote", text: "Work from anywhere in the United States." }],
    ["conflict", { location: "Remote (US only)" }],
    ["conflict", { location: "Remote - US" }],
    ["conflict", { location: "San Francisco, CA" }],
    ["conflict", { location: "Albuquerque, New Mexico" }],
    ["conflict", { location: "Berlin, Germany" }],
    ["unresolved", { location: "Remote" }],
    ["unresolved", { location: "" }],
    ["unresolved", { location: "London" }],
    ["unresolved", { location: "Remote - LATAM" }],
    ["unresolved", { location: "Poland OR Romania OR Dublin" }],
    ["unresolved", { location: "Toronto, Seattle, New York" }],
    ["conflict", { location: "Portland, OR" }],
    ["unresolved", { location: "San Francisco, CA or Remote" }],
    ["unresolved", { location: "San Francisco, CA", text: "This role can be fully remote." }],
    ["unresolved", { location: "Remote", text: "You do not need to be based in the United States." }],
    ["unresolved", { location: "Remote", text: "Benefits: 401k and dental (US only)." }],
    ["unresolved", { location: "Remote", text: "Join us. Tell us about your work with customers in the United States." }],
    ["unresolved", { location: "Remote", text: "You must have experience working in the United States market." }],
    ["unresolved", { location: "Remote", text: "This role manages US-only campaigns." }],
    ["unresolved", { location: "Mexico City", text: "You must be based in the United States." }],
    ["match", { location: "Mexico City" }],
    ["match", { location: "Ciudad de México, México" }],
    ["match", { location: "Remote - US; Remote - Mexico" }],
    ["match", { location: "Remote", text: "You must be based in the U.S. or Mexico." }],
    ["match", { location: "Remote (Worldwide)" }],
  ]);
  check({ location: { importance: "required", value: "US" } }, [
    ["match", { location: "Austin, TX" }],
    ["unresolved", { location: "Atlanta, GA" }],
    ["unresolved", { location: "Atlanta, Georgia" }],
  ]);
  check({ location: { importance: "required", value: "IN" } }, [["unresolved", { location: "Bengaluru, IN" }]]);
});

test("pay conflicts need comparable annual figures", () => {
  check({ compensation: { importance: "required", value: { minimum: 150_000, currency: "USD" } } }, [
    ["conflict", { text: "The salary range is $100,000 - $140,000." }],
    ["conflict", { text: "Base salary: $100k–$140k" }],
    ["conflict", { text: "Base salary: $100-140K" }],
    ["conflict", { text: "Salary: $90,000 per year" }],
    ["conflict", { text: "<div>Annual base pay range</div><div><span>$100,000</span><span> — </span><span>$140,000 USD</span></div>" }],
    ["match", { text: "The salary range is $140,000 to $180,000 USD." }],
    ["match", { text: "<p>Senior pay: $100,000 - $140,000</p><p>Staff pay: $160,000 - $200,000</p>" }],
    ["unresolved", { text: "We offer a competitive salary." }],
    ["unresolved", { text: "Salary starting at $90,000." }],
    ["unresolved", { text: "Pay: $40 - $60 per hour." }],
    ["unresolved", { text: "Monthly salary: $10,000 - $12,000." }],
    ["unresolved", { text: "Salary range: CA$100,000 - CA$140,000." }],
    ["unresolved", { text: "Salary range: $100,000 - $140,000 CAD." }],
    ["unresolved", { text: "Salary range: €90.000 - €110.000." }],
    ["unresolved", { text: "You will close deals of $20,000 to $50,000." }],
    ["unresolved", { text: "Competitive salary plus a sign-on bonus of $10,000 - $20,000." }],
  ]);
});

test("arrangement conflicts need a statement about the role", () => {
  check({ arrangement: { importance: "required", value: ["remote"] } }, [
    ["conflict", { location: "Mexico City (Hybrid)" }],
    ["conflict", { text: "This role is based on-site." }],
    ["conflict", { text: "This is not a remote role." }],
    ["conflict", { text: "You will work 3 days per week in our Mexico City office." }],
    ["unresolved", { location: "Mexico City" }],
    ["unresolved", { text: "We build hybrid cloud software and have an on-site gym." }],
    ["unresolved", { location: "Remote", text: "This is a hybrid role." }],
    ["match", { location: "Remote or Hybrid" }],
    ["match", { text: "This position can be remote or hybrid." }],
    ["match", { title: "Product Engineer (Remote)" }],
  ]);
});

test("part-time office attendance does not rule out hybrid work", () => {
  check({ arrangement: { importance: "required", value: ["hybrid"] } }, [
    ["unresolved", { text: "This role is expected to be in office 50% of the time." }],
    ["match", { text: "You will work 3 days per week in our office." }],
    ["conflict", { text: "You will work 5 days per week in our office." }],
  ]);
});

test("titles decide role and seniority", () => {
  check({ role: { importance: "required", value: ["Product Engineer", "Frontend Developer"] } }, [
    ["match", { title: "Senior Product Engineer, Growth" }],
    ["match", { title: "Front-end Engineer" }],
    ["unresolved", { title: "Software Engineer" }],
    ["unresolved", { title: "Member of Technical Staff" }],
    ["unresolved", { title: "Head of Engineering" }],
    ["conflict", { title: "Account Executive" }],
  ]);
  check({ seniority: { importance: "required", value: ["senior", "staff"] } }, [
    ["match", { title: "Sr. Product Engineer" }],
    ["match", { title: "Senior/Principal Engineer" }],
    ["unresolved", { title: "Product Engineer" }],
    ["unresolved", { title: "Member of Technical Staff" }],
    ["conflict", { title: "Junior Product Engineer" }],
    ["conflict", { title: "Product Engineering Intern" }],
  ]);
});
