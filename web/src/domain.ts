export type Kind = "vendor" | "job" | "candidate" | "email" | "event";
export type Row = {
  id: string;
  kind: Kind;
  created: number;
  version?: number;
  [key: string]: any;
};
export type Match = {
  job: string;
  candidate: string;
  score: number;
  missing: string[];
  matched: string[];
  reasons: string[];
};
export type State = {
  records: Row[];
  matches: Match[];
  model: string;
  mail: string[];
  feeds: any[];
  llm: boolean;
  configured: string[];
  gmailSetup?: boolean;
  callback?: string;
  verify: boolean;
};
export type User = { name: string; email: string; role: string };
export const statuses = [
  "New Lead",
  "Contacted",
  "Replied",
  "Interested",
  "Follow-up Due",
  "Onboarded",
  "Active Partner",
];
export const vendorTypes = [
  "Staffing agency",
  "Prime vendor",
  "Direct client",
  "Implementation partner",
];
export const templates = ["Partnership", "Candidate submission", "Follow-up"];
export const day = 86400000;
export const when = (n: number) =>
  new Date(n).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const stamp = (n: number) =>
  new Date(n).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export const ago = (n: number) => {
  const m = Math.floor((Date.now() - n) / 60000);
  return !n
    ? "Unknown"
    : m < 1
      ? "Just now"
      : m < 60
        ? m + "m ago"
        : m < 1440
          ? Math.floor(m / 60) + "h ago"
          : m < 10080
            ? Math.floor(m / 1440) + "d ago"
            : when(n);
};
export const uid = () => crypto.randomUUID();
export const norm = (t: string) =>
  String(t || "")
    .trim()
    .toLowerCase();
