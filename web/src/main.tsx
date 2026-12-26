import {
  useState,
  useEffect,
  useRef,
  useMemo,
  ReactNode,
  FormEvent,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  BriefcaseBusiness,
  Building2,
  UsersRound,
  Sparkles,
  Mail,
  Clock3,
  ChartNoAxesCombined,
  Settings,
  Blocks,
  PanelLeft,
  Search,
  Bell,
  ChevronDown,
  Menu,
  Database,
  Check,
  Plus,
  CalendarDays,
  X,
  FileUp,
  Download,
  Send,
  RefreshCw,
  UserPlus,
  PenLine,
  ExternalLink,
  Lock,
  LogIn,
  ShieldCheck,
  MoreHorizontal,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Filter,
  MailPlus,
  CheckCircle2,
  SlidersHorizontal,
  FileSpreadsheet,
  ArrowUpRight,
  Trash2,
  Eye,
} from "lucide-react";
import {
  User,
  Row,
  State,
  Match,
  seed,
  day,
  ago,
  stamp,
  initials,
  uid,
  norm,
  split,
  pending,
  scoreAll,
  blank,
  event,
  blocked,
  money,
  demoState,
  message,
  templates,
  statuses,
  vendorTypes,
} from "./domain";
import {
  Dashboard,
  Outreach,
  JobTable,
  Avatar,
  Firm,
  Score,
  Table,
  Pill,
  Empty,
  summary,
} from "./dashboard";
import { readFile, exportBook, sample, sections } from "./files";
import "@fontsource-variable/inter";
import "./style.css";

const server = import.meta.env.VITE_SERVER === "true";
const guest: User = {
  name: "Alex Morgan",
  email: "alex@example.com",
  role: "Admin",
};
const nav = [
  ["Dashboard", LayoutDashboard],
  ["Jobs", BriefcaseBusiness],
  ["Vendors", Building2],
  ["Candidates", UsersRound],
  ["AI Matches", Sparkles],
  ["Outreach", Mail],
  ["Follow-ups", CalendarClock],
  ["Reports", ChartNoAxesCombined],
  ["Integrations", Blocks],
  ["Settings", Settings],
] as const;
const title = (r: Row) =>
  r.kind === "job"
    ? r.title
    : r.kind === "vendor"
      ? r.company
      : r.kind === "email"
        ? r.subject
        : r.name;
const sub = (r: Row) =>
  r.kind === "job"
    ? r.company
    : r.kind === "vendor"
      ? r.contact
      : r.kind === "email"
        ? r.to
        : r.title;
const matchesText = (r: Row, t: string) =>
  !t ||
  Object.values(r).some(
    (v) => typeof v === "string" && norm(v).includes(norm(t)),
  );
