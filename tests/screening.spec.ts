import { expect, test } from "@playwright/test";
import type { SearchPreferences } from "../lib/preferences";
import { screen, visaSponsorshipEvidence, type Verdict } from "../lib/screening";

type Case = [verdict: Verdict, posting: { title?: string; location?: string; text?: string }];

function check(preferences: SearchPreferences, cases: Case[]) {
  for (const [verdict, { title = "Product Engineer", location = "", text = "" }] of cases) {
    const results = screen({ title, location, description_html: text.startsWith("<") ? text : `<p>${text}</p>` }, preferences);
    expect.soft(results.map((result) => result.verdict), JSON.stringify({ title, location, text })).toEqual([verdict]);
  }
}

test("visa evidence requires an affirmative statement in the posting", () => {
  for (const sentence of [
    "We offer visa sponsorship.",
    "H-1B sponsorship is available for this position.",
    "VISA: YES",
    "We can sponsor work visas.",
    "We will sponsor your work visa for this position.",
  ]) {
    expect(visaSponsorshipEvidence(`<p>${sentence}</p>`)).toBe(sentence);
  }
  for (const sentence of [
    "Relocation assistance is available.",
    "Do you need visa sponsorship now or in the future?",
    "Will we offer visa sponsorship?",
    "Ask the recruiter whether visa sponsorship is available.",
    "We offer visa sponsorship for select positions.",
    "We offer visa sponsorship for our UK roles. This position is based in the US.",
    "If visa sponsorship is available, HR will contact you.",
    "We may offer visa sponsorship on a case-by-case basis.",
    "Visa sponsorship is not available.",
    "We do not offer visa sponsorship.",
    "No visa sponsorship is available.",
    "We offer visa sponsorship.</p><p>We cannot sponsor visas for this role.",
  ]) {
    expect(visaSponsorshipEvidence(`<p>${sentence}</p>`)).toBeUndefined();
  }
  expect(visaSponsorshipEvidence(
    "<p>Visa sponsorship is available for this role.</p><p>We do not provide relocation or immigration legal advice.</p>",
  )).toBe("Visa sponsorship is available for this role.");
});

test("location conflicts need an explicit country restriction", () => {
  check({ location: { importance: "required", value: "MX" } }, [
    ["conflict", { location: "Remote", text: "This is a US-only remote role." }],
    ["conflict", { location: "Remote", text: "You must be based in the U.S. to apply." }],
    ["conflict", { text: "Applicants are ineligible unless they live in the United Kingdom." }],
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
    ["conflict", { location: "Dublin, Ireland", text: "The world's largest enterprises use our product from anywhere." }],
    ["unresolved", { location: "San Francisco, CA or Remote" }],
    ["unresolved", { location: "San Francisco, CA", text: "This role can be fully remote." }],
    ["unresolved", { location: "Remote", text: "You do not need to be based in the United States." }],
    ["unresolved", { location: "Remote", text: "Benefits: 401k and dental (US only)." }],
    ["unresolved", { location: "Remote", text: "Join us. Tell us about your work with customers in the United States." }],
    ["unresolved", { location: "Remote", text: "You must have experience working in the United States market." }],
    ["unresolved", { location: "Remote", text: "This role manages US-only campaigns." }],
    ["unresolved", { location: "Mexico City", text: "You must be based in the United States." }],
    ["unresolved", { location: "Remote (US hours)" }],
    ["unresolved", { location: "Remote - US timezone" }],
    ["unresolved", { location: "Remote (US preferred)" }],
    ["unresolved", { location: "San Francisco, CA and Guadalajara" }],
    ["unresolved", { location: "Remote (US, CAN, COL)" }],
    ["unresolved", { location: "Monterrey, NL" }],
    ["unresolved", { location: "Morelia, MI" }],
    ["unresolved", { text: "Candidates must be located within 3 hours of US Eastern time." }],
    ["unresolved", { text: "We are only hiring in the United States and Guadalajara." }],
    ["unresolved", { text: "This salary range is limited to candidates in the United States." }],
    ["unresolved", { text: "Ideally you must be based in the United States." }],
    ["unresolved", { text: "The role is remote in the US. We also hire in Mexico." }],
    ["unresolved", { location: "Berlin, Germany", text: "Fully remote. Work from anywhere." }],
    ["conflict", { location: "Remote (US, CAN)" }],
    ["match", { location: "Remote (US, CAN, MEX)" }],
    ["match", { text: "Employees can work from anywhere in the world, including the United States." }],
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
    ["unresolved", { text: "Minimum salary: $140,000" }],
    ["unresolved", { text: "Salary: $140,000 minimum." }],
    ["unresolved", { text: "Base salary begins at $140,000" }],
    ["unresolved", { text: "Compensation: $30,000 sign-on" }],
    ["unresolved", { text: "We offer competitive base pay and $50,000 in stock options." }],
    ["unresolved", { text: "For candidates in Canada, the salary range is $130,000 to $145,000." }],
    ["unresolved", { text: "Salary: MXN $900,000 - $1,200,000" }],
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
    ["conflict", { title: "Product Engineer - Hybrid (Mexico City)" }],
    ["unresolved", { title: "Software Engineer, Hybrid Search" }],
    ["unresolved", { title: "Product Engineer - Hybrid Cloud" }],
    ["unresolved", { text: "Hybrid work options available." }],
    ["unresolved", { text: "If you live within 30 miles of an office, you work 3 days per week in the office." }],
    ["unresolved", { text: "This is not an on-site role." }],
    ["unresolved", { text: "This role is not eligible for remote work in New York City." }],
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
    ["unresolved", { title: "SRE" }],
    ["unresolved", { title: "Software Architect" }],
    ["unresolved", { title: "Ingeniero de Software" }],
    ["unresolved", { title: "Sales Engineer" }],
    ["unresolved", { title: "General Application" }],
    ["conflict", { title: "Account Executive" }],
    ["conflict", { title: "Senior Technical Recruiter" }],
    ["conflict", { title: "Corporate Counsel" }],
  ]);
  check({ role: { importance: "required", value: ["Product Designer"] } }, [
    ["unresolved", { title: "UX Lead" }],
    ["unresolved", { title: "Head of Design" }],
  ]);
  check({ seniority: { importance: "required", value: ["senior", "staff"] } }, [
    ["match", { title: "Sr. Product Engineer" }],
    ["match", { title: "Senior/Principal Engineer" }],
    ["unresolved", { title: "Product Engineer" }],
    ["unresolved", { title: "Engineer (Mid to Principal)" }],
    ["unresolved", { title: "Mid+ Engineer" }],
    ["unresolved", { title: "Mid + Principal Engineer" }],
    ["unresolved", { title: "Software Engineer, Mid-Market" }],
    ["unresolved", { title: "Member of Technical Staff" }],
    ["conflict", { title: "Junior Product Engineer" }],
    ["conflict", { title: "Product Engineering Intern" }],
  ]);
  check({ seniority: { importance: "required", value: ["junior"] } }, [
    ["conflict", { title: "Staff Engineer" }],
    ["unresolved", { title: "Engineer, Staff Tools" }],
  ]);
});
