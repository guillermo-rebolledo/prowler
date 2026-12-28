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

export function postingText(html: string) {
  return decodeHTML(html.replace(/<(?:br|\/(?:p|div|li|h\d|tr|td|th|blockquote))\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, ""));
}

function readSentences(html: string) {
  return postingText(html)
    .split(/\n|(?<=[.!?])(?<!\bU\.S\.|\bU\.K\.|\bU\.S\.A\.)\s+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const sponsorship = String.raw`\b(?:(?:work(?:ing)?|employment|skilled worker)\s+)?(?:visas?|work permits?|h[\s-]?1b|immigration)\s+sponsorship\b`;
const offered = new RegExp(
  String.raw`${sponsorship}\s*(?:(?:is|will be|can be)\s+|:\s*)?(?:available|offered|provided|supported|yes)\b` +
  String.raw`|\b(?:we\s+(?:(?:do|can|will|also)\s+)?|this (?:role|position)\s+)(?:offer|offers|provide|provides|support|supports)\s+${sponsorship}` +
  String.raw`|\bwe\s+(?:(?:do|can|will|also)\s+)?sponsor\s+(?:(?:your|an?|the)\s+)?(?:(?:work(?:ing)?|employment|skilled worker)\s+)?(?:visas?|work permits?|h[\s-]?1b(?:\s+visas?)?)\b` +
  String.raw`|^\W*(?:visa(?: sponsorship)?|h[\s-]?1b)\s*[:—–-]\s*yes\b`,
  "i",
);
const uncertainSponsorship = /\b(?:no|not|never|cannot|without|unavailable|unable|ineligible|only|may|might|potentially|whether|case[- ]by[- ]case|subject to)\b|n['’]t\b/i;
const otherRoles = /^\W*if\b|\bfor\s+[^,;.!?]*\b(?:roles|positions)\b/i;
const visaTerms = /\b(?:visas?|work permits?|h[\s-]?1b|immigration|sponsorship)\b/i;
const barsSponsorship = new RegExp(
  String.raw`\b(?:without|no)\s+(?:(?:employer|work(?: visa)?|visa|immigration|h[\s-]?1b)\s+)?sponsorship\b` +
  String.raw`|\b(?:not|never|cannot|won['’]t|don['’]t|unable to)\s+(?:(?:currently|typically|be able to)\s+)?(?:sponsor\b|(?:offer|provide|support)\s+(?:any\s+)?${sponsorship})` +
  String.raw`|\bsponsorship\s*(?:(?:is|will be)\s+|:\s*)?(?:not|unavailable|no)\b`,
  "i",
);

export function visaSponsorshipEvidence(html: string) {
  const statements = readSentences(html).filter((sentence) => visaTerms.test(sentence));
  if (statements.some((sentence) => barsSponsorship.test(sentence) && !sentence.endsWith("?"))) return undefined;
  // shortcut: affirmative phrase matching favors precision, expand as real postings reveal missing wording.
  return statements.find((sentence) => offered.test(sentence)
    && !uncertainSponsorship.test(sentence) && !otherRoles.test(sentence) && !sentence.endsWith("?"));
}

function shorten(text: string) {
  return text.length > 240 ? `${text.slice(0, 239)}…` : text;
}

/** Kinds of work a title can name outright. Technical titles overlap too much to split further. */
const workFamilies = [
  /\b(?:engineer|engineering|developer|dev|programmer|architect|sre|sde|swe|scientist|researcher|analyst|data|software|technical staff)\b/i,
  /\b(?:designer|design|ux|ui)\b/i,
  /\b(?:product|program|project) (?:manager|management|owner)\b/i,
  /\b(?:sales|account (?:executive|manager)|(?:business|sales) development)\b/i,
  /\b(?:marketing|marketer)\b/i,
  /\b(?:counsel|attorney|lawyer|paralegal)\b/i,
  /\b(?:accountant|accounting|payroll|treasury|bookkeeper)\b/i,
  /\b(?:recruiter|recruiting|recruitment|sourcer)\b/i,
];

function families(title: string) {
  return new Set(workFamilies.filter((family) => family.test(title)));
}

/** A conflict needs a title that names another kind of work. Unfamiliar titles stay unresolved. */
function roleStatements(title: string, roles: string[]): Statement[] {
  const words = new Set(roleWords(title));
  const stem = (word: string) => word.replace(/ing$/, "");
  const stems = new Set([...words].map(stem));
  const wanted = roles.map(roleWords);
  const named = families(title);
  const otherWork = named.size > 0 && roles.every((role) => {
    const sought = families(role);
    return sought.size > 0 && sought.isDisjointFrom(named);
  });
  const related = wanted.some((role) => role.some((word) => stems.has(stem(word))));
  const verdict = wanted.some((role) => role.every((word) => words.has(word))) ? "match"
    : otherWork && !related ? "conflict" : "unresolved";
  return [{ quote: title, verdict }];
}

const seniorityPatterns: Record<Seniority, RegExp> = {
  intern: /\b(?:intern|internship)\b(?! program)/i,
  junior: /\b(?:junior|jr|entry[\s-]level|new grad(?:uate)?)\b/i,
  mid: /\b(?:mid(?:[\s-]?(?:level|senior|career))?|intermediate)\b(?![\s-]?(?:market|size|term|stage|funnel|atlantic|west))/i,
  senior: /\b(?:senior|sr)\b/i,
  staff: /(?<!\bof )(?<!\btechnical )\bstaff\b(?=\s*(?:$|[,()/+–—-])|[^,()]*\b(?:engineer|developer|designer|scientist|researcher|architect|analyst|manager)\b)/i,
  principal: /\bprincipal\b/i,
};

function seniorityStatements(title: string, accepted: Seniority[]): Statement[] {
  const levels = (Object.keys(seniorityPatterns) as Seniority[]).filter((level) => seniorityPatterns[level].test(title));
  if (levels.length === 0) return [];
  const range = /\b(?:mid|level|junior|jr|senior|sr|staff)\s?\+/i.test(title) || (levels.length > 1 && /\b(?:to|through)\b|[-–—]/.test(title));
  const verdict = judge(levels.map((level) => new Set([level])), new Set(accepted));
  return [{ quote: title, verdict: range && verdict === "conflict" ? "unresolved" : verdict }];
}

const currency = String.raw`(?:[A-Z]{1,2}\$|\b(?:USD|MXN|CAD|EUR|GBP|AUD|SGD|NZD|CHF|INR|BRL)\b(?:\s?[$€£])?|[$€£])`;
const amount = String.raw`\d[\d.,]*\d\s?[kK]?\b`;
const payPattern = new RegExp(
  String.raw`(${currency})?\s?(${amount})\s?(${currency})?(?:\s*(?:-|–|—|\bto\b|\band\b)\s*(${currency})?\s?(${amount})\s?(${currency})?)?(\s?\+)?`,
  "g",
);
const currencyCodes: Record<string, string> = { "$": "USD", "US$": "USD", "MX$": "MXN", "CA$": "CAD", "C$": "CAD", "€": "EUR", "£": "GBP" };
const payWords = /\b(?:salary|salaries|compensation|pay|base|ote|earnings?|wages?)\b/i;
const otherMoneyAfter = /^\s*(?:(?:in|of|worth of)\s+)?(?:annual\s+)?(?:sign(?:ing)?|stock|equity|rsus?|options|bonus|relocation|grant)\b/i;
const floorBefore = /\b(?:from|start\w*(?: at)?|begin\w*(?: at)?|at least|minimum|min|floor|over|above|more than)\b[^.\d]*$/i;
const floorAfter = /^\W*(?:minimum|min|and (?:up|above)|or more)\b/i;
/** Pay for some candidates only, such as one country or level. */
const partialPay = /\b(?:for|if)\b[^.]*\b(?:candidates|applicants|employees|residents|those|you)\b/i;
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
      if (!(labelled || yearly) || otherMoney.test(before.slice(-50)) || otherMoneyAfter.test(after)) continue;

      let top = readAmount(high ?? low);
      if (top < 1000 && /k\s*$/i.test(low)) top *= 1000;
      const openEnded = plus !== undefined || floorAfter.test(after) || partialPay.test(before)
        || (high === undefined && floorBefore.test(before));
      const annual = !shortPeriod.test(before) && !shortPeriod.test(after.slice(0, 30)) && top >= 10_000;
      const codes = new Set(symbols.map((symbol) => currencyCodes[symbol] ?? symbol.replace(/^([A-Z]{3}).*/, "$1")));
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
/** Two-letter codes other countries use for their own states, as in "Monterrey, NL" and "Perth, WA". */
const subdivisionCodes: Record<string, string> = {
  MX: "AG BC BS CM CS CH CO CL DF DG GT GR HG JA EM MI MO NA NL OA PU QT QR SL SI SO TB TM TL VE YU ZA",
  CA: "AB BC MB NB NL NS NT NU ON PE QC SK YT",
  AU: "NT SA WA",
  BR: "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO",
};
const countryAliases: Record<string, string> = {
  "U.S.": "US", "U.S.A.": "US", "U.K.": "GB", CAN: "CA", MEX: "MX",
  "United States of America": "US", USA: "US", US: "US", UK: "GB", "Great Britain": "GB", England: "GB", Scotland: "GB",
  Wales: "GB", "Northern Ireland": "GB", UAE: "AE", Turkey: "TR", "Czech Republic": "CZ", "Hong Kong": "HK", Macau: "MO",
  Myanmar: "MM", Burma: "MM", Holland: "NL", "The Netherlands": "NL", "Ivory Coast": "CI", México: "MX", Brasil: "BR", España: "ES",
};
const wideAreas = [
  "Europe", "European Union", "EU", "EMEA", "LATAM", "Latin America", "South America", "Central America", "North America",
  "Americas", "APAC", "Asia", "Africa", "Middle East",
];
const worldwide = ["worldwide", "the world", "anywhere", "any country", "any location"];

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
  .map((name) => name === "anywhere" ? `${name}(?! (?:in|within)\\b)` : name)
  .join("|");
const placePattern = new RegExp(String.raw`(?<![\p{L}\d])(?:${placeNames})(?![\p{L}\d])`, "giu");
const stateNames = new Set(Object.values(usStates).map((name) => name.toLowerCase()));
const countryCodes = new Set(countries.map(({ code }) => code));

/** Text after a place that turns it into a time zone, market, or wish. */
const notResidence = /^[\s-]*(?:(?:eastern|central|mountain|pacific|east|west|coast|business|working|core|standard)\s+)*(?:hours?|time|time[\s-]?zones?|preferred|preferably|customers?|clients?|markets?)\b/i;

type Place = { mention: Mention; state: boolean };

function readPlaces(text: string, home: string): Place[] {
  const known = [...text.matchAll(placePattern)];
  // An unfamiliar name listed beside a known place, as in "the United States and Guadalajara", could be anywhere.
  const unfamiliar = [...text.matchAll(/(?:\b(?:and|or)\s+(?:the\s+)?|&\s*)(\p{Lu}[\p{L}.]+)|,\s*([A-Z]{3})(?![\p{L}\d])/gu)]
    .filter((match) => !known.some((place) => place.index < match.index + match[0].length && place.index + place[0].length > match.index))
    .map((): Place => ({ mention: null, state: false }));
  return [...unfamiliar, ...known.flatMap((match): Place[] => {
    const [name] = match;
    // Short names double as words, as in "us".
    if (name.length <= 3 && name !== name.toUpperCase()) return [];
    const key = name.toLowerCase();
    if (worldwide.includes(key)) return [{ mention: new Set([home]), state: false }];
    const codes = places.get(key) ?? [];
    const residence = codes.length > 0 && !notResidence.test(text.slice(match.index + name.length));
    return [{ mention: residence ? new Set(codes) : null, state: stateNames.has(key) }];
  })];
}

const placeOnly = String.raw`(?<![\p{L}\d])(?:${placeNames})[\s-]+(?:based[\s-]+)?only\b`;
const residencyPatterns = [
  /\b(?:applicants?|candidates?) (?:are|will be) ineligible unless (?:they )?(?:live|reside|are based) (?:in|within)\s/giu,
  /\b(?:must|need to|required to)\b[^.;]{0,60}?\b(?:based|located|resid(?:e|ing)|liv(?:e|ing)|work(?:ing)?(?: remotely)? from)\s+(?:(?:in|within)\s)?/giu,
  /\b(?:only (?:open|available|hiring|considering|accepting|hire|consider|accept)|(?:open|available|hiring) only|(?:limited|restricted) to (?:candidates|applicants|residents))\b/giu,
  /\b(?:work|working|live|living|based|located|remote|remotely)\b(?: from)? anywhere (?:in|within)\s/giu,
  /\b(?:role|position|job|opportunity) (?:is|can be)\b[^.;]{0,40}?\bremote(?:ly)? (?:in|within|from)\s/giu,
];
const placeOnlyPatterns = [
  new RegExp(String.raw`${placeOnly}(?=[\s,-]*(?:remote|role|position|job|candidates?|applicants?|hires?)\b)`, "giu"),
  new RegExp(String.raw`(?<=\b(?:remote|is|are|location|candidates|applicants)\W{1,4})${placeOnly}(?!\s+\p{L})`, "giu"),
];
const benefitWords = /\b(?:salary|compensation|pay|401k?|benefits?|insurance|medical|dental|vision|pto|holidays?|leave|stipend)\b/i;
const negation = /\b(?:not|never|without|no need|don['’]t|doesn['’]t|isn['’]t|needn['’]t|whether|ideally|preferabl[ey]|prefer(?:red|ence)?)\b/i;

const workFromAnywhere = /\b(?:work|working|live|hire|hiring|remote|remotely)(?: \p{L}+)? from anywhere\b(?! (?:in|within) (?!the world))/iu;
const worldwidePhrases = new RegExp(String.raw`\b(?:${worldwide.join("|")})\b`, "gi");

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
        const local = subdivisionCodes[home]?.split(" ").includes(code) ? [home] : [];
        const codes = [...local, ...code in usStates ? ["US"] : [], ...countryCodes.has(code) ? [code] : []];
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

  // The rules above can miss an exception, so a posting that offers the home country elsewhere is not a confirmed conflict.
  if (combine(statements) === "conflict") {
    const exception = sentences.find((sentence) => !negation.test(sentence) && (workFromAnywhere.test(sentence)
      || readPlaces(sentence.replace(worldwidePhrases, ""), home).some(({ mention }) => mention?.isSubsetOf(accepted))));
    if (exception) statements.push({ quote: shorten(exception), verdict: "unresolved" });
  }

  return statements;
}

const arrangementWord = String.raw`(?:remote|hybrid|on-?\s?site|in[\s-]?office|in[\s-]person)`;
const arrangementWords = new RegExp(String.raw`\b${arrangementWord}\b`, "gi");
const arrangementPatterns = [
  /\b(?:fully|100%|permanently)[\s-]+remote\b/i,
  new RegExp(String.raw`\b${arrangementWord}[\s,-]+(?:\p{L}+[\s-]+)?(?:role|position|job|opportunity|work arrangement|schedule)\b`, "iu"),
  /\bhybrid work(?:ing|place)? (?:model|schedule|environment|policy|arrangement)\b/i,
  new RegExp(String.raw`\b(?:role|position|job|opportunity) (?:is|will be|can be) (?:(?!not\b)\p{L}+ ){0,3}${arrangementWord}\b`, "iu"),
];
const notRemote = /\b(?:not|no|isn['’]t)\s+(?:(?:a|an|fully|currently|eligible for|open to)\s+)*remote\b|\bremote(?: work)? is not\b|\b(?:cannot|can['’]t) be (?:performed|done) remotely\b/i;
/** Attendance that applies to some people or places only. */
const conditional = /\b(?:if|unless|options?|optional|may)\b|\bremote(?:ly)?(?: work)? (?:in|from|for|outside)\b/i;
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
  const add = (quote: string, mentions: Mention[], partial = false) => {
    if (mentions.length === 0) return;
    const verdict = judge(mentions, accepted);
    statements.push({ quote: shorten(quote), verdict: partial && verdict === "conflict" ? "unresolved" : verdict });
  };

  add(posting.location ?? "", readArrangements(posting.location ?? ""));
  add(posting.title, readArrangements(posting.title.match(/(?:[([,–—]|\s-)\s*(?:fully |100% )?(?:remote|hybrid|on-?site)(?=\s*(?:$|[)\],;|/(–—-]|or\b)).*/i)?.[0] ?? ""));
  for (const sentence of sentences) {
    const days = sentence.match(officeDays)?.[1].toLowerCase();
    const partial = conditional.test(sentence);
    if (notRemote.test(sentence)) add(sentence, [officeWork], partial);
    else if (days) add(sentence, [new Set([days === "5" || days === "five" ? "onsite" : "hybrid"])], partial);
    else if (arrangementPatterns.some((pattern) => {
      const match = pattern.exec(sentence);
      return match && !/\b(?:not|no|never|isn['’]t)\b[^,;]{0,25}$/i.test(sentence.slice(0, match.index));
    })) add(sentence, readArrangements(sentence), partial);
  }

  return statements;
}