const stored = () => {
  try {
    const v = sessionStorage.getItem("vc-demo-1");
    if (v) return JSON.parse(v);
  } catch {}
  return seed();
};
const toLocal = (n: number) =>
  n
    ? new Date(n - new Date(n).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
async function api(route: string, data?: any) {
  const res = await fetch("/api/" + route, {
    method: data === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-VC": "1" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await res.json();
  if (!res.ok)
    throw Error(
      typeof body.detail === "string"
        ? body.detail
        : "Check the submitted information.",
    );
  return body;
}
function Select({
  value,
  options,
  change,
  label,
  required = false,
}: {
  value: any;
  options: (string | number | [string, string])[];
  change: (s: string) => void;
  label: string;
  required?: boolean;
}) {
  return (
    <div className="select">
      <select
        value={value ?? ""}
        required={required}
        onChange={(e) => change(e.target.value)}
        aria-label={label}
      >
        {options.map((o) => {
          const [key, text] = Array.isArray(o) ? o : [o, o];
          return (
            <option key={key} value={key}>
              {text}
            </option>
          );
        })}
      </select>
      <ChevronDown size={15} />
    </div>
  );
}
type Dialog = {
  type: string;
  row?: Row;
  m?: Match;
  rows?: Row[];
  kind?: "vendor" | "candidate";
  action?: string;
};
function App() {
  const [demo, setDemo] = useState(true),
    [data, setData] = useState<State>(() => demoState(stored())),
    [me, setMe] = useState(guest);
  const [page, setPage] = useState("Dashboard"),
    [days, setDays] = useState(7),
    [menu, setMenu] = useState(""),
    [mobile, setMobile] = useState(false),
    [collapse, setCollapse] = useState(false);
  const [modal, setModal] = useState<Dialog | null>(null),
    [draft, setDraft] = useState<Row>(blank("job")),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All"),
    [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [updated, setUpdated] = useState(Date.now()),
    [team, setTeam] = useState<User[]>([]);
  const dialog = useRef<HTMLDialogElement>(null),
    searchRef = useRef<HTMLInputElement>(null),
    timer = useRef(0);
  const { records, matches } = data;
  const map = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const sorted = (kind: string) =>
    records
      .filter((x) => x.kind === kind)
      .sort((a, b) =>
        kind === "job" ? b.posted - a.posted : b.created - a.created,
      );
  const vendors = sorted("vendor"),
    jobs = sorted("job"),
    candidates = sorted("candidate"),
    emails = sorted("email"),
    follow = pending(records),
    due = follow.filter((v) => v.due <= Date.now());
  const can = me.role !== "Viewer",
    admin = me.role === "Admin";
  const announce = (s: string) => {
    setNotice(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 3500);
  };
  const show = (d: Dialog | null) => {
    setError("");
    setMenu("");
    setMobile(false);
    setModal(d);
    if (d?.row) setDraft(d.row);
  };
  const close = () => show(null);
  const go = (name: string, f = "All") => {
    setPage(name);
    setQ("");
    setFilter(f);
    setOffset(0);
    setSearch("");
    close();
    window.scrollTo(0, 0);
  };
  const edit = (r: Row) => show({ type: "edit", row: { ...r } });
  const open = (r?: Row) => {
    if (r) {
      setSearch("");
      show({ type: "detail", row: r });
    }
  };
  const matchView = (m: Match) => show({ type: "match", m });
  const change = (patch: Partial<Row>) => setDraft((d) => ({ ...d, ...patch }));
  const run = async (fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e: any) {
      setError(e.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const load = async () => {
    const s = await api("state");
    setMe(s.user);
    setData(s);
    setDemo(false);
    setUpdated(Date.now());
  };
  const reset = (rs: Row[]) => {
    setData(demoState(rs));
    setUpdated(Date.now());
    try {
      sessionStorage.setItem("vc-demo-1", JSON.stringify(rs));
    } catch {
      announce(
        "Session storage is full. Changes stay in this tab until refresh.",
      );
    }
  };
  const switchDemo = () => {
    setTeam([]);
    setDraft(blank("job"));
    setMe(guest);
    setDemo(true);
    reset(stored());
    go("Dashboard");
  };
  useEffect(() => {
    if (server)
      load()
        .then(() => {
          if (["#Integrations", "#Gmail"].includes(location.hash))
            go("Integrations");
        })
        .catch(() => {
          if (["#Integrations", "#Gmail"].includes(location.hash))
            show({ type: "login" });
        });
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        setMenu("Search");
      }
      if (e.key === "Escape") {
        setMenu("");
        setMobile(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!demo && admin && page === "Settings")
      api("team")
        .then(setTeam)
        .catch((e) => setError(e.message));
  }, [page, admin, demo]);
  useEffect(() => {
    if (demo) return;
    const interval = window.setInterval(() => {
      if (!modal && !busy)
        load().catch(() => {
          switchDemo();
          announce("Session ended. Sign in again for live records.");
        });
    }, 60000);
    return () => clearInterval(interval);
  }, [demo, modal, busy]);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
  }, [modal]);
  function apply(rows: Row[]) {
    const ids = new Set(rows.map((x) => x.id));
    reset([...rows, ...records.filter((r) => !ids.has(r.id))]);
  }
  async function save(rows: Row[]) {
    if (!demo) {
      const out = await api("records", rows);
      await load();
      return out;
    }
    const events: Row[] = [];
    for (const r of rows) {
      const old = map.get(r.id);
      if (r.kind === "vendor") {
        if (old?.email !== r.email) r.verification = "Unchecked";
        if (["Replied", "Interested"].includes(r.status)) {
          r.stopped = true;
          r.due = null;
        }
        events.push(
          event(
            r.id,
            (old ? "Vendor updated" : "Vendor added") + " · " + r.status,
          ),
        );
      }
      if (
        r.kind === "candidate" &&
        r.availability === "Placed" &&
        old?.availability !== "Placed"
      )
        events.push(
          event(map.get(r.placementJob)?.vendor, "Placement", {
            candidate: r.id,
            job: r.placementJob,
          }),
        );
      if (r.kind === "email") r.to = map.get(r.vendor)?.email;
    }
    apply([...rows, ...events]);
    return rows;
  }
  const saveProfiles = (rows: Row[]) =>
    run(async () => {
      const unique = new Set(
        records
          .filter(
            (r) =>
              r.kind === rows[0].kind &&
              r.email &&
              !rows.some((x) => x.id === r.id),
          )
          .map((r) => norm(r.email)),
      );
      const fresh = rows.filter((r) => {
        if (!r.email) return true;
        if (unique.has(norm(r.email))) return false;
        unique.add(norm(r.email));
        return true;
      });
      if (!fresh.length)
        throw Error("A profile with this email already exists.");
      await save(fresh);
      close();
      announce(
        fresh.length === 1 && rows.length === 1
          ? "Saved successfully"
          : fresh.length +
              " saved · " +
              (rows.length - fresh.length) +
              " duplicates skipped",
      );
    });
  const compose = (
    v?: Row,
    type = templates[0],
    j?: Row,
    c?: Row,
    existing?: Row,
  ) => {
    if (!can) {
      open(v);
      return;
    }
    if (!vendors.length) return edit(blank("vendor"));
    v = v || vendors.find((x) => x.email && !blocked(records, x)) || vendors[0];
    show({
      type: "compose",
      row: existing
        ? { ...existing, provider: existing.provider || data.mail[0] || "" }
        : {
            ...blank("email"),
            vendor: v.id,
            template: type,
            job: j?.id || "",
            candidate: c?.id || "",
            provider: data.mail[0] || "",
            status: "Draft",
            delay: 3,
            ...message(v, type, me.name, j, c),
          },
    });
  };
  const template = (x: any) => {
    const d = { ...draft, ...x },
      v = map.get(d.vendor);
    if (!v) {
      change(x);
      return;
    }
    change({
      ...x,
      ...message(v, d.template, me.name, map.get(d.job), map.get(d.candidate)),
    });
  };
  const outcome = (v: Row, action: string) =>
    run(async () => {
      if (demo) {
        const m = emails.find((x) => x.vendor === v.id && x.sent),
          response = ["Replied", "Interested", "Opted out"].includes(action);
        apply([
          {
            ...v,
            due: null,
            status: ["Replied", "Interested"].includes(action)
              ? action
              : v.status === "Follow-up Due"
                ? "Contacted"
                : v.status,
            stopped: v.stopped || action !== "Done",
            optOut: v.optOut || action === "Opted out",
            bounced: v.bounced || action === "Bounced",
          },
          event(v.id, action),
          ...(m && action !== "Done"
            ? [
                {
                  ...m,
                  status: action,
                  responded: response ? Date.now() : null,
                },
              ]
            : []),
        ]);
      } else {
        await api("outcome", { id: v.id, action });
        await load();
      }
      close();
      announce(
        action === "Done"
          ? "Reminder completed"
          : action + " recorded · follow-ups stopped",
      );
    });
  const send = (approve: boolean) =>
    run(async () => {
      const v = map.get(draft.vendor)!;
      if (!v?.email) throw Error("Add a recipient email first.");
      if (
        draft.template === "Candidate submission" &&
        map.get(draft.candidate)?.availability !== "Available"
      )
        throw Error("Select an available candidate.");
      if (
        approve &&
        (blocked(records, v) || (draft.template === "Follow-up" && v.stopped))
      )
        throw Error("Outreach is paused for this contact.");
      if (!demo && approve && !data.mail.includes(draft.provider))
        throw Error("Connect Gmail or Outlook under Integrations.");
      const [saved] = await save([{ ...draft, status: "Draft", to: v.email }]);
      setDraft(saved);
      if (approve) {
        if (demo)
          apply([
            { ...saved, status: "Sent", sent: Date.now() },
            {
              ...v,
              status: "Contacted",
              due:
                +draft.delay && !v.stopped
                  ? Date.now() + draft.delay * day
                  : null,
            },
            event(v.id, draft.template + " sent"),
          ]);
        else {
          try {
            await api("send", {
              id: saved.id,
              version: saved.version,
              approved: true,
            });
          } finally {
            await load();
          }
        }
      }
      close();
      announce(
        !approve
          ? "Draft saved"
          : demo
            ? "Demo send recorded. No email left the app."
            : "Email accepted by your provider.",
      );
    });
  const sync = () =>
    run(async () => {
      if (!demo) {
        if (admin) await api("sync", {});
        await load();
      } else setUpdated(Date.now());
      announce(demo ? "Demo data refreshed locally" : "Workspace refreshed");
    });
  const toggle = (s: string) => setMenu((m) => (m === s ? "" : s));
  const link = (s: string, onClick: () => void) => (
    <button className="link" onClick={onClick}>
      {s}
    </button>
  );
  const toolbar = (label: string, opts: string[]) => (
    <div className="tools">
      <div className="inputsearch">
        <Search size={17} />
        <input
          placeholder={"Search " + label + "…"}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
      </div>
      {opts.length > 0 && (
        <Select
          label="Filter"
          value={filter}
          options={["All", ...opts]}
          change={(v) => {
            setFilter(v);
            setOffset(0);
          }}
        />
      )}
    </div>
  );
  const pager = (n: number) => (
    <div className="between pager">
      <span>
        {n ? offset + 1 : 0}–{Math.min(offset + 20, n)} of {n}
      </span>
      <div className="flex gap-2">
        <button
          className="sq"
          aria-label="Previous"
          disabled={!offset}
          onClick={() => setOffset(offset - 20)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          className="sq"
          aria-label="Next"
          disabled={offset + 20 >= n}
          onClick={() => setOffset(offset + 20)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );
  const pageRows = (rs: Row[]) =>
    rs.filter(
      (r) =>
        matchesText(r, q) &&
        (filter === "All" ||
          ([r.status, r.availability, r.contract, r.template].includes(
            filter,
          ) &&
            !(filter === "C2C" && r.status !== "Open")) ||
          (filter === "Confirmed prime" &&
            r.proof &&
            r.type === "Prime vendor") ||
          (filter === "Unverified" && !r.proof) ||
          (filter === "Suppressed" && (r.bounced || r.optOut))),
    );
  const jobList = pageRows(jobs),
    matchList = matches.filter(
      (m) =>
        (filter === "All" || m.score >= parseInt(filter)) &&
        (matchesText(map.get(m.job)!, q) ||
          matchesText(map.get(m.candidate)!, q)),
    );
  const searchRows = search
    ? records
        .filter((r) => r.kind !== "event" && matchesText(r, search))
        .slice(0, 9)
    : jobs.slice(0, 4);
  const dateSelect = (
    <div className="datepick">
      <CalendarDays size={17} />
      <Select
        label="Reporting period"
        options={[
          ["7", "Last 7 days"],
          ["14", "Last 14 days"],
          ["30", "Last 30 days"],
        ]}
        value={days}
        change={(v) => setDays(+v)}
      />
    </div>
  );
  function peopleTable() {
    const cand = page === "Candidates",
      todo = page === "Follow-ups",
      mail = page === "Outreach";
    const list = pageRows(
      cand ? candidates : todo ? follow : mail ? emails : vendors,
    );
    return (
      <section className="card">
        {toolbar(
          page.toLowerCase(),
          cand
            ? ["Available", "On hold", "Placed"]
            : todo
              ? []
              : mail
                ? [
                    "Draft",
                    "Sent",
                    "Replied",
                    "Interested",
                    "Bounced",
                    "Opted out",
                    "Candidate submission",
                    "Check mailbox",
                  ]
                : ["Confirmed prime", "Unverified", "Suppressed", ...statuses],
        )}
        <Table
          heads={
            cand
              ? [
                  "Candidate",
                  "Skills",
                  "Experience",
                  "Location",
                  "Rate",
                  "Availability",
                ]
              : mail
                ? ["Subject", "Recipient", "Type", "Status", "Updated", ""]
                : todo
                  ? ["Recruiter", "Email", "Reminder", "Status", "Actions"]
                  : [
                      "Vendor",
                      "Recruiter",
                      "Email check",
                      "Relationship",
                      "Status",
                      "",
                    ]
          }
        >
          {list.slice(offset, offset + 20).map((r, i) => (
            <tr key={r.id} onClick={() => open(r)}>
              <td>
                <button className="person">
                  {!cand && !todo && !mail ? (
                    <Firm name={r.company} />
                  ) : mail ? (
                    <Mail size={18} />
                  ) : (
                    <Avatar
                      name={cand ? r.name : r.contact || r.company}
                      i={i}
                    />
                  )}
                  <span>
                    <strong>{todo ? r.contact || r.company : title(r)}</strong>
                    <small>
                      {mail
                        ? map.get(r.vendor)?.company
                        : todo
                          ? r.company
                          : cand
                            ? r.title
                            : r.type}
                    </small>
                  </span>
                </button>
              </td>
              {cand ? (
                <>
                  <td className="clip">{r.skills}</td>
                  <td>{r.years ? r.years + " yrs" : "—"}</td>
                  <td>{r.location || "—"}</td>
                  <td>{money(r.rate)}</td>
                  <td>
                    <Pill
                      tone={r.availability === "Available" ? "green" : "gray"}
                    >
                      {r.availability}
                    </Pill>
                  </td>
                </>
              ) : mail ? (
                <>
                  <td>{r.to}</td>
                  <td>{r.template}</td>
                  <td>
                    <Pill
                      tone={
                        r.status === "Sent"
                          ? "purple"
                          : r.status === "Replied"
                            ? "green"
                            : "gray"
                      }
                    >
                      {r.status}
                    </Pill>
                  </td>
                  <td>{stamp(r.responded || r.sent || r.created)}</td>
                  <td>
                    <ChevronRight size={17} />
                  </td>
                </>
              ) : todo ? (
                <>
                  <td>{r.email}</td>
                  <td>{stamp(r.due)}</td>
                  <td>
                    <Pill tone={r.due < Date.now() ? "red" : "purple"}>
                      {r.due < Date.now() ? "Overdue" : "Upcoming"}
                    </Pill>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {can && (
                      <div className="flex gap-3">
                        <button
                          className="btn small"
                          onClick={() => compose(r, templates[2])}
                        >
                          <Mail />
                          Follow up
                        </button>
                        <button
                          className="sq"
                          aria-label="Mark complete"
                          onClick={() => outcome(r, "Done")}
                        >
                          <Check size={17} />
                        </button>
                      </div>
                    )}
                  </td>
                </>
              ) : (
                <>
                  <td>
                    {r.contact || "—"}
                    <small>{r.email}</small>
                  </td>
                  <td>{r.verification || "Unchecked"}</td>
                  <td>
                    {r.type === "Prime vendor" && r.proof ? (
                      <Pill tone="green">Confirmed prime</Pill>
                    ) : (
                      "Unverified"
                    )}
                  </td>
                  <td>
                    <Pill tone={r.optOut || r.bounced ? "red" : "purple"}>
                      {r.optOut
                        ? "Opted out"
                        : r.bounced
                          ? "Bounced"
                          : r.status}
                    </Pill>
                  </td>
                  <td>
                    <ChevronRight size={17} />
                  </td>
                </>
              )}
            </tr>
          ))}
        </Table>
        {!list.length && (
          <Empty text={todo ? "No pending reminders" : "No records found"} />
        )}
        {pager(list.length)}
      </section>
    );
  }
  function matchRows(ms: Match[], byPerson = false) {
    return ms.length ? (
      ms.map((m) => {
        const c = map.get(m.candidate)!,
          j = map.get(m.job)!;
        return (
          <button
            key={m.job + m.candidate}
            className="matchrow"
            onClick={() => matchView(m)}
          >
            <Avatar name={c.name} i={m.score} />
            <span>
              <strong>{byPerson ? j.title : c.name}</strong>
              <small>
                {byPerson ? j.company : j.title + " · " + j.company}
              </small>
            </span>
            <Score n={m.score} />
            <ChevronRight size={16} />
          </button>
        );
      })
    ) : (
      <Empty text="No available matches. Check C2C status, skills and availability." />
    );
  }
  function pageBody() {
    if (page === "Dashboard")
      return (
        <Dashboard
          data={data}
          days={days}
          go={go}
          open={open}
          compose={(v) => compose(v, templates[2])}
          demo={demo}
        />
      );
    if (page === "Jobs")
      return (
        <section className="card">
          {toolbar("jobs and skills", [
            "Open",
            "C2C",
            "W2",
            "Contract",
            "Closed",
          ])}
          <JobTable
            list={jobList.slice(offset, offset + 20)}
            matches={matches}
            open={open}
          />
          {pager(jobList.length)}
        </section>
      );
    if (page === "AI Matches")
      return (
        <section className="card">
          {toolbar("jobs, candidates and skills", ["80%+", "60%+"])}
          <div className="hint">
            {data.model} · Strong matches score 80% or higher. Review work
            authorization separately.
          </div>
          {matchRows(matchList.slice(offset, offset + 20))}
          {pager(matchList.length)}
        </section>
      );
    if (page === "Reports")
      return (
        <div className="stack">
          <Outreach records={records} days={days} />
          <section className="card">
            <h2 className="sectiontitle">Performance</h2>
            <Table
              heads={[
                "Period",
                "Sent",
                "Responses",
                "Response rate",
                "Placements",
              ]}
            >
              {[1, 7, 30].map((n, i) => {
                const s = summary(records, n);
                return (
                  <tr key={n}>
                    <td>{["Today", "Last 7 days", "Last 30 days"][i]}</td>
                    <td>{s.total}</td>
                    <td>{s.responses}</td>
                    <td>{s.rate}</td>
                    <td>{s.placements}</td>
                  </tr>
                );
              })}
            </Table>
          </section>
          <section className="card padded">
            <h2>Excel exports</h2>
            <div className="exports">
              {sections.map((s) => (
                <button
                  className="btn"
                  key={s}
                  onClick={() => run(() => exportBook(data, s, demo))}
                >
                  <FileSpreadsheet />
                  {s}
                  <Download />
                </button>
              ))}
            </div>
          </section>
        </div>
      );
    if (page === "Settings" || page === "Integrations") return config();
    return peopleTable();
  }
  function config() {
    const info = (label: string, text: string, action?: ReactNode) => (
      <div className="configrow" key={label}>
        <div>
          <strong>{label}</strong>
          <p>{text}</p>
        </div>
        {action}
      </div>
    );
    const teamAction = (values: any) =>
      run(async () => {
        await api("team", values);
        setTeam(await api("team"));
        close();
        announce("Team updated");
      });
    if (page === "Settings")
      return (
        <div className="stack">
          <section className="card padded">
            <h2>Workspace</h2>
            {info(me.name, me.email, <Pill tone="purple">{me.role}</Pill>)}
            {info(
              demo ? "Demo data" : "Live data",
              demo
                ? "Changes stay in this browser tab. Use sample information only."
                : "Records are stored in your organization’s database.",
              <button className="btn" onClick={() => show({ type: "mode" })}>
                Manage
              </button>,
            )}
            {info("Candidate matching", data.model)}
            {info(
              "Email and discovery",
              "Mailboxes, approved feeds and AI services",
              link("Integrations", () => go("Integrations")),
            )}
            {!demo &&
              info(
                "Access",
                "Sessions expire after eight hours.",
                link("Change password", () => show({ type: "password" })),
              )}
          </section>
          {!demo && admin && (
            <section className="card padded">
              <div className="between">
                <h2>Team members</h2>
                <button className="btn" onClick={() => show({ type: "team" })}>
                  Add user
                </button>
              </div>
              {team.map((t) =>
                info(
                  t.name,
                  t.email,
                  t.email === me.email ? (
                    <Pill>Admin</Pill>
                  ) : (
                    <div className="flex gap-2">
                      <Select
                        label="Role"
                        options={["Viewer", "Recruiter", "Admin"]}
                        value={t.role}
                        change={(role) => teamAction({ ...t, role })}
                      />
                      <button
                        className="sq"
                        aria-label="Remove user"
                        onClick={() => {
                          if (
                            confirm(
                              "Remove " + t.email + " from this workspace?",
                            )
                          )
                            teamAction({ ...t, remove: true });
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ),
                ),
              )}
            </section>
          )}
        </div>
      );
    return (
      <div className="stack">
        {demo && (
          <div className="hint">
            Demo data · Connections are available in the live server workspace.{" "}
            {link("Workspace details", () => show({ type: "mode" }))}
          </div>
        )}
        <section className="card padded">
          <h2>Email accounts</h2>
          {["Gmail", "Outlook"].map((p) => {
            const connected = data.mail.includes(p);
            return info(
              p,
              connected
                ? (data as any).mailboxErrors?.includes(p)
                  ? "Inbox sync failed. Reconnect this mailbox."
                  : "Connected · checks for replies every 5 minutes"
                : data.configured.includes(p)
                  ? "OAuth ready"
                  : p === "Gmail" && !demo
                    ? "Connect a shared outreach mailbox using Google OAuth."
                    : p.toUpperCase() + "_CLIENT_ID and client secret required",
              p === "Gmail" &&
                admin &&
                server &&
                !demo &&
                !connected &&
                data.gmailSetup ? (
                <button
                  className="btn primary"
                  onClick={() => show({ type: "gmail" })}
                >
                  {data.configured.includes(p)
                    ? "Connect Gmail"
                    : "Set up Gmail"}
                </button>
              ) : admin && data.configured.includes(p) ? (
                <button
                  className="btn"
                  onClick={() =>
                    run(async () => {
                      const url = await api("oauth", {
                        provider: p,
                        disconnect: connected,
                      });
                      if (url) location.assign(url);
                      else await load();
                    })
                  }
                >
                  {connected ? "Disconnect" : "Connect"}
                </button>
              ) : (
                <Pill>{connected ? "Connected" : "Not connected"}</Pill>
              ),
            );
          })}
        </section>
        <section className="card padded">
          <h2>Vendor and job discovery</h2>
          {data.feeds.map((f) =>
            info(
              f.name,
              f.host +
                " · every " +
                f.minutes +
                " min · " +
                (f.last
                  ? stamp(f.last) + " · " + f.count + " new"
                  : "Waiting for first sync"),
              <Pill tone={f.result === "Success" ? "green" : "amber"}>
                {f.result || "Pending"}
              </Pill>,
            ),
          )}
          {["LinkedIn", "Dice", "Indeed", "Company websites", "Greenhouse"]
            .filter(
              (s) =>
                !data.feeds.some(
                  (f) => f.name === s || f.type === s.toLowerCase(),
                ),
            )
            .map((n) =>
              info(
                n,
                n === "Greenhouse"
                  ? "Add an approved company board token."
                  : n === "Company websites"
                    ? "Configure permitted JSON-LD or company contact pages."
                    : "Requires an authorized partner data feed.",
                <Pill>Not configured</Pill>,
              ),
            )}
          <p>
            Administrators configure SOURCE_FEEDS on the server. Source
            intervals respect the configured minimum. A manual sync checks all
            eligible feeds.
          </p>
        </section>
        <section className="card padded">
          <h2>Intelligence</h2>
          {info("Matching", data.model)}
          {info(
            "Draft generation",
            data.llm
              ? "LLM enabled · review before sending"
              : "Editable templates · configure LLM_URL and LLM_MODEL for generation",
          )}
          {info(
            "Email verification",
            demo
              ? "Simulated checks"
              : data.verify
                ? "Hunter email verifier"
                : "Domain and mail routing checks only. Configure HUNTER_KEY for mailbox verification.",
          )}
        </section>
      </div>
    );
  }
  function editor() {
    const d = draft,
      cand = d.kind === "candidate",
      job = d.kind === "job",
      vendor = d.kind === "vendor";
    const input = (
      key: string,
      label: string,
      type = "text",
      required = false,
      full = false,
    ) => (
      <label className={full ? "wide" : ""}>
        {label}
        {required ? " *" : ""}
        <input
          type={type}
          required={required}
          min={type === "number" ? 0 : undefined}
          maxLength={1500}
          step={type === "number" ? 0.5 : undefined}
          value={type === "datetime-local" ? toLocal(d[key]) : (d[key] ?? "")}
          onChange={(e) =>
            change({
              [key]:
                type === "datetime-local"
                  ? e.target.value
                    ? new Date(e.target.value).getTime()
                    : null
                  : e.target.value,
            })
          }
        />
      </label>
    );
    const sel = (
      key: string,
      label: string,
      options: (string | [string, string])[],
    ) => (
      <label>
        {label}
        <Select
          label={label}
          options={options}
          value={d[key]}
          change={(v) => change({ [key]: v })}
        />
      </label>
    );
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveProfiles([d]);
        }}
      >
        <div className="fields">
          {vendor && (
            <>
              {input("company", "Company", "text", true)}
              {input("contact", "Recruiter name")}
              {input("email", "Business email", "email")}
              {input("phone", "Phone", "tel")}
              {sel("type", "Company type", vendorTypes)}
              {sel("status", "Relationship status", statuses)}
              {input("url", "Source URL", "url")}
              {input("linkedin", "LinkedIn profile", "url")}
              {input("source", "Lead source")}
              {!d.stopped &&
                input("due", "Follow-up reminder", "datetime-local")}
              {d.type === "Prime vendor" && (
                <>
                  {input(
                    "proof",
                    "Reviewed evidence of prime status",
                    "text",
                    false,
                    true,
                  )}
                  <p className="wide">
                    Leave blank for an unverified lead. Enter a contract
                    reference or other reviewed evidence to confirm prime
                    status.
                  </p>
                </>
              )}
            </>
          )}
          {cand && (
            <>
              {input("name", "Full name", "text", true)}
              {input("title", "Job title")}
              {input("email", "Email", "email")}
              {input("phone", "Phone", "tel")}
              {sel("availability", "Availability", [
                "Available",
                "On hold",
                "Placed",
              ])}
              {input("availableDate", "Available from", "date")}
              {d.availability === "Placed" &&
                sel("placementJob", "Placement role", [
                  ["", "Unspecified"],
                  ...jobs.map(
                    (j) =>
                      [j.id, j.title + " · " + j.company] as [string, string],
                  ),
                ])}
            </>
          )}
          {job && (
            <>
              {input("title", "Job title", "text", true, true)}
              <label>
                Vendor
                <Select
                  label="Job vendor"
                  value={d.vendor}
                  options={[
                    ["", "Independent posting"],
                    ...vendors.map(
                      (v) => [v.id, v.company] as [string, string],
                    ),
                  ]}
                  change={(vendor) =>
                    change({
                      vendor,
                      company: map.get(vendor)?.company || "",
                      email: map.get(vendor)?.email || "",
                    })
                  }
                />
              </label>
              {input("company", "Company")}
              {sel("status", "Status", ["Open", "Closed"])}
              {sel("contract", "Contract", ["C2C", "W2", "Contract"])}
              {input("duration", "Duration")}
              {input("posted", "Posted", "datetime-local")}
              {input("source", "Source")}
              {input("url", "Posting URL", "url")}
              {input("email", "Recruiter email", "email", false, true)}
            </>
          )}
          {!vendor && (
            <>
              {input(
                "skills",
                "Skills, separated by commas",
                "text",
                true,
                true,
              )}
              {input("location", "Location")}
              {input("years", "Experience (years)", "number")}
              {input("authorization", "Work authorization")}
              {input(
                "rate",
                job ? "Hourly budget ($)" : "Expected rate ($/hr)",
                "number",
              )}
            </>
          )}
          <label className="wide">
            Notes
            <textarea
              value={d.notes || ""}
              rows={2}
              onChange={(e) => change({ notes: e.target.value })}
            />
          </label>
        </div>
        <footer>
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy}>
            Save {cand ? "candidate" : job ? "job" : "vendor"}
          </button>
        </footer>
      </form>
    );
  }
  function detail(r: Row) {
    const job = r.kind === "job",
      v = r.kind === "vendor",
      mail = r.kind === "email",
      vendor = v ? r : map.get(r.vendor);
    const fields = job
      ? "company contract status location rate years duration authorization email source posted"
      : v
        ? "contact email phone type status verification source proof due"
        : mail
          ? "to template status provider sent responded"
          : "title email phone availability availableDate years location rate authorization";
    const history = records
      .filter(
        (x) =>
          (x.kind === "email" || x.kind === "event") &&
          (v ? x.vendor === r.id : job ? x.job === r.id : x.candidate === r.id),
      )
      .sort((a, b) => b.created - a.created);
    return (
      <div className="stack">
        <div className="detailHead">
          {job || v ? (
            <Firm name={r.company} />
          ) : mail ? (
            <Mail />
          ) : (
            <Avatar name={r.name} />
          )}
          <div>
            <h2>{title(r)}</h2>
            <p>{sub(r)}</p>
          </div>
        </div>
        {v && (
          <div className="flex gap-2">
            <Pill
              tone={r.proof && r.type === "Prime vendor" ? "green" : "amber"}
            >
              {r.proof && r.type === "Prime vendor"
                ? "Confirmed prime"
                : "Unverified lead"}
            </Pill>
            {(r.optOut || r.stopped || r.bounced) && (
              <Pill tone="red">
                {r.optOut
                  ? "Opted out"
                  : r.bounced
                    ? "Bounced"
                    : "Follow-ups stopped"}
              </Pill>
            )}
          </div>
        )}
        <div className="details">
          {fields.split(" ").map((k) => (
            <div key={k}>
              <small>
                {(
                  {
                    years: "Experience",
                    proof: "Prime evidence",
                    authorization: "Work authorization",
                    due: "Follow-up",
                    availableDate: "Available from",
                    verification: "Email check",
                  } as any
                )[k] || k}
              </small>
              {!r[k]
                ? "—"
                : ["posted", "sent", "responded", "due"].includes(k)
                  ? stamp(r[k])
                  : k === "rate"
                    ? money(r[k])
                    : k === "years"
                      ? r[k] + " yrs"
                      : r[k]}
            </div>
          ))}
        </div>
        {r.skills && (
          <div className="flex gap-2 flex-wrap">
            {split(r.skills).map((s) => (
              <Pill key={s} tone="purple">
                {s}
              </Pill>
            ))}
          </div>
        )}
        {r.directOnly ? (
          <div className="hint">
            Direct applicants only. This employer excludes agency submissions.
            Matching and submission are disabled for this posting.
          </div>
        ) : (
          r.notes && <p className="pre">{r.notes}</p>
        )}
        {["url", "linkedin"]
          .filter((k) => r[k]?.startsWith("https://"))
          .map((k) => (
            <a
              key={k}
              className="link flex gap-2"
              target="_blank"
              rel="noreferrer"
              href={r[k]}
            >
              {k === "linkedin"
                ? "LinkedIn profile"
                : job
                  ? "Original posting"
                  : "Source page"}{" "}
              <ExternalLink size={15} />
            </a>
          ))}
        {mail && (
          <>
            <p className="pre">{r.body}</p>
            {r.reply && <div className="hint">Reply · {r.reply}</div>}
            {vendor && link("View vendor history", () => open(vendor))}
          </>
        )}
        {can && (
          <div className="flex gap-2 flex-wrap">
            {!mail && (
              <button className="btn" onClick={() => edit(r)}>
                <PenLine />
                Edit
              </button>
            )}
            {mail && r.status === "Draft" && (
              <button
                className="btn primary"
                onClick={() =>
                  compose(vendor, r.template, undefined, undefined, r)
                }
              >
                Review draft
              </button>
            )}
            {v && r.email && (
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    let result;
                    if (demo) {
                      result = "Demo check";
                      apply([{ ...r, verification: result }]);
                    } else {
                      result = await api("verify", { id: r.id });
                      await load();
                    }
                    close();
                    announce("Email · " + result);
                  })
                }
              >
                <ShieldCheck />
                Check email
              </button>
            )}
            {vendor && !mail && !r.directOnly && !blocked(records, vendor) && (
              <button
                className="btn primary"
                onClick={() =>
                  compose(
                    vendor,
                    job
                      ? templates[1]
                      : v && r.due
                        ? templates[2]
                        : templates[0],
                    job ? r : undefined,
                  )
                }
              >
                <Mail />
                Compose email
              </button>
            )}
            {v && (
              <Select
                label="Record outcome"
                value=""
                options={[
                  ["", "Log outcome"],
                  "Replied",
                  "Interested",
                  "Bounced",
                  "Opted out",
                  ...(r.due ? ["Done"] : []),
                ]}
                change={(s) =>
                  s && show({ type: "outcome", row: r, action: s })
                }
              />
            )}
          </div>
        )}
        {!v && !mail && !r.directOnly && (
          <div>
            <h3>{job ? "Recommended candidates" : "Matching jobs"}</h3>
            {matchRows(
              matches
                .filter((m) => (job ? m.job === r.id : m.candidate === r.id))
                .slice(0, 10),
              !job,
            )}
          </div>
        )}
        {!mail && (
          <div>
            <h3>{v ? "Contact history" : "Submission history"}</h3>
            {!history.length ? (
              <p>No activity recorded yet.</p>
            ) : (
              history.map((x) => (
                <div className="history" key={x.id}>
                  {x.kind === "email" ? (
                    link(x.subject + " · " + x.status, () => open(x))
                  ) : (
                    <span>{x.action}</span>
                  )}
                  <small>{stamp(x.created)}</small>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }
  function composeForm() {
    const v = map.get(draft.vendor)!,
      j = map.get(draft.job),
      c = map.get(draft.candidate),
      submission = draft.template === templates[1];
    const pick = (s: string, k: string, list: Row[]) => (
      <label>
        {s}
        <Select
          label={s}
          required
          options={[
            ["", "Select " + s.toLowerCase()],
            ...list.map(
              (r) =>
                [r.id, title(r) + " · " + (sub(r) || r.email || "")] as [
                  string,
                  string,
                ],
            ),
          ]}
          value={draft[k]}
          change={(value) => template({ [k]: value })}
        />
      </label>
    );
    const stop =
      blocked(records, v) || (draft.template === "Follow-up" && v?.stopped);
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
              "send",
          );
        }}
      >
        <div className="fields">
          <label>
            Template
            <Select
              label="Template"
              value={draft.template}
              options={templates}
              change={(templateName) => template({ template: templateName })}
            />
          </label>
          {pick("Vendor", "vendor", vendors)}
          <div className="wide hint">
            {stop ? "Contact suppressed or missing email." : "To · " + v?.email}
            {demo ? " · Demo only. No email will be delivered." : ""}
          </div>
          {submission && (
            <>
              {pick(
                "Job",
                "job",
                jobs.filter((j) => j.status === "Open" && !j.directOnly),
              )}
              {pick(
                "Candidate",
                "candidate",
                candidates.filter((c) => c.availability === "Available"),
              )}
            </>
          )}
          <label className="wide">
            Subject
            <input
              required
              value={draft.subject}
              onChange={(e) => change({ subject: e.target.value })}
            />
          </label>
          <label className="wide">
            Message
            <textarea
              required
              value={draft.body}
              rows={9}
              onChange={(e) => change({ body: e.target.value })}
            />
          </label>
          {data.llm && (
            <button
              type="button"
              className="btn wide"
              onClick={() =>
                run(async () =>
                  change(
                    await api("generate", {
                      template: draft.template,
                      firstName: v.contact?.split(" ")[0],
                      company: v.company,
                      title: j?.title,
                      skills: c?.skills,
                      years: c?.years,
                      sender: me.name,
                    }),
                  ),
                )
              }
            >
              <Sparkles />
              Generate with configured LLM
            </button>
          )}
          <label>
            Mailbox
            <Select
              label="Mailbox"
              options={
                demo
                  ? ["Simulated"]
                  : data.mail.length
                    ? data.mail
                    : ["Not connected"]
              }
              value={draft.provider}
              change={(provider) => change({ provider })}
            />
          </label>
          <label>
            Follow-up reminder
            <Select
              label="Reminder"
              options={
                v?.stopped
                  ? [["0", "Stopped"]]
                  : [
                      ["0", "Off"],
                      ["1", "In 1 day"],
                      ["3", "In 3 days"],
                      ["5", "In 5 days"],
                      ["7", "In 7 days"],
                    ]
              }
              value={draft.delay}
              change={(delay) => change({ delay: +delay })}
            />
          </label>
        </div>
        <footer>
          <button className="btn" value="save" disabled={busy}>
            Save draft
          </button>
          <button className="btn primary" disabled={busy || stop} value="send">
            <Send />
            {demo ? "Approve demo send" : "Approve & send"}
          </button>
        </footer>
      </form>
    );
  }
  function modalBody() {
    if (!modal) return null;
    const { type, row, m, kind } = modal;
    if (type === "edit") return editor();
    if (type === "compose") return composeForm();
    if (type === "detail") return detail(row!);
    if (type === "outcome")
      return (
        <>
          <p>
            Record “{modal.action}” for {row!.company}? This clears the pending
            reminder.
            {modal.action !== "Done" ? " Future follow-ups will stop." : ""}
          </p>
          <footer>
            <button className="btn" onClick={() => open(row)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => outcome(row!, modal.action!)}
            >
              Confirm
            </button>
          </footer>
        </>
      );
    if (type === "match" && m) {
      const c = map.get(m.candidate)!,
        j = map.get(m.job)!,
        v = map.get(j.vendor);
      return (
        <div className="stack">
          <div className="between">
            <button onClick={() => open(c)} className="person">
              <Avatar name={c.name} />
              <span>
                <strong>{c.name}</strong>
                <small>{c.title}</small>
              </span>
            </button>
            <Score n={m.score} />
          </div>
          {link(j.title + " · " + j.company, () => open(j))}
          <div className="hint">
            {data.model} · {m.reasons.join(" · ")}
          </div>
          <div>
            <h3>Matched skills</h3>
            <div className="flex flex-wrap gap-2">
              {m.matched.map((s) => (
                <Pill tone="green" key={s}>
                  {s}
                </Pill>
              ))}
              {!m.matched.length && "None"}
            </div>
          </div>
          <div>
            <h3>Missing skills</h3>
            <p>{m.missing.join(", ") || "All listed skills matched"}</p>
          </div>
          <Table heads={["Review", "Candidate", "Requirement"]}>
            {["years", "location", "rate", "authorization"].map((k) => (
              <tr key={k}>
                <td className="capitalize">{k}</td>
                <td>{c[k] || "—"}</td>
                <td>{j[k] || "—"}</td>
              </tr>
            ))}
          </Table>
          {can &&
            (v?.email ? (
              <button
                className="btn primary"
                onClick={() => compose(v, templates[1], j, c)}
              >
                <Send />
                Draft submission
              </button>
            ) : (
              <button className="btn" onClick={() => edit(v || j)}>
                Add vendor contact
              </button>
            ))}
        </div>
      );
    }
    if (type === "import")
      return (
        <div className="stack">
          <p>
            {kind === "candidate"
              ? "Upload one text-based PDF résumé or a CSV or XLSX hotlist."
              : "Import authorized company and recruiter contacts from CSV or XLSX."}{" "}
            Up to 500 rows and 8 MB. {demo ? "Use sample data only." : ""}
          </p>
          <label className="drop">
            <FileUp size={28} />
            Choose a file
            <input
              type="file"
              accept={kind === "candidate" ? ".csv,.xlsx,.pdf" : ".csv,.xlsx"}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  run(async () => {
                    const rows = await readFile(f, kind!);
                    if (rows.length === 1) edit(rows[0]);
                    else show({ ...modal, rows });
                  });
              }}
            />
          </label>
          {link("Download CSV template", () => sample(kind!))}
          {modal.rows && (
            <>
              <h3>{modal.rows.length} records to review</h3>
              <div className="preview">
                {modal.rows.map((r) => (
                  <div key={r.id}>
                    <strong>{title(r)}</strong> · {r.email || r.skills}
                  </div>
                ))}
              </div>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => saveProfiles(modal.rows!)}
              >
                Import and skip duplicates
              </button>
            </>
          )}
        </div>
      );
    if (type === "gmail" && !demo && admin && server) {
      const ready = data.configured.includes("Gmail");
      const url = data.callback || location.origin + "/api/oauth/return";
      return (
        <div className="stack">
          <div className="hint">
            Use a dedicated staffing mailbox. Workspace recruiters can send
            approved messages from it. Google will ask for send, read-only and
            offline access for reply and bounce checks.
          </div>
          {ready && (
            <button
              className="btn primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const target = await api("oauth", { provider: "Gmail" });
                  location.assign(target);
                })
              }
            >
              <Mail />
              Continue with Google
            </button>
          )}
          <div>
            <h3>{ready ? "Replace OAuth client" : "Set up a web client"}</h3>
            <p>
              In the same Google Cloud project,{" "}
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
              >
                enable Gmail API
              </a>
              , configure the{" "}
              <a
                className="link"
                href="https://console.cloud.google.com/auth/audience"
                target="_blank"
                rel="noreferrer"
              >
                consent audience
              </a>{" "}
              and create a{" "}
              <a
                className="link"
                href="https://console.cloud.google.com/auth/clients"
                target="_blank"
                rel="noreferrer"
              >
                Web application OAuth client
              </a>
              . Add your mailbox as a test user if required.
            </p>
          </div>
          <label>
            Authorized redirect URI
            <input
              value={url}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <p>
            Register the exact URI above. Download the web client JSON from
            Google. VendorConnect stores the client ID and secret encrypted on
            this server. Keep the original file private.
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const file = new FormData(e.currentTarget).get("client") as File;
              run(async () => {
                if (!file || file.size > 32768)
                  throw Error("Select the downloaded Google client JSON.");
                let web;
                try {
                  web = JSON.parse(await file.text())?.web;
                } catch {}
                if (!web?.client_id || !web?.client_secret)
                  throw Error(
                    "Choose Google’s Web application JSON. Desktop credentials and API keys are incompatible.",
                  );
                await api("oauth/gmail/configure", {
                  client_id: web.client_id,
                  client_secret: web.client_secret,
                  redirect_uris: web.redirect_uris,
                });
                await load();
                dialog.current?.scrollTo(0, 0);
              });
            }}
          >
            <label className="drop">
              Google OAuth client JSON
              <input
                name="client"
                type="file"
                required
                accept=".json,application/json"
              />
            </label>
            <button className={ready ? "btn" : "btn primary"} disabled={busy}>
              {ready ? "Replace client" : "Save client securely"}
            </button>
          </form>
        </div>
      );
    }
    if (type === "mode")
      return (
        <div className="stack">
          {demo ? (
            <>
              <p>
                This demo uses fictional contacts and simulated activity.
                Changes are kept in this tab. Email delivery and external sync
                are off. Use sample data only.
              </p>
              {server ? (
                <button
                  className="btn primary"
                  onClick={() => show({ type: "login" })}
                >
                  <LogIn />
                  Sign in to live workspace
                </button>
              ) : (
                <div className="hint">
                  To use your own data, accounts and integrations, follow the{" "}
                  <a href="https://github.com/upmanyu2004/vendorconnect-ai#run-the-full-workspace"
                    target="_blank" rel="noopener noreferrer">Docker setup guide</a>.
                </div>
              )}
              <button
                className="btn"
                onClick={() => {
                  if (confirm("Discard demo edits in this tab?")) {
                    reset(seed());
                    go("Dashboard");
                  }
                }}
              >
                Reset demo data
              </button>
            </>
          ) : (
            <>
              <p>
                Signed in as {me.email}. Live workspace records are stored
                separately from the demo.
              </p>
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    await api("logout", {});
                    switchDemo();
                  })
                }
              >
                Sign out to demo
              </button>
            </>
          )}
        </div>
      );
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => {
            await api(type, values);
            if (type === "login") {
              await load();
              go(
                ["#Integrations", "#Gmail"].includes(location.hash)
                  ? "Integrations"
                  : "Dashboard",
              );
            }
            if (type === "team") setTeam(await api("team"));
            close();
            announce("Saved");
          });
        }}
      >
        {type === "team" && (
          <>
            <label>
              Name
              <input required name="name" />
            </label>
            <label>
              Role
              <select name="role">
                <option>Recruiter</option>
                <option>Viewer</option>
                <option>Admin</option>
              </select>
            </label>
          </>
        )}
        {type === "password" ? (
          <label>
            Current password
            <input type="password" required name="old" />
          </label>
        ) : (
          <label>
            Email
            <input type="email" required name="email" />
          </label>
        )}
        <label>
          {type === "password" ? "New password" : "Password"}
          <input
            type="password"
            required
            name="password"
            minLength={type === "login" ? 1 : 14}
          />
        </label>
        <button className="btn primary" disabled={busy}>
          {type === "login" ? "Sign in" : "Save"}
        </button>
      </form>
    );
  }
  const labels: Record<string, string> = {
    gmail: "Connect Gmail",
    mode: demo ? "Demo workspace" : "Live workspace",
    compose: "Review email",
    import: "Import " + (modal?.kind === "vendor" ? "vendors" : "candidates"),
    detail: modal?.row?.kind + " details",
    match: "Match breakdown",
    outcome: "Record outcome",
    login: "Sign in",
    team: "Create account",
    password: "Change password",
    edit: (map.has(draft.id) ? "Edit " : "Add ") + draft.kind,
  };
  const [narrow, setNarrow] = useState(window.innerWidth < 571);
  useEffect(() => {
    const resize = () => setNarrow(window.innerWidth < 571);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const isDash = page === "Dashboard";
  const addBtn = (name: string, fn: () => void, Icon = Plus) => (
    <button className="btn primary" onClick={fn}>
      <Icon size={18} />
      {name}
    </button>
  );
  return (
    <div
      className={
        "app " + (collapse ? "collapsed " : "") + (mobile ? "mobile " : "")
      }
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest(".pop")) setMenu("");
      }}
    >
      {mobile && <div className="shade" onClick={() => setMobile(false)} />}
      <aside>
        <button className="brand" onClick={() => go("Dashboard")}>
          <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
          <span>
            VendorConnect <em>AI</em>
          </span>
        </button>
        <div className="navbody">
          {nav.map(([name, Icon], i) => (
            <div key={name} className={i === 8 ? "bottomnav" : ""}>
              {[0, 5, 8].includes(i) && (
                <div className="cap">
                  {i === 0 ? "Workspace" : i === 5 ? "Engagement" : "System"}
                </div>
              )}
              <button
                title={name}
                className={"navitem " + (name === page ? "active" : "")}
                onClick={() => go(name)}
              >
                <Icon size={19} />
                <span>{name}</span>
                {i === 6 && follow.length > 0 && <b>{follow.length}</b>}
              </button>
            </div>
          ))}
        </div>
        <button
          className="sideaccount"
          aria-hidden="true"
          onClick={() => go("Settings")}
        >
          <Avatar name={me.name} />
          <span>
            <strong>{me.name}</strong>
            <small>{me.role === "Admin" ? "Administrator" : me.role}</small>
          </span>
          <MoreHorizontal size={18} />
        </button>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="icon desktop"
            aria-label="Toggle sidebar"
            onClick={() => setCollapse(!collapse)}
          >
            <PanelLeft size={19} />
          </button>
          <button
            className="icon mobileonly"
            aria-label="Open menu"
            onClick={() => setMobile(true)}
          >
            <Menu size={21} />
          </button>
          <i className="divider" />
          <div className="pop searchbar">
            <Search size={19} />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setMenu("Search");
              }}
              placeholder={
                narrow ? "Search" : "Search jobs, vendors, candidates..."
              }
              aria-label="Search workspace"
              onFocus={() => setMenu("Search")}
              onClick={() => setMenu("Search")}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchRows[0]) open(searchRows[0]);
              }}
            />
            <kbd>Ctrl K</kbd>
            {menu === "Search" && (
              <div className="dropdown left">
                <div className="cap">
                  {search ? "Search results" : "Recent jobs"}
                </div>
                {searchRows.map((r) => (
                  <button key={r.id} onClick={() => open(r)}>
                    <span className="grow">
                      <strong>{title(r)}</strong>
                      <small>{sub(r)}</small>
                    </span>
                    <Pill>{r.kind}</Pill>
                  </button>
                ))}
                {!searchRows.length && <Empty />}
              </div>
            )}
          </div>
          <div className="grow" />
          <button
            className={"mode " + (demo ? "" : "live")}
            onClick={() => show({ type: "mode" })}
          >
            <Database size={14} />
            {demo ? "Demo data" : "Live data"}
            <ChevronDown size={13} />
          </button>
          <i className="divider" />
          <div className="pop">
            <button
              className="icon bell"
              aria-label="Notifications"
              onClick={() => toggle("bell")}
            >
              <Bell size={21} />
              {due.length > 0 && <b />}
            </button>
            {menu === "bell" && (
              <div className="dropdown notifications">
                <h3>Notifications</h3>
                {due.slice(0, 6).map((v) => (
                  <button key={v.id} onClick={() => open(v)}>
                    <Clock3 size={16} />
                    {v.contact || v.company} · Follow-up due
                  </button>
                ))}
                {!due.length && <p>All caught up</p>}
              </div>
            )}
          </div>
          <div className="pop userpop">
            <button
              className="user"
              aria-label="Account menu"
              onClick={() => toggle("user")}
            >
              <Avatar name={me.name} />
              <ChevronDown size={15} />
            </button>
            {menu === "user" && (
              <div className="dropdown">
                <button onClick={() => go("Settings")}>
                  <Settings />
                  Settings
                </button>
                <button onClick={() => show({ type: "mode" })}>
                  <Database />
                  Workspace
                </button>
                {demo && server && (
                  <button onClick={() => show({ type: "login" })}>
                    <LogIn />
                    Sign in
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
        <main>
          <div className="heading">
            <div>
              <h1>{page}</h1>
              {isDash && (
                <button className="updated" onClick={sync}>
                  <RefreshCw className={busy ? "animate-spin" : ""} size={13} />
                  Updated {ago(updated).toLowerCase()}
                </button>
              )}
            </div>
            <div className="actions">
              {(isDash || page === "Reports") && dateSelect}
              {isDash && can && (
                <div className="pop">
                  <button
                    className="btn primary quick"
                    onClick={() => toggle("quick")}
                  >
                    <Plus size={19} />
                    Quick add
                    <ChevronDown size={15} />
                  </button>
                  {menu === "quick" && (
                    <div className="dropdown">
                      <button onClick={() => edit(blank("job"))}>
                        <BriefcaseBusiness />
                        Add job
                      </button>
                      <button onClick={() => edit(blank("vendor"))}>
                        <Building2 />
                        Add vendor
                      </button>
                      <button onClick={() => edit(blank("candidate"))}>
                        <UserPlus />
                        Add candidate
                      </button>
                      <button
                        onClick={() =>
                          show({ type: "import", kind: "candidate" })
                        }
                      >
                        <FileUp />
                        Import hotlist
                      </button>
                      <button onClick={() => compose()}>
                        <MailPlus />
                        Compose email
                      </button>
                    </div>
                  )}
                </div>
              )}
              {can && (page === "Vendors" || page === "Candidates") && (
                <button
                  className="btn"
                  onClick={() =>
                    show({
                      type: "import",
                      kind: page === "Vendors" ? "vendor" : "candidate",
                    })
                  }
                >
                  <FileUp />
                  Import
                </button>
              )}
              {can &&
                ["Jobs", "Vendors", "Candidates"].includes(page) &&
                addBtn("Add " + page.toLowerCase().slice(0, -1), () =>
                  edit(
                    blank(
                      page === "Jobs"
                        ? "job"
                        : page === "Vendors"
                          ? "vendor"
                          : "candidate",
                    ),
                  ),
                )}
              {can &&
                page === "Outreach" &&
                addBtn("Compose email", () => compose(), MailPlus)}
              {page === "Reports" &&
                addBtn(
                  "Export all",
                  () => run(() => exportBook(data, "All", demo)),
                  Download,
                )}
              {page === "Integrations" &&
                admin &&
                addBtn("Sync now", sync, RefreshCw)}
            </div>
          </div>
          {error && !modal && <div className="error">{error}</div>}
          {pageBody()}
        </main>
      </div>
      <dialog
        ref={dialog}
        onCancel={close}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <div className="dialogbody">
          <div className="between dialogtitle">
            <h2>{labels[modal?.type || ""]}</h2>
            <button className="icon" aria-label="Close" onClick={close}>
              <X size={21} />
            </button>
          </div>
          {modalBody()}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {busy && <div className="processing">Working…</div>}
        </div>
      </dialog>
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          {notice}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
