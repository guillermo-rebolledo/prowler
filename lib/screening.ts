import { decodeHTML } from "entities";
import {
  countries, criteria, roleWords,
  type Arrangement, type Criterion, type Importance, type SearchPreferences, type Seniority,
} from "./preferences";

export type Posting = { title: string; location: string | null; description_html: string };
export type Verdict = "match" | "conflict" | "unresolved";
export type CriterionResult = { criterion: Criterion; importance: Importance; verdict: Verdict; evidence: string[] };

/** One thing the posting says. `vague` statements are worth showing but decide nothing. */
type Statement = { quote: string; verdict: Verdict | "vague" };
/** What a phrase could mean. Null means it could be anything, such as "Remote" for a country. */
type Mention = ReadonlySet<string> | null;

/**
 * Compare a posting with the Search Preferences using only what the posting states.
 * These are phrase rules, so anything they do not recognise stays unresolved.
 */
export function screen(posting: Posting, preferences: SearchPreferences): CriterionResult[] {
  const sentences = readSentences(posting.description_html);
  const { role, seniority, compensation, location, arrangement } = preferences;
  const statements: Record<Criterion, Statement[]> = {
    role: role ? roleStatements(posting.title, role.value) : [],
    seniority: seniority ? seniorityStatements(posting.title, seniority.value) : [],
    compensation: compensation ? payStatements(sentences, compensation.value) : [],
    location: location ? locationStatements(posting, sentences, location.value) : [],
    arrangement: arrangement ? arrangementStatements(posting, sentences, new Set(arrangement.value)) : [],
  };

  return criteria.flatMap((criterion) => {
    const preference = preferences[criterion];
    if (!preference) return [];
    const evidence = [...new Set(statements[criterion].map(({ quote }) => quote))];
    return [{ criterion, importance: preference.importance, verdict: combine(statements[criterion]), evidence }];
  });
}

/** Only a confirmed conflict with a Required Criterion rules an Opportunity out. */
export function isScreenedOut(results: CriterionResult[]) {
  return results.some(({ importance, verdict }) => importance === "required" && verdict === "conflict");
}

/** Statements that disagree leave the criterion unresolved. */
function combine(statements: Statement[]): Verdict {
  const verdicts = new Set(statements.map(({ verdict }) => verdict).filter((verdict) => verdict !== "vague"));
  if (verdicts.has("conflict")) return verdicts.size === 1 ? "conflict" : "unresolved";
  return verdicts.has("match") ? "match" : "unresolved";
}

/** Alternatives in one statement: any accepted option is enough, and a conflict needs every option ruled out. */
function judge(mentions: Mention[], accepted: ReadonlySet<string>): Verdict {
  if (mentions.some((mention) => mention?.isSubsetOf(accepted))) return "match";
  return mentions.length > 0 && mentions.every((mention) => mention?.isDisjointFrom(accepted)) ? "conflict" : "unresolved";
}