export const split = (s: string) => [
  ...new Set(
    String(s || "")
      .split(/[,;|\n]/)
      .map((t) => t.trim())
      .filter(Boolean),
  ),
];
export const initials = (name: string) =>
  String(name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
export const money = (r: any) => (r ? "$" + r + "/hr" : "Negotiable");
export const start = (offset = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime() + offset * day;
};
export const blank = (kind: Kind): Row => ({
  id: uid(),
  kind,
  created: Date.now(),
  ...(kind === "vendor"
    ? {
        status: "New Lead",
        type: vendorTypes[0],
        verification: "Unchecked",
        source: "Manual",
      }
    : kind === "candidate"
      ? { availability: "Available" }
      : kind === "job"
        ? {
            contract: "C2C",
            status: "Open",
            posted: Date.now(),
            source: "Manual",
          }
        : {}),
});
export const event = (vendor: string, action: string, extra = {}) => ({
  ...blank("event"),
  vendor,
  action,
  ...extra,
});
export function blocked(rows: Row[], v?: Row) {
  return (
    !v ||
    !v.email ||
    v.optOut ||
    v.bounced ||
    v.verification === "Invalid" ||
    rows.some(
      (r) =>
        r.kind === "vendor" &&
        norm(r.email) === norm(v.email) &&
        (r.optOut || r.bounced),
    )
  );
}
export function pending(records: Row[]) {
  return records
    .filter(
      (r) =>
        r.kind === "vendor" && r.due && !r.optOut && !r.bounced && !r.stopped,
    )
    .sort((a, b) => a.due - b.due);
}
export function scoreAll(records: Row[]): Match[] {
  const candidates = records.filter(
    (r) => r.kind === "candidate" && r.availability === "Available",
  );
  const matches: Match[] = [];
  for (const j of records.filter(
    (r) => r.kind === "job" && r.status === "Open" && r.contract === "C2C",
  )) {
    const skills = split(j.skills);
    for (const c of candidates) {
      const have = new Set(split(c.skills).map(norm));
      const matched = skills.filter((s) => have.has(norm(s))),
        missing = skills.filter((s) => !have.has(norm(s)));
      const coverage = matched.length / Math.max(1, skills.length);
      const exp = j.years && c.years ? Math.min(+c.years / +j.years, 1) : 0.5;
      const rate = c.rate && j.rate ? (+c.rate <= +j.rate ? 1 : 0) : 0.5;
      const place =
        !c.location || !j.location
          ? 0.5
          : /remote/i.test(j.location) || norm(c.location) === norm(j.location)
            ? 1
            : 0;
      const score = Math.round(coverage * 70 + exp * 15 + rate * 8 + place * 7);
      if (score < 35) continue;
      matches.push({
        job: j.id,
        candidate: c.id,
        score,
        matched,
        missing,
        reasons: [
          matched.length + " of " + skills.length + " listed skills",
          exp === 1 ? "Meets experience target" : "Review experience",
          rate === 1 ? "Within budget" : "Review rate",
          place === 1 ? "Location compatible" : "Check location",
        ],
      });
    }
  }
  return matches.sort((a, b) => b.score - a.score);
}
export function demoState(records: Row[]): State {
  return {
    records,
    matches: scoreAll(records),
    model: "Demo · skill-based scoring",
    mail: [],
    feeds: [],
    llm: false,
    configured: [],
    verify: false,
  };
}
export function message(v: Row, type: string, me: string, j?: Row, c?: Row) {
  const first = v.contact?.split(" ")[0] || "there";
  const subject =
    type === templates[1]
      ? (c?.name || "Candidate") + " for " + (j?.title || "your team")
      : type === templates[2]
        ? "Following up on our conversation with " + v.company
        : "C2C staffing partnership with " + v.company;
  const body =
    "Hi " +
    first +
    ",\n\n" +
    (type === templates[1]
      ? "I’d like to introduce " +
        (c?.name || "a candidate") +
        " for the " +
        (j?.title || "open") +
        " role. " +
        (c?.years ? c.years + " years of experience. " : "") +
        "Key skills include " +
        split(c?.skills).slice(0, 5).join(", ") +
        ". Could we arrange a brief screening call?"
      : type === templates[2]
        ? "I wanted to follow up on my earlier note. Does " +
          v.company +
          " have any current contract openings where our team could help?"
        : "I’m reaching out to explore a staffing partnership with " +
          v.company +
          ". We represent experienced IT consultants available for C2C contracts across the US. Could you share your vendor onboarding process?") +
    "\n\nBest,\n" +
    me +
    "\n\nIf you prefer no further emails, please reply “unsubscribe”.";
  return { subject, body };
}
export function seed(): Row[] {
  const now = Date.now(),
    today = start();
  const companies = [
    "Apex Systems",
    "Insight Global",
    "TEKsystems",
    "Kforce",
    "Collabera",
    "Randstad Digital",
    "Motion Recruitment",
    "Beacon Hill",
    "Experis",
    "Vaco",
    "Aditi Consulting",
    "Dexian",
    "Brooksource",
    "Eliassen Group",
    "Compunnel",
    "Artech",
    "Pyramid Consulting",
    "Net2Source",
    "Softpath System",
    "Mindlance",
    "Innova Solutions",
    "Hays",
    "Judge Group",
    "Genesis10",
    "Synechron",
    "Clarity Tech",
    "Atlas Partners",
    "Cobalt Digital",
    "Polaris Talent",
    "Orbit Staffing",
    "Nova Works",
    "Vector Consulting",
  ];
  const contacts = [
    "Sarah Mitchell",
    "David Chen",
    "Emily Parker",
    "Michael Torres",
    "Priya Shah",
    "Ryan Walker",
    "Olivia Bennett",
    "Alex Carter",
    "Maya Singh",
    "Daniel Wu",
    "Nora Reyes",
    "Tyler Davis",
    "Elena Garcia",
    "Jordan Lee",
    "Ari Patel",
    "Tara Reed",
  ];
  const roles = [
    [
      "Senior Java Developer",
      "Java, Spring Boot, AWS, Microservices, SQL",
      "Dallas, TX",
      75,
      8,
    ],
    ["Data Engineer", "Python, SQL, Spark, Databricks, Azure", "Remote", 80, 6],
    [
      "React Developer",
      "React, TypeScript, JavaScript, CSS, Redux",
      "Austin, TX",
      70,
      5,
    ],
    [
      "DevOps Engineer",
      "AWS, Kubernetes, Terraform, Docker, Jenkins",
      "Chicago, IL",
      85,
      7,
    ],
    ["Salesforce Developer", "Salesforce, Apex, LWC, SOQL", "Remote", 78, 5],
    [
      "Python Developer",
      "Python, Django, REST, SQL, AWS",
      "Atlanta, GA",
      72,
      6,
    ],
    ["Business Analyst", "Agile, SQL, Jira, Excel", "New York, NY", 65, 5],
    [".NET Developer", "C#, .NET, Azure, SQL, REST", "Charlotte, NC", 70, 6],
    [
      "Cloud Architect",
      "AWS, Azure, Terraform, Kubernetes",
      "Seattle, WA",
      95,
      10,
    ],
    [
      "QA Automation Engineer",
      "Selenium, Java, TestNG, Jenkins",
      "Phoenix, AZ",
      65,
      5,
    ],
    ["Snowflake Engineer", "Snowflake, SQL, Python, dbt", "Boston, MA", 82, 7],
    ["SAP FICO Consultant", "SAP, FICO, S/4HANA, ERP", "Remote", 90, 9],
  ] as const;
  const vendors: Row[] = Array.from({ length: 128 }, (_, i) => {
    const contact =
      contacts[i % 16].split(" ")[0] +
      " " +
      contacts[(i + Math.floor(i / 16)) % 16].split(" ")[1];
    return {
      ...blank("vendor"),
      id: "v" + i,
      company:
        companies[i % 32] +
        ["", " West", " East", " Group"][Math.floor(i / 32)],
      contact,
      email: contact.replace(" ", ".").toLowerCase() + i + "@example.com",
      status: i < 8 ? "Follow-up Due" : statuses[[0, 1, 2, 3, 5, 6][i % 6]],
      type: vendorTypes[[1, 1, 0, 2, 3][i % 5]],
      proof: i % 5 === 0 ? "Demo · signed vendor agreement" : "",
      verification: i % 3 ? "Verified" : "Unchecked",
      source: ["LinkedIn", "Company website", "Referral"][i % 3],
      due:
        i < 8
          ? now + [-72, 36, 96, 180, 360, 600, 1440, 1800][i] * 60000
          : null,
      created: now - (i < 20 ? i * 0.34 + 0.1 : 8 + (i - 20) * 0.54) * day,
    };
  });
  const jobs: Row[] = Array.from({ length: 86 }, (_, i) => {
    const [title, skills, loc, rate, years] = roles[i % 12],
      v = vendors[i % 32],
      t =
        now -
        (i < 6 ? [8, 23, 42, 65, 103, 130][i] * 60000 : (i - 5) * day * 0.32);
    return {
      ...blank("job"),
      id: "j" + i,
      title:
        (i > 11 ? ["Lead ", "Principal ", "Staff ", ""][i % 5] || "" : "") +
        title.replace(i > 11 ? "Senior " : "~", ""),
      vendor: v.id,
      company: v.company,
      email: v.email,
      skills,
      location: i < 12 ? loc : roles[(i + 1) % 12][2],
      rate: rate + (i % 3) * 2,
      years,
      duration: i % 2 ? "6 months" : "12 months",
      authorization: "Confirm with recruiter",
      source: ["LinkedIn", "Dice", "Indeed", "Company website"][i % 4],
      created: t,
      posted: t,
      contract: i > 4 && i % 7 === 0 ? "W2" : "C2C",
    };
  });
  const candidates: Row[] = Array.from({ length: 52 }, (_, i) => {
    const [title, skills, location, rate, years] = roles[i % 12];
    const name =
      [
        "Ananya",
        "Liam",
        "Neha",
        "James",
        "Amelia",
        "Vikram",
        "Arjun",
        "Sofia",
        "Henry",
        "Emma",
        "Avery",
        "Aditya",
        "Grace",
      ][i % 13] +
      " " +
      [
        "Patel",
        "Nguyen",
        "Rao",
        "Morgan",
        "Singh",
        "Mehta",
        "Davis",
        "Anderson",
        "Scott",
        "Chen",
        "Rivera",
        "Wang",
      ][i % 12];
    return {
      ...blank("candidate"),
      id: "c" + i,
      name,
      title,
      skills: i < 12 ? skills : split(skills).slice(0, -1).join(", "),
      location: i % 3 === 0 ? "Plano, TX" : location,
      rate: rate - 5 + (i % 4) * 3,
      years: years + (i % 3) - 2,
      authorization: ["USC", "GC", "H-1B", "EAD"][i % 4],
      availability: i < 46 ? "Available" : i < 49 ? "On hold" : "Placed",
      created: now - (i < 6 ? i + 0.33 : 8 + i * 0.64) * day,
    };
  });
  const history: Row[] = [];
  for (let d = 0; d < 32; d++) {
    const sent = [74, 49, 91, 57, 68, 36, 52][d % 7] - Math.floor(d / 7) * 5,
      replies = [19, 11, 26, 13, 16, 7, 12][d % 7];
    for (let i = 0; i < sent; i++) {
      const v = vendors[((i * 7 + d * 3) % 120) + 8],
        created =
          today -
          day * d +
          Math.round(
            (d === 0 ? now - today : day - 10000) * (1 - (i + 1) / (sent + 2)),
          );
      const template = templates[i % 5 === 2 ? 1 : i % 4 === 1 ? 2 : 0],
        c = candidates[i % 46],
        j = jobs[i % 80];
      history.push({
        ...blank("email"),
        template,
        vendor: v.id,
        to: v.email,
        ...message(v, template, "Alex Morgan", j, c),
        candidate: template === templates[1] ? c.id : "",
        job: template === templates[1] ? j.id : "",
        status: i < replies ? "Replied" : i === 30 ? "Bounced" : "Sent",
        sent: created,
        responded: i < replies ? created + 1000 : null,
        created,
      });
    }
  }
  for (const v of vendors.slice(0, 8))
    history.push({
      ...blank("email"),
      template: templates[0],
      vendor: v.id,
      to: v.email,
      ...message(v, templates[0], "Alex Morgan"),
      created: now - 2 * day,
      sent: now - 2 * day,
      status: "Sent",
    });
  candidates.slice(-3).forEach((c, i) =>
    history.push({
      ...event(vendors[i].id, "Placement", {
        candidate: c.id,
        job: jobs[i].id,
      }),
      created: now - (i + 0.2) * day,
    }),
  );
  return [...vendors, ...jobs, ...candidates, ...history];
}
