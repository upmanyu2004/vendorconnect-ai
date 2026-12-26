import { useState, type ReactNode } from "react";
import {
  BriefcaseBusiness,
  Building2,
  UsersRound,
  Sparkles,
  Mail,
  MapPin,
  ChevronRight,
  CalendarDays,
  Check,
  TrendingUp,
  Ellipsis,
  Clock3,
} from "lucide-react";
import {
  day,
  Row,
  State,
  pending,
  start,
  when,
  initials,
  money,
  ago,
  stamp,
  Match,
} from "./domain";

export function Avatar({ name = "", i = 0 }: { name: string; i?: number }) {
  return <span className={"avatar tone" + (i % 5)}>{initials(name)}</span>;
}
export function Firm({ name = "" }: { name: string }) {
  const idx = [
    "Apex Systems",
    "Insight Global",
    "TEKsystems",
    "Kforce",
    "Collabera",
  ].indexOf(name);
  return (
    <span className={"firm firm" + idx}>
      {idx < 0 ? (
        initials(name)
      ) : (
        <svg viewBox="0 0 32 32">
          {
            [
              <g fill="#1764ec">
                <path d="M2 27 15 4h5L8 27zM14 27l7-14 9 14h-6l-3-5-2 5Z" />
              </g>,
              <g
                fill="none"
                strokeWidth="3.4"
                stroke="#f47732"
                transform="rotate(-32 16 16)"
              >
                <ellipse cx="16" cy="16" rx="13" ry="8" />
                <path d="M9 16h14" />
              </g>,
              <g fill="#10a0b4">
                <path d="M1 6h30L18 14H8zM9 17h14L9 28Z" />
                <path fill="#056096" d="M15 17H9v11Z" />
              </g>,
              <path
                fill="#2769be"
                d="M6 4h6v24H6zm7 12L23 4h7L20 16l10 12h-7Z"
              />,
              <g fill="none" strokeWidth="6">
                <path stroke="#ef464e" d="M26 10a11 11 0 1 0 0 12" />
                <path stroke="#f89d25" d="M7 22a11 11 0 0 0 19 0" />
              </g>,
            ][idx]
          }
        </svg>
      )}
    </span>
  );
}
export function Pill({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"pill " + tone}>{children}</span>;
}
export function Score({ n }: { n: number }) {
  return (
    <span
      className={"score " + (n >= 80 ? "green" : n >= 60 ? "purple" : "amber")}
    >
      <Sparkles size={14} />
      {n}%
    </span>
  );
}
export function Empty({
  text = "No records found",
  children,
}: {
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div>{text}</div>
      {children}
    </div>
  );
}
export function Table({
  heads,
  children,
}: {
  heads: string[];
  children: ReactNode;
}) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {heads.map((x, i) => (
              <th key={i}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function JobTable({
  list,
  matches,
  open,
}: {
  list: Row[];
  matches: Match[];
  open: (r: Row) => void;
}) {
  const best = new Map<string, number>();
  for (const m of matches) if (!best.has(m.job)) best.set(m.job, m.score);
  return list.length ? (
    <Table
      heads={[
        "Job title",
        "Location",
        "Rate",
        "Contract",
        "Posted",
        "Top match",
        "",
      ]}
    >
      {list.map((j) => (
        <tr key={j.id} onClick={() => open(j)}>
          <td>
            <button className="person">
              <Firm name={j.company} />
              <span>
                <strong>{j.title}</strong>
                <small>{j.company || j.source}</small>
              </span>
            </button>
          </td>
          <td>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={15} />
              {j.location || "Unspecified"}
            </span>
          </td>
          <td>{money(j.rate)}</td>
          <td>
            <Pill tone={j.contract === "C2C" ? "purple" : "gray"}>
              {j.status === "Closed"
                ? "Closed"
                : j.directOnly
                  ? "C2C · Direct only"
                  : j.contract}
            </Pill>
          </td>
          <td title={j.posted ? stamp(j.posted) : ""}>{ago(j.posted)}</td>
          <td>
            {best.has(j.id) ? (
              <Score n={best.get(j.id)!} />
            ) : (
              <span className="muted">—</span>
            )}
          </td>
          <td>
            <Ellipsis size={19} />
          </td>
        </tr>
      ))}
    </Table>
  ) : (
    <Empty text="No requirements found" />
  );
}
function curve(data: number[], w: number, h: number, max: number) {
  const step = w / (data.length - 1);
  return data
    .map((v, i) => {
      const x = i * step,
        y = h - (h * v) / max,
        prev = h - (h * data[i - 1]) / max;
      return i
        ? "C" +
            (x - step * 0.54) +
            " " +
            prev +
            " " +
            (x - step * 0.46) +
            " " +
            y +
            " " +
            x +
            " " +
            y
        : "M0 " + y;
    })
    .join(" ");
}
function Spark({ idx, data }: { idx: number; data: number[] }) {
  const path = curve(data, 110, 42, Math.max(...data, 1)),
    id = "spark" + idx;
  return (
    <svg
      aria-hidden
      className="spark"
      viewBox="0 -3 110 49"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + " L110 46 L0 46 Z"} fill={"url(#" + id + ")"} />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function summary(records: Row[], n: number, end = start(1)) {
  const dates = Array.from({ length: n }, (_, i) => end - (n - i) * day);
  const sent = dates.map(() => 0),
    replies = dates.map(() => 0);
  let placements = 0;
  for (const r of records) {
    const a = Math.floor((r.sent - dates[0]) / day),
      b = Math.floor((r.responded - dates[0]) / day);
    if (r.kind === "email" && a >= 0 && a < n) sent[a]++;
    if (r.kind === "email" && b >= 0 && b < n) replies[b]++;
    if (r.action === "Placement" && r.created >= dates[0] && r.created < end)
      placements++;
  }
  const sum = (ar: number[]) => ar.reduce((a, b) => a + b, 0);
  return {
    dates,
    sent,
    replies,
    placements,
    total: sum(sent),
    responses: sum(replies),
    rate: sum(sent) ? ((sum(replies) / sum(sent)) * 100).toFixed(1) + "%" : "—",
  };
}
export function Outreach({ records, days }: { records: Row[]; days: number }) {
  const stats = summary(records, days),
    [hover, setHover] = useState(-1),
    [visible, setVisible] = useState([true, true]);
  const { sent, replies, dates } = stats;
  const lines = [sent, replies],
    colors = ["#6554ee", "#15b89d"];
  const max = Math.max(4, ...lines.flatMap((v, i) => (visible[i] ? v : []))),
    unit = max <= 12 ? 1 : max <= 40 ? 5 : 25;
  const cap = Math.ceil(max / (unit * 4)) * unit * 4;
  const index = hover < days ? hover : -1;
  return (
    <section className="card outreach">
      <div className="between">
        <h2>Outreach activity</h2>
        <div className="legend">
          {["Emails sent", "Responses"].map((l, i) => (
            <button
              key={l}
              onClick={() =>
                setVisible(visible.map((v, k) => (k === i ? !v : v)))
              }
              style={{ opacity: visible[i] ? 1 : 0.42 }}
            >
              <i style={{ background: colors[i] }} />
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="stats">
        {[stats.total, stats.responses, stats.rate, stats.placements].map(
          (n, i) => (
            <div key={i}>
              <strong>{n}</strong>
              <small>
                {["Emails sent", "Responses", "Response rate", "Placements"][i]}
              </small>
            </div>
          ),
        )}
      </div>
      <div
        className="plot"
        onMouseLeave={() => setHover(-1)}
        onPointerMove={(e) => {
          let b = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - b.left) / b.width) * (days - 1)));
        }}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} className="gridline" style={{ bottom: n * 25 + "%" }}>
            <span>{(cap * n) / 4}</span>
          </div>
        ))}
        <svg
          viewBox="0 0 600 160"
          preserveAspectRatio="none"
          role="img"
          aria-label="Daily emails and responses"
        >
          {lines.map((a, i) => {
            const p = curve(a, 600, 160, cap);
            return (
              visible[i] && (
                <g key={i}>
                  <defs>
                    <linearGradient id={"area" + i} x1="0" x2="0" y1="0" y2="1">
                      <stop
                        stopColor={colors[i]}
                        stopOpacity={i ? 0.17 : 0.23}
                      />
                      <stop
                        offset="1"
                        stopColor={colors[i]}
                        stopOpacity=".01"
                      />
                    </linearGradient>
                  </defs>
                  <path
                    d={p + " L600 160 L0 160 Z"}
                    fill={"url(#area" + i + ")"}
                  />
                  <path
                    d={p}
                    fill="none"
                    stroke={colors[i]}
                    strokeLinecap="round"
                    strokeWidth="2.65"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )
            );
          })}
        </svg>
        {dates.map((date, i) => (
          <div
            key={i}
            style={{ left: (i / (days - 1)) * 100 + "%" }}
            className="tick"
          >
            {(days === 7 ||
              i % Math.ceil((days - 1) / 6) === 0 ||
              i === days - 1) && <small>{when(date)}</small>}
            {lines.map(
              (a, k) =>
                visible[k] &&
                (days <= 7 || index === i) && (
                  <i
                    key={k}
                    style={{
                      bottom: (a[i] / cap) * 100 + "%",
                      background: colors[k],
                    }}
                  />
                ),
            )}
          </div>
        ))}
        {index >= 0 && (
          <div
            className="tooltip"
            style={{
              left:
                "clamp(62px," + (index / (days - 1)) * 100 + "%,100% - 60px)",
            }}
          >
            {when(dates[index])}
            <br />
            {sent[index]} sent · {replies[index]} replies
          </div>
        )}
      </div>
    </section>
  );
}
export function Dashboard({
  data,
  days,
  go,
  open,
  compose,
  demo,
}: {
  data: State;
  days: number;
  go: (s: string, f?: string) => void;
  open: (r: Row) => void;
  compose: (v: Row) => void;
  demo: boolean;
}) {
  const { records, matches } = data;
  const [c2c, setC2c] = useState(true);
  const jobs = records
    .filter((r) => r.kind === "job" && r.status === "Open")
    .sort((a, b) => b.posted - a.posted);
  const follow = pending(records);
  const recent = start(1 - days),
    byId = new Map(records.map((r) => [r.id, r]));
  const groups = [
    jobs,
    records.filter((r) => r.kind === "vendor"),
    records.filter(
      (r) => r.kind === "candidate" && r.availability === "Available",
    ),
    matches
      .filter((m) => m.score >= 80)
      .map((m) => ({
        created: Math.max(
          byId.get(m.job)!.created,
          byId.get(m.candidate)!.created,
        ),
      })),
  ];
  const waves = [
    [6, 12, 11, 18, 15, 21, 19, 28, 25, 33, 36],
    [8, 7, 14, 12, 20, 16, 25, 24, 31, 27, 37],
    [7, 12, 10, 19, 17, 16, 26, 21, 30, 28, 38],
    [8, 17, 15, 12, 24, 21, 29, 25, 35, 29, 39],
  ];
  return (
    <div className="dash">
      <div className="kpis">
        {[
          "Open jobs",
          "Total vendors",
          "Available candidates",
          "AI matches",
        ].map((label, i) => {
          const Icon = [BriefcaseBusiness, Building2, UsersRound, Sparkles][i],
            count = groups[i].length,
            added = groups[i].filter((r) => r.created >= recent).length;
          const series = demo
            ? waves[i]
            : Array.from(
                { length: days },
                (_, j) =>
                  groups[i].filter(
                    (r) =>
                      r.created >= recent + day * j &&
                      r.created < recent + day * (j + 1),
                  ).length,
              );
          return (
            <button
              className={"card kpi k" + i}
              key={i}
              onClick={() =>
                go(
                  ["Jobs", "Vendors", "Candidates", "AI Matches"][i],
                  ["Open", "All", "Available", "80%+"][i],
                )
              }
            >
              <div>
                <span className="iconTile">
                  <Icon size={19} />
                </span>
                {label}
              </div>
              <strong>{count.toLocaleString()}</strong>
              <div className="growth">
                <span>
                  <TrendingUp size={14} />+{added}
                </span>
                in {days} days
              </div>
              <Spark idx={i} data={series} />
            </button>
          );
        })}
      </div>
      <div className="middle">
        <Outreach records={records} days={days} />
        <section className="card follow">
          <div className="between">
            <h2>
              Follow-ups <b>{follow.length}</b>
            </h2>
            <button className="link" onClick={() => go("Follow-ups")}>
              View all
            </button>
          </div>
          {!follow.length && <Empty text="No pending follow-ups" />}
          {follow.slice(0, 4).map((v, i) => (
            <div key={v.id} className="followrow">
              <button className="person" onClick={() => open(v)}>
                <Avatar name={v.contact || v.company} i={i} />
                <span>
                  <strong>{v.contact || v.company}</strong>
                  <small>{v.company}</small>
                </span>
              </button>
              <span className={v.due < Date.now() ? "late" : "time"}>
                {v.due < Date.now()
                  ? "Overdue"
                  : v.due >= start(1)
                    ? when(v.due)
                    : new Date(v.due).toLocaleTimeString("en-US", {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
              </span>
              <button
                className="sq"
                aria-label={"Follow up with " + v.contact}
                onClick={() => compose(v)}
              >
                <Mail size={16} />
              </button>
            </div>
          ))}
        </section>
      </div>
      <section className="card recent">
        <div className="between sectiontitle">
          <h2>Recent requirements</h2>
          <div className="flex items-center gap-5">
            <button
              className="toggle"
              role="switch"
              aria-checked={c2c}
              onClick={() => setC2c(!c2c)}
            >
              <i />
              C2C only
            </button>
            <button
              className="link"
              onClick={() => go("Jobs", c2c ? "C2C" : "Open")}
            >
              View all
            </button>
          </div>
        </div>
        <JobTable
          list={jobs.filter((r) => !c2c || r.contract === "C2C").slice(0, 6)}
          matches={matches}
          open={open}
        />
      </section>
    </div>
  );
}