function readSentences(html: string) {
  return decodeHTML(html.replace(/<(?:br|\/(?:p|div|li|h\d|tr|td|th|blockquote))\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, ""))
    .replace(/\bU\.\s?S\.(?:\s?A\.)?/g, "US")
    .replace(/\bU\.\s?K\./g, "UK")
    .split(/\n|(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function shorten(text: string) {
  return text.length > 240 ? `${text.slice(0, 239)}…` : text;
}

function roleStatements(title: string, roles: string[]): Statement[] {
  const words = new Set(roleWords(title));
  const stem = (word: string) => word.replace(/ing$/, "");
  const stems = new Set([...words].map(stem));
  const wanted = roles.map(roleWords);
  const verdict = wanted.some((role) => role.every((word) => words.has(word))) ? "match"
    // A shared word, as in Software Engineer and Frontend Engineer, leaves room for judgment.
    : wanted.some((role) => role.some((word) => stems.has(stem(word)))) ? "unresolved" : "conflict";
  return [{ quote: title, verdict }];
}

const seniorityPatterns: Record<Seniority, RegExp> = {
  intern: /\b(?:intern|internship)\b(?! program)/i,
  junior: /\b(?:junior|jr|entry[\s-]level|new grad(?:uate)?)\b/i,
  mid: /\b(?:mid|mid[\s-]?level|intermediate)\b/i,
  senior: /\b(?:senior|sr)\b/i,
  staff: /(?<!\bof )(?<!\btechnical )\bstaff\b/i,
  principal: /\bprincipal\b/i,
};

function seniorityStatements(title: string, accepted: Seniority[]): Statement[] {
  const levels = (Object.keys(seniorityPatterns) as Seniority[]).filter((level) => seniorityPatterns[level].test(title));
  if (levels.length === 0) return [];
  return [{ quote: title, verdict: judge(levels.map((level) => new Set([level])), new Set(accepted)) }];
}

const currency = String.raw`(?:[A-Z]{1,2}\$|[$€£]|\b(?:USD|MXN|CAD|EUR|GBP|AUD|SGD|NZD|CHF|INR|BRL)\b)`;
const amount = String.raw`\d[\d.,]*\d\s?[kK]?\b`;
const payPattern = new RegExp(
  String.raw`(${currency})?\s?(${amount})\s?(${currency})?(?:\s*(?:-|–|—|\bto\b|\band\b)\s*(${currency})?\s?(${amount})\s?(${currency})?)?(\s?\+)?`,
  "g",
);
const currencyCodes: Record<string, string> = { "$": "USD", "US$": "USD", "MX$": "MXN", "CA$": "CAD", "C$": "CAD", "€": "EUR", "£": "GBP" };
const payWords = /\b(?:salary|salaries|compensation|pay|base|ote|earnings?|wages?)\b/i;
const otherMoney = /\b(?:bonus|stipend|budgets?|deals?|revenue|arr|funding|raised|equity|allowance|reimbursement|quota|customers?|401k?)\b/i;
const shortPeriod = /\b(?:hour|hourly|day|daily|week|weekly|month|monthly|hr)\b/i;

function readAmount(text: string) {
  const digits = text.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", ".");
  return Number.parseFloat(digits) * (/k\s*$/i.test(text) ? 1000 : 1);
}

/** Annual pay the posting states. The bare dollar sign reads as USD, the highest-valued dollar. */
function payStatements(sentences: string[], { minimum, currency: wanted }: { minimum: number; currency: string }): Statement[] {
  const pays: Statement[] = [];
  sentences.forEach((sentence, index) => {
    for (const match of sentence.matchAll(payPattern)) {
      const [text, leading, low, afterLow, beforeHigh, high, trailing, plus] = match;
      const symbols = [trailing, afterLow, leading, beforeHigh].filter((symbol) => symbol !== undefined);
      if (symbols.length === 0) continue;
      const before = sentence.slice(0, match.index);
      const after = sentence.slice(match.index + text.length);
      // Greenhouse puts the pay label on the line above the range.
      const labelled = payWords.test(before) || payWords.test(after.slice(0, 40)) || (before.trim().length < 30 && payWords.test(sentences[index - 1] ?? ""));
      const yearly = /^\W{0,3}(?:(?:per|a|each) (?:year|annum)|\/\s?(?:yr|year)|annual(?:ly)?|yearly)\b/i.test(after);
      if (!(labelled || yearly) || otherMoney.test(before.slice(-50)) || otherMoney.test(after.slice(0, 20))) continue;

      let top = readAmount(high ?? low);
      if (top < 1000 && /k\s*$/i.test(low)) top *= 1000;
      const openEnded = plus !== undefined || /^\s*(?:and (?:up|above)|or more)\b/i.test(after)
        || (high === undefined && /\b(?:from|starting(?: at)?|starts at|at least|minimum(?: of)?|over|above|more than)\W*$/i.test(before));
      const annual = !shortPeriod.test(before) && !shortPeriod.test(after.slice(0, 30)) && top >= 10_000;
      const codes = new Set(symbols.map((symbol) => currencyCodes[symbol] ?? symbol));
      // "$120,000 CAD" pairs a generic sign with the code that settles it.
      if (codes.size > 1 && symbols.includes("$")) codes.delete("USD");
      const comparable = annual && codes.size === 1 && codes.has(wanted);
      pays.push({
        quote: shorten(sentence),
        verdict: comparable && top >= minimum ? "match" : comparable && !openEnded ? "conflict" : "unresolved",
      });
    }
  });

  // Postings list one range per level or region, so a single acceptable range is enough.
  const acceptable = pays.filter(({ verdict }) => verdict === "match");
  return acceptable.length > 0 ? acceptable : pays;
}

const usStates: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
const countryAliases: Record<string, string> = {
  "United States of America": "US", USA: "US", US: "US", UK: "GB", "Great Britain": "GB", England: "GB", Scotland: "GB",
  Wales: "GB", "Northern Ireland": "GB", UAE: "AE", Turkey: "TR", "Czech Republic": "CZ", "Hong Kong": "HK", Macau: "MO",
  Myanmar: "MM", Burma: "MM", Holland: "NL", "The Netherlands": "NL", "Ivory Coast": "CI", México: "MX", Brasil: "BR", España: "ES",
};
const wideAreas = [
  "Europe", "European Union", "EU", "EMEA", "LATAM", "Latin America", "South America", "Central America", "North America",
  "Americas", "APAC", "Asia", "Africa", "Middle East",
];
const worldwide = ["worldwide", "anywhere", "any country", "any location"];

/** Place name to possible country codes. Georgia can mean either. An empty list marks a region. */
const places = new Map<string, string[]>();
for (const [name, code] of [
  ...countries.map(({ code, name }) => [name, code]),
  ...Object.entries(countryAliases),
  ...Object.values(usStates).map((name) => [name, "US"]),
]) {
  places.set(name.toLowerCase(), [...places.get(name.toLowerCase()) ?? [], code]);
}
for (const area of wideAreas) places.set(area.toLowerCase(), []);

const placeNames = [...places.keys(), ...worldwide]
  .sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");
const placePattern = new RegExp(String.raw`(?<![\p{L}\d])(?:${placeNames})(?![\p{L}\d])`, "giu");
const stateNames = new Set(Object.values(usStates).map((name) => name.toLowerCase()));
const countryCodes = new Set(countries.map(({ code }) => code));

type Place = { mention: Mention; state: boolean };

function readPlaces(text: string, home: string): Place[] {
  return [...text.matchAll(placePattern)].flatMap(([name]): Place[] => {
    // Short names double as words, as in "us".
    if (name.length <= 3 && name !== name.toUpperCase()) return [];
    const key = name.toLowerCase();
    if (worldwide.includes(key)) return [{ mention: new Set([home]), state: false }];
    const codes = places.get(key) ?? [];
    return [{ mention: codes.length > 0 ? new Set(codes) : null, state: stateNames.has(key) }];
  });
}

const placeOnly = String.raw`(?<![\p{L}\d])(?:${placeNames})[\s-]+(?:based[\s-]+)?only\b`;
const residencyPatterns = [
  /\b(?:must|need to|required to)\b[^.;]{0,60}?\b(?:based|located|resid(?:e|ing)|liv(?:e|ing)|work(?:ing)?(?: remotely)? from)\s+(?:(?:in|within)\s)?/giu,
  /\b(?:only (?:open|available|hiring|considering|accepting|hire|consider|accept)|(?:open|available|hiring) only|(?:limited|restricted) to (?:candidates|applicants|residents))\b/giu,
  /\b(?:work|working|live|living|based|located|remote|remotely)\b(?: from)? anywhere (?:in|within)\s/giu,
  /\b(?:role|position|job|opportunity) (?:is|can be)\b[^.;]{0,40}?\bremote(?:ly)? (?:in|within|from)\s/giu,
];
const placeOnlyPatterns = [
  new RegExp(String.raw`${placeOnly}(?=[\s,-]*(?:remote|role|position|job|candidates?|applicants?|hires?)\b)`, "giu"),
  new RegExp(String.raw`(?<=\b(?:remote|is|are|location|candidates|applicants)\W{1,4})${placeOnly}(?!\s+\p{L})`, "giu"),
];
const benefitWords = /\b(?:401k?|benefits?|insurance|medical|dental|vision|pto|holidays?|leave|stipend)\b/i;
const negation = /\b(?:not|never|without|no need|don['’]t|doesn['’]t|isn['’]t|needn['’]t|whether)\b/i;

/** Where the posting says people may work from. An office city without a country stays unresolved. */
function locationStatements(posting: Posting, sentences: string[], home: string): Statement[] {
  const accepted = new Set([home]);
  const statements: Statement[] = [];

  if (posting.location) {
    const remote = arrangementStatements(posting, sentences, new Set(["remote"])).some(({ verdict }) => verdict === "match");
    const mentions = posting.location.split(/[;|/•]|(?<!,)\s(?:or|OR)\s/).flatMap((part) => {
      const found = readPlaces(part, home);
      for (const [, code] of part.matchAll(/,\s*([A-Z]{2})(?![\p{L}\d])/gu)) {
        if (code === "US" || code === "UK") continue;
        // "Bengaluru, IN" and "Gary, IN" share a code.
        const codes = [...code in usStates ? ["US"] : [], ...countryCodes.has(code) ? [code] : []];
        if (codes.length > 0) found.push({ mention: new Set(codes), state: code in usStates });
      }
      // "San Francisco, CA" on a remote role names an office, which says nothing about remote countries.
      // In a longer list, such as "Toronto, Seattle, New York", other cities can be elsewhere.
      const partial = remote || part.split(",").length > 2;
      return found.length > 0 ? found.map(({ mention, state }) => state && partial ? null : mention) : [null];
    });
    const verdict = judge(mentions, accepted);
    statements.push({ quote: posting.location, verdict: verdict === "unresolved" ? "vague" : verdict });
  }

  for (const sentence of sentences) {
    if (benefitWords.test(sentence)) continue;
    const limits = [
      ...residencyPatterns.flatMap((pattern) => [...sentence.matchAll(pattern)]
        .map((match) => ({ match, named: sentence.slice(match.index + match[0].length) }))),
      ...placeOnlyPatterns.flatMap((pattern) => [...sentence.matchAll(pattern)].map((match) => ({ match, named: match[0] }))),
    ];
    for (const { match, named } of limits) {
      if (negation.test(sentence.slice(Math.max(0, match.index - 40), match.index + match[0].length))) continue;
      const mentions = readPlaces(named, home).map(({ mention }) => mention);
      if (mentions.length > 0) statements.push({ quote: shorten(sentence), verdict: judge(mentions, accepted) });
    }
  }

  return statements;
}

const arrangementWord = String.raw`(?:remote|hybrid|on-?\s?site|in[\s-]?office|in[\s-]person)`;
const arrangementWords = new RegExp(String.raw`\b${arrangementWord}\b`, "gi");
const arrangementPatterns = [
  /\b(?:fully|100%|permanently)[\s-]+remote\b/i,
  new RegExp(String.raw`\b${arrangementWord}[\s,-]+(?:\p{L}+[\s-]+)?(?:role|position|job|opportunity|work arrangement|schedule)\b`, "iu"),
  /\bhybrid work\b/i,
  new RegExp(String.raw`\b(?:role|position|job|opportunity) (?:is|will be|can be) (?:(?!not\b)\p{L}+ ){0,3}${arrangementWord}\b`, "iu"),
];
const notRemote = /\b(?:not|no|isn['’]t)\s+(?:(?:a|an|fully|currently|eligible for|open to)\s+)*remote\b|\bremote(?: work)? is not\b|\b(?:cannot|can['’]t) be (?:performed|done) remotely\b/i;
const officeDays = /\b([1-5]|one|two|three|four|five)\+? days?\s*(?:a|per|each|\/)\s*week\s+(?:in|at|from)\s+(?:\p{L}+\s+){0,4}office\b/iu;

/** "In office" covers both full-time and part-time attendance. */
const officeWork: Mention = new Set<Arrangement>(["hybrid", "onsite"]);

function readArrangements(text: string): Mention[] {
  return [...text.matchAll(arrangementWords)].map(([word]) => {
    if (/^in/i.test(word)) return officeWork;
    const kind: Arrangement = /^remote$/i.test(word) ? "remote" : /^hybrid$/i.test(word) ? "hybrid" : "onsite";
    return new Set([kind]);
  });
}

function arrangementStatements(posting: Posting, sentences: string[], accepted: ReadonlySet<string>): Statement[] {
  const statements: Statement[] = [];
  const add = (quote: string, mentions: Mention[]) => {
    if (mentions.length > 0) statements.push({ quote: shorten(quote), verdict: judge(mentions, accepted) });
  };

  add(posting.location ?? "", readArrangements(posting.location ?? ""));
  add(posting.title, readArrangements(posting.title.match(/(?:[([,–—]|\s-)\s*(?:fully |100% )?(?:remote|hybrid|on-?site)\b.*/i)?.[0] ?? ""));
  for (const sentence of sentences) {
    const days = sentence.match(officeDays)?.[1].toLowerCase();
    if (notRemote.test(sentence)) add(sentence, [officeWork]);
    else if (days) add(sentence, [new Set([days === "5" || days === "five" ? "onsite" : "hybrid"])]);
    else if (arrangementPatterns.some((pattern) => pattern.test(sentence))) add(sentence, readArrangements(sentence));
  }

  return statements;
}
