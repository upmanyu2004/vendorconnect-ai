import { blank, Row, State, pending, stamp, norm } from "./domain";
import { summary } from "./dashboard";
const alias: Record<string, string[]> = {
  name: ["candidate", "full name", "candidate name", "consultant name"],
  title: ["job title", "role", "designation", "technology"],
  email: ["email address", "email id", "business email", "recruiter email"],
  years: ["experience", "years of experience", "exp", "total experience"],
  location: ["city", "current location"],
  authorization: ["visa", "work authorization", "visa status", "work auth"],
  availability: ["status", "available"],
  rate: ["expected rate", "hourly rate", "rate/hr"],
  skills: ["tech stack", "primary skills", "skill set"],
  company: ["company name", "vendor", "organization"],
  contact: ["recruiter", "recruiter name", "contact name"],
  linkedin: ["linkedin profile"],
  url: ["website", "posting link", "source url"],
  phone: ["contact number", "phone number"],
};
const headers = [
  "Name",
  "Job title",
  "Email",
  "Skills",
  "Experience",
  "Location",
  "Work authorization",
  "Availability",
  "Expected rate",
  "Phone",
];
const nameKey = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");
function mapColumns(table: string[][], kind: "candidate" | "vendor") {
  const cols = table[0].map(nameKey);
  const fields =
    kind === "candidate"
      ? [
          "name",
          "title",
          "email",
          "skills",
          "years",
          "location",
          "authorization",
          "availability",
          "rate",
          "phone",
        ]
      : ["company", "contact", "email", "linkedin", "url", "phone"];
  return table
    .slice(1)
    .map((row) => {
      const item = blank(kind);
      for (const key of fields) {
        const col = cols.findIndex((h) =>
          [key, ...alias[key]].map(nameKey).includes(h),
        );
        const val = String(row[col] || "").trim();
        if (val)
          item[key] = ["years", "rate"].includes(key)
            ? Number(val.match(/[\d.]+/)?.[0] || 0)
            : val;
      }
      if (kind === "candidate")
        item.availability = /placed/i.test(item.availability)
          ? "Placed"
          : /^(yes|available|immediate|now|asap)/i.test(item.availability)
            ? "Available"
            : "On hold";
      else item.source = "File import";
      return item;
    })
    .filter((item) => (kind === "candidate" ? item.name : item.company));
}
export function resume(text: string): Row {
  const take = (re: RegExp) => text.match(re)?.[1]?.trim() || "";
  const skills =
    "Java|Python|AWS|SQL|JavaScript|TypeScript|React|Spring Boot|Microservices|Azure|GCP|Docker|Kubernetes|Angular|C#|.NET|Node.js|Salesforce|SAP|FICO|Agile|Jira|Databricks|Spark|Snowflake|CSS|Redux|Power BI|Terraform|REST|Tableau|Excel|Django|Linux|Selenium|Jenkins|Kafka|MongoDB|C++|HTML|Oracle|ETL|Hadoop|Scala|Go|Ruby|DevOps|PostgreSQL".split(
      "|",
    );
  return {
    ...blank("candidate"),
    name:
      take(/(?:^|\n)\s*(?:name\s*:\s*)?([A-Za-z .'-]{3,65})(?:\n|$)/i) ||
      "Review candidate",
    email: take(/([\w.+-]+@[\w.-]+\.[a-z]{2,})/i),
    title: take(/(?:title|role)\s*:\s*([^\n|]{2,70})/i),
    skills:
      take(/(?:technical )?skills\s*:\s*([^\n]{3,500})/i) ||
      skills
        .filter((x) =>
          new RegExp(
            "(?<!\\w)" + x.replace(/[.+]/g, "\\$&") + "(?!\\w)",
            "i",
          ).test(text),
        )
        .join(", "),
    years: take(/(\d{1,2})\+?\s*(?:years|yrs)/i),
    rate: take(/\$\s*(\d{2,3})/),
    location:
      take(/(?:location|city)\s*:\s*([^\n|]{2,40})/i) ||
      take(/([A-Z][a-zA-Z ]+,\s*[A-Z]{2})\b/),
    authorization: take(
      /\b(USC|US Citizen|Green Card|H-?1B|GC|OPT|EAD|CPT|TN Visa)\b/i,
    ),
    availability:
      /immediately|available now|availability:\s*(available|immediate)/i.test(
        text,
      )
        ? "Available"
        : "On hold",
    phone: take(/(\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4})/),
  };
}
export async function readFile(file: File, kind: "candidate" | "vendor") {
  if (file.size > 8e6) throw Error("Select a file smaller than 8 MB.");
  const ext = file.name.split(".").pop()?.toLowerCase();
  let table: string[][] = [];
  if (ext === "pdf" && kind === "candidate") {
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = (
      await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
    ).default;
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      useWasm: false,
    } as any);
    const doc = await task.promise;
    let text = "";
    try {
      for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
        const page = await doc.getPage(n);
        text +=
          (await page.getTextContent()).items
            .map((x: any) => x.str + (x.hasEOL ? "\n" : " "))
            .join("") + "\n";
      }
    } finally {
      await task.destroy();
    }
    if (text.trim().length < 10)
      throw Error("No selectable text. Use a text PDF or CSV file.");
    return [resume(text)];
  }
  if (ext === "xlsx") {
    const excel = await import("exceljs");
    const book = new excel.Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    book.worksheets[0].eachRow((row, n) => {
      if (n > 501) throw Error("Choose a file with at most 500 data rows.");
      table.push(
        Array.from(
          { length: Math.min(100, row.cellCount) },
          (_, i) => row.getCell(i + 1).text,
        ),
      );
    });
  } else if (ext === "csv") {
    const Papa = await import("papaparse");
    table = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    }).data;
  } else throw Error("Select a supported file type.");
  if (!table.length || table.length > 501)
    throw Error("Choose a file with 1–500 data rows.");
  const rows = mapColumns(table, kind);
  if (!rows.length)
    throw Error("Check your column names against the sample template.");
  return rows;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function sample(type: string) {
  download(
    new Blob(
      [
        (type === "vendor"
          ? ["Company", "Recruiter", "Email", "Phone", "LinkedIn", "Website"]
          : headers
        ).join(",") + "\r\n",
      ],
      { type: "text/csv" },
    ),
    type + "-template.csv",
  );
}
export const sections = [
  "Vendors",
  "Recruiters",
  "Jobs",
  "Candidates",
  "Matches",
  "Email history",
  "Follow-ups",
  "Performance",
];
export async function exportBook(data: State, which: string, demo: boolean) {
  const Excel = await import("exceljs"),
    book = new Excel.Workbook(),
    rows = data.records;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const values = (kind: string, keys: string[]) =>
    rows
      .filter((x) => x.kind === kind)
      .map((x) =>
        keys.map((k) =>
          ["created", "posted", "sent", "responded", "due"].includes(k)
            ? x[k]
              ? stamp(x[k])
              : ""
            : k === "vendor"
              ? byId.get(x.vendor)?.company
              : k === "candidate"
                ? byId.get(x.candidate)?.name
                : k === "job"
                  ? byId.get(x.job)?.title
                  : (x[k] ?? ""),
        ),
      );
  const mapping = [
    [
      "vendor",
      "company type contact email status source proof verification optOut url",
    ],
    ["vendor", "contact company email phone linkedin verification"],
    [
      "job",
      "title company skills years location authorization rate duration contract directOnly email url posted source status",
    ],
    [
      "candidate",
      "name title skills years location authorization rate availability email phone",
    ],
    [],
    [
      "email",
      "vendor to subject template status sent responded job candidate body reply",
    ],
  ];
  for (const section of which === "All" ? sections : [which]) {
    let heads: string[] = [],
      lines: any[][] = [];
    const m = mapping[sections.indexOf(section)];
    if (m?.length) {
      heads = m[1].split(" ");
      lines = values(m[0], heads);
    }
    if (section === "Matches") {
      heads = [
        "Job",
        "Vendor",
        "Candidate",
        "Score %",
        "Matched skills",
        "Missing skills",
        "Reasons",
      ];
      lines = data.matches.map((m) => [
        byId.get(m.job)?.title,
        byId.get(m.job)?.company,
        byId.get(m.candidate)?.name,
        m.score,
        m.matched.join(", "),
        m.missing.join(", "),
        m.reasons.join(" · "),
      ]);
    }
    if (section === "Follow-ups") {
      heads = ["Company", "Contact", "Email", "Due", "Status"];
      lines = pending(rows).map((v) => [
        v.company,
        v.contact,
        v.email,
        stamp(v.due),
        v.status,
      ]);
    }
    if (section === "Performance") {
      heads = [
        "Period",
        "Emails sent",
        "Responses",
        "Response rate",
        "Placements",
      ];
      lines = [1, 7, 30].map((n) => {
        const s = summary(rows, n);
        return [n + " day(s)", s.total, s.responses, s.rate, s.placements];
      });
    }
    const sheet = book.addWorksheet((demo ? "DEMO - " : "") + section, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sheet.columns = heads.map((h, i) => ({
      header: h.charAt(0).toUpperCase() + h.slice(1),
      width: Math.min(
        52,
        Math.max(
          16,
          ...lines.slice(0, 100).map((l) => String(l[i] || "").length + 3),
        ),
      ),
    }));
    sheet.addRows(lines);
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: heads.length },
    };
    sheet.getRow(1).eachCell((c) => {
      c.font = { color: { argb: "FFFFFFFF" }, bold: true };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF5347CC" },
      };
    });
  }
  download(
    new Blob([(await book.xlsx.writeBuffer()) as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "VendorConnect-" + (demo ? "Demo-" : "") + which + ".xlsx",
  );
}
