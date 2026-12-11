import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import {
  bootstrap,
  fetchStats,
  fetchList,
  saveRecord,
  deleteRecord,
  setFilter,
  clearFilters,
  clearError,
  clearData,
  setBusiness,
} from "./store/dataSlice";

import {
  LayoutDashboard,
  Building2,
  ShoppingCart,
  Receipt,
  Wallet,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Menu,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowUpDown,
  AlertTriangle,
  Banknote,
  ClipboardList,
  ListChecks,
  Folder,
  FolderOpen,
  ChevronDown,
  ArrowDown,
  X,
  FileSpreadsheet,
  FileText,
  Users as UsersIcon,
} from "lucide-react";

import { exportExcel, exportPdf } from "./exportUtils";
import Dashboard from "./Dashboard";
import {
  TablePanel,
  Modal,
  NavMenu,
  RecordModal,
  UnloadModal,
  DuplicatesModal,
} from "./ui";
import {
  recordView,
  ledgerView,
  duesView,
  unloadView,
  rentView,
  trackingView,
  tripsDetailView,
  ratesView,
  describeRecord,
} from "./views";

// =====================================================
// 1. ENVIRONMENT CONFIGURATION
// =====================================================

const API = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!API) {
  console.error("VITE_API_URL is missing.");
}

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error(
    "Missing Supabase configuration. Check your frontend environment variables.",
  );
}

const auth = createClient(SUPABASE_URL, SUPABASE_KEY);

// =====================================================
// 2. SORTING HELPERS
// =====================================================

const NO_SORT = { key: "", dir: "asc" };

const DEFAULT_SORT = {
  Companies: { key: "name", dir: "asc" },
  Purchases: { key: "entry_date", dir: "asc" },
  Sales: { key: "entry_date", dir: "asc" },
  Payments: { key: "payment_date", dir: "asc" },
  Orders: { key: "order_date", dir: "asc" },
};

// Same column again: flip the direction. New column: start with firstDir.
const nextSort = (current, key, firstDir = "asc") =>
  current.key === key
    ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
    : { key, dir: firstDir };

const byCreated = (a, b) =>
  String(a.created_at || "").localeCompare(String(b.created_at || ""));

const isBlank = (v) =>
  v === null || v === undefined || v === "" || Number.isNaN(v);

// Returns a sorted copy. Empty values always go to the bottom.
function sortRows(rows, getValue, sort, tieBreak) {
  const sign = sort?.dir === "desc" ? -1 : 1;

  return [...rows].sort((a, b) => {
    const x = getValue?.(a);
    const y = getValue?.(b);
    if (isBlank(x) !== isBlank(y)) return isBlank(x) ? 1 : -1;

    let result = 0;
    if (!isBlank(x)) {
      result =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), undefined, {
              numeric: true,
              sensitivity: "base",
            });
    }
    if (!result && tieBreak) result = tieBreak(a, b);
    return result * sign;
  });
}

// =====================================================
// 3. NAVIGATION
// =====================================================

const PAGE_LABEL = {
  Orders: "Purchase Orders",
  Dues: "Payment Dues",
  Unloads: "Unload Status",
};

const USERS = "Users";

const IDLE_LIMIT_MS = 30 * 60 * 1000;
const ACTIVE_KEY = "ms-last-active";

const markActive = () => {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
};
const clearActive = () => {
  try {
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* storage unavailable */
  }
};

const nav = [
  ["Dashboard", LayoutDashboard],
  [USERS, UsersIcon],
];

// Every business is its own folder, with its own companies and records.
const BUSINESS_NAMES = ["DDGS", "Maize", "Turmeric", "Paddy"];
const folders = BUSINESS_NAMES.map((name) => ({
  name,
  items: [
    ["Companies", Building2],
    ["Purchases", ShoppingCart],
    ["Sales", Receipt],
    ["Payments", Wallet],
    ["Vehicle Rent", Banknote],
    ["Orders", ClipboardList],
  ],
}));

function getRole(session) {
  try {
    const payload = session.access_token.split(".")[1];
    const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const json = JSON.parse(
      decodeURIComponent(
        binary
          .split("")
          .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
          .join(""),
      ),
    );
    return json?.app_metadata?.role || session.user?.app_metadata?.role || "";
  } catch {
    return session?.user?.app_metadata?.role || "";
  }
}

const OWNER_ONLY_PAGES = ["Payments", "Vehicle Rent", "Users"];
const VIEWER_HIDDEN_PAGES = ["Companies"];

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });

function readView() {
  try {
    const v = JSON.parse(localStorage.getItem("ms-view") || "{}");
    if (!v.biz && nav.some(([n]) => n === v.page))
      return { page: v.page, biz: "" };

    const folder = folders.find((f) => f.name === v.biz);
    const tabPages = [
      "Ledger",
      "Dues",
      "Unloads",
      "Vehicle Tracking",
      "Vehicle Details",
      "Rate Wise",
    ];
    if (
      folder &&
      (folder.items.some(([n]) => n === v.page) || tabPages.includes(v.page))
    ) {
      return { page: v.page, biz: v.biz };
    }
  } catch {
    /* storage unavailable: start on the dashboard */
  }
  return { page: "Dashboard", biz: "" };
}

const labelOf = (id) => PAGE_LABEL[id] || id;
nav.sort(([a], [b]) => byName(labelOf(a), labelOf(b)));
folders.sort((a, b) => byName(a.name, b.name));
folders.forEach((f) =>
  f.items.sort(([a], [b]) => byName(labelOf(a), labelOf(b))),
);

// =====================================================
// USERS PAGE (owner only): give new sign-ups a role
// =====================================================

const ROLE_OPTIONS = [
  ["", "No role (new)"],
  ["viewer", "Viewer (read only)"],
  ["owner", "Owner (full access)"],
];

const shortDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const shortDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

function UsersPanel({ api, myId }) {
  const [users, setUsers] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState("");
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setUsers(await api("users"));
    } catch (err) {
      setUsers([]);
      setLoadError(err?.message || "Could not load users.");
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const changeRole = async (user, role) => {
    if (role === user.role) return;

    if (
      role === "owner" &&
      !window.confirm(
        `Give ${user.email} FULL owner access (all data, payments and rent, and managing users)?`,
      )
    ) {
      return;
    }

    setSaving(user.id);
    setMessage(null);

    try {
      await api(`users/${user.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role }),
      });
      setUsers((list) =>
        list.map((u) => (u.id === user.id ? { ...u, role } : u)),
      );
      setMessage({
        tone: "ok",
        text: `${user.email} is now ${role || "without a role"}. It applies after they sign out and sign in again.`,
      });
    } catch (err) {
      setMessage({ tone: "error", text: err?.message || "Could not save." });
    } finally {
      setSaving("");
    }
  };

  const noRole = (users || []).filter((u) => !u.role).length;

  return (
    <div className="panel fill">
      <div className="table-toolbar">
        <div>
          <h3>Users</h3>
          <p className="muted">
            {users === null
              ? "Loading…"
              : `${users.length} people${noRole ? ` · ${noRole} waiting for a role` : ""}`}
          </p>
        </div>

        <button type="button" className="secondary" onClick={load}>
          <RefreshCw size={15} />
          <span className="add-text">Refresh</span>
        </button>
      </div>

      <p className="muted pad">
        Viewer = can look at records, cannot add, edit or delete. Owner = full
        access. No role = not set yet (cannot see payments or rent). A new role
        works after the person signs out and signs in again.
      </p>

      {message && (
        <div className={message.tone === "error" ? "error" : "notice-ok"}>
          {message.text}
        </div>
      )}
      {loadError && <div className="error">{loadError}</div>}

      {users !== null && (
        <div className="table-wrap">
          <table className="summary-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Signed up</th>
                <th>Last sign in</th>
                <th>Logged-in devices</th>
                <th>Role</th>
              </tr>
            </thead>

            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b>{u.email}</b>
                    {u.id === myId && <small className="muted"> · you</small>}
                    {!u.confirmed && (
                      <small className="muted"> · email not confirmed</small>
                    )}
                  </td>
                  <td>{shortDate(u.created_at)}</td>
                  <td>{shortDate(u.last_sign_in_at)}</td>
                  <td>
                    {u.devices === null ? (
                      <small className="muted">Run user_sessions.sql</small>
                    ) : !u.devices.length ? (
                      <small className="muted">None</small>
                    ) : (
                      <div className="device-list">
                        {u.devices.map((d) => (
                          <span key={d.id}>
                            {d.device}
                            <small>
                              {" "}
                              · {shortDateTime(d.last_active)}
                              {d.ip ? ` · ${d.ip}` : ""}
                            </small>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>
                    <select
                      value={u.role}
                      disabled={u.id === myId || saving === u.id}
                      onChange={(e) => changeRole(u, e.target.value)}
                    >
                      {ROLE_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!users.length && !loadError && (
            <p className="muted pad">No users found.</p>
          )}
        </div>
      )}
    </div>
  );
}

// =====================================================
// 4. HELPERS
// =====================================================

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const qty = (value) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(
    Number(value || 0),
  );

const today = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

const DATE_KEY = {
  Purchases: "entry_date",
  Sales: "entry_date",
  Payments: "payment_date",
  Orders: "order_date",
};

const TOTAL_KEY = {
  Purchases: "purchase_total",
  Sales: "gross_total",
  Orders: "order_total",
};

const LEDGER = "Ledger";
const TRACK = "Vehicle Tracking";
const RENT = "Vehicle Rent";
const DUES = "Dues";
const UNLOAD = "Unloads";
const TRIPS = "Vehicle Details";
const RATES = "Rate Wise";

const RECORD_LABEL = {
  Companies: "Company",
  Purchases: "Purchase",
  Sales: "Sale",
  Payments: "Payment",
  Rents: "Vehicle rent",
  Orders: "Purchase order",
};

const TABLE_NAME = {
  Companies: "Companies",
  Purchases: "Purchases",
  Sales: "Sales",
  Payments: "Payments",
  Rents: "Vehicle Rent",
  Orders: "Purchase Orders",
};

const savedLine = (r, page) =>
  `${RECORD_LABEL[page]} ${r.created ? "added to" : "updated in"} the ${TABLE_NAME[page]} table - ${
    r.verified
      ? "server confirmed ✓"
      : "saved, but the server list could not confirm it yet (press refresh)"
  }`;

const lc = (v) =>
  String(v ?? "")
    .trim()
    .toLowerCase();
const num3 = (v) => Number(Number(v || 0).toFixed(3));

function isDuplicate(page, a, b) {
  const sameCo = a.company_id === b.company_id;

  if (page === "Purchases" || page === "Sales") {
    const va = normVehicle(a.vehicle_number);
    const vb = normVehicle(b.vehicle_number);
    if (!va && !lc(a.voucher_no)) return false;
    if (!sameCo || va !== vb) return false;
    if (dayOf(a.entry_date) !== dayOf(b.entry_date)) return false;
    if (num3(a.quantity) !== num3(b.quantity)) return false;
    if (
      lc(a.voucher_no) &&
      lc(b.voucher_no) &&
      lc(a.voucher_no) !== lc(b.voucher_no)
    )
      return false;
    return true;
  }

  if (page === "Payments") {
    return (
      sameCo &&
      dayOf(a.payment_date) === dayOf(b.payment_date) &&
      a.direction === b.direction &&
      num3(a.amount) === num3(b.amount) &&
      lc(a.reference) === lc(b.reference)
    );
  }

  if (page === "Orders") {
    if (!sameCo || dayOf(a.order_date) !== dayOf(b.order_date)) return false;
    return (
      num3(a.quantity) === num3(b.quantity) && num3(a.rate) === num3(b.rate)
    );
  }

  if (page === "Rents") {
    return (
      sameCo &&
      dayOf(a.entry_date) === dayOf(b.entry_date) &&
      normVehicle(a.vehicle_number) === normVehicle(b.vehicle_number)
    );
  }

  if (page === "Companies")
    return Boolean(lc(a.name)) && lc(a.name) === lc(b.name);

  return false;
}

const DUP_CLEAN_PAGES = ["Companies", "Purchases", "Sales", "Orders", "Rents"];

function findDuplicateGroups(page, items) {
  const sorted = [...items].sort((x, y) =>
    String(x.created_at || "").localeCompare(String(y.created_at || "")),
  );
  const groups = [];
  sorted.forEach((row) => {
    const group = groups.find((g) => isDuplicate(page, g[0], row));
    if (group) group.push(row);
    else groups.push([row]);
  });
  return groups.filter((g) => g.length > 1);
}

const normVehicle = (v) =>
  String(v || "")
    .replace(/[\s-]/g, "")
    .toUpperCase();

const daysBetween = (from, to) =>
  Math.round((Date.parse(dayOf(to)) - Date.parse(dayOf(from))) / 86400000);

const EMPTY_ROWS = [];
const EMPTY_FILTERS = { company: "", from: "", to: "", direction: "" };

const dayOf = (value) => String(value || "").slice(0, 10);

const isRentPaid = (r) =>
  Boolean(r.paid_date) ||
  String(r.account_name || "")
    .trim()
    .toLowerCase() === "loading";

const RENT_MATCH_DAYS = 15;

function allocatePayments(bills, payments) {
  const TOL = 1;
  const pools = {};
  payments.forEach((p) => {
    (pools[p.company_id] = pools[p.company_id] || []).push({
      date: dayOf(p.payment_date),
      left: Number(p.amount || 0),
      created: String(p.created_at || ""),
    });
  });
  Object.values(pools).forEach((list) =>
    list.sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.created.localeCompare(b.created),
    ),
  );

  const out = {};
  [...bills]
    .sort(
      (a, b) =>
        dayOf(a.date).localeCompare(dayOf(b.date)) ||
        String(a.created_at || "").localeCompare(String(b.created_at || "")),
    )
    .forEach((bill) => {
      let need = bill.total;
      let last = "";
      for (const p of pools[bill.company_id] || []) {
        if (need <= TOL) break;
        if (p.left <= 0) continue;
        const use = Math.min(need, p.left);
        p.left -= use;
        need -= use;
        last = p.date;
      }
      out[bill.id] = {
        received: bill.total > 0 && need <= TOL ? last : "",
        balance: Math.max(need, 0),
        paid: Math.max(bill.total - Math.max(need, 0), 0),
        last,
      };
    });
  return out;
}

// Purchases of the same vehicle that a sale can belong to: on/before the sale
// date first; if there are none (sale entered with an earlier date than the
// purchase), the purchases within a week after it.
const vehicleCandidates = (list, sale) => {
  const sd = dayOf(sale.entry_date);
  const before = list
    .filter((p) => dayOf(p.entry_date) <= sd)
    .sort((a, b) => dayOf(b.entry_date).localeCompare(dayOf(a.entry_date)));
  if (before.length) return before;
  return list
    .filter((p) => Math.abs(daysBetween(p.entry_date, sale.entry_date)) <= 7)
    .sort((a, b) => dayOf(a.entry_date).localeCompare(dayOf(b.entry_date)));
};

function matchRents(rents, purchases) {
  const byVehicle = {};
  purchases.forEach((p) => {
    const k = normVehicle(p.vehicle_number);
    if (k) (byVehicle[k] = byVehicle[k] || []).push(p);
  });

  const claimed = new Set();
  const rentByPurchase = {};
  const linked = {};

  [...rents]
    .sort((a, b) => dayOf(a.entry_date).localeCompare(dayOf(b.entry_date)))
    .forEach((r) => {
      const best = (byVehicle[normVehicle(r.vehicle_number)] || [])
        .map((p) => ({
          p,
          gap: Math.abs(daysBetween(r.entry_date, p.entry_date)),
          sameCo: p.company_id === r.company_id,
          free: !claimed.has(p.id),
        }))
        .filter((x) => x.gap <= RENT_MATCH_DAYS)
        .sort(
          (a, b) =>
            Number(b.sameCo) - Number(a.sameCo) ||
            a.gap - b.gap ||
            Number(b.free) - Number(a.free),
        )[0];

      if (!best) return;
      claimed.add(best.p.id);
      linked[r.id] = best.p;
      rentByPurchase[best.p.id] =
        (rentByPurchase[best.p.id] || 0) + Number(r.amount || 0);
    });

  return { rentByPurchase, linked };
}

// =====================================================
// 5. MAIN APP
// =====================================================

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [page, setPage] = useState(() => readView().page);

  const dataPage =
    page === TRACK || page === TRIPS || page === RATES
      ? "Purchases"
      : page === RENT
        ? "Rents"
        : page === UNLOAD
          ? "Sales"
          : page;

  const dispatch = useDispatch();
  const storeError = useSelector((s) => s.data.error);
  const companies = useSelector((s) => s.data.lists.Companies.items);
  const list = useSelector((s) => s.data.lists[page], shallowEqual);
  const dataItems =
    useSelector((s) => s.data.lists[dataPage]?.items) || EMPTY_ROWS;
  const filters = useSelector((s) => s.data.filters[page]) || EMPTY_FILTERS;

  const purchasesList = useSelector((s) => s.data.lists.Purchases);
  const salesList = useSelector((s) => s.data.lists.Sales);
  const paymentsList = useSelector((s) => s.data.lists.Payments);
  const rentsList = useSelector((s) => s.data.lists.Rents);

  const alloc = useMemo(() => {
    const received = paymentsList.items.filter(
      (p) => p.direction === "received",
    );
    const paid = paymentsList.items.filter((p) => p.direction === "paid");

    const salesAlloc = allocatePayments(
      salesList.items.map((x) => ({
        id: x.id,
        company_id: x.company_id,
        date: x.entry_date,
        total: Number(x.gross_total || 0),
        created_at: x.created_at,
      })),
      received,
    );

    const purchasesAlloc = allocatePayments(
      purchasesList.items.map((x) => ({
        id: x.id,
        company_id: x.company_id,
        date: x.entry_date,
        total: Number(x.purchase_total || 0),
        created_at: x.created_at,
      })),
      paid,
    );

    const now = today();
    const sales = {};

    salesList.items.forEach((x) => {
      const a = salesAlloc[x.id] || {
        received: "",
        balance: 0,
        paid: 0,
        last: "",
      };
      const unloaded = Number(x.unload_quantity || 0) > 0;
      const start = unloaded ? dayOf(x.unload_date) || dayOf(x.entry_date) : "";
      sales[x.id] = {
        received: a.received,
        balance: a.balance,
        paid: a.paid || 0,
        last: a.last || "",
        pending: !a.received,
        days: start ? Math.max(0, daysBetween(start, a.received || now)) : null,
      };
    });

    const purchases = {};
    purchasesList.items.forEach((x) => {
      purchases[x.id] = purchasesAlloc[x.id] || { received: "", balance: 0 };
    });

    return { sales, purchases };
  }, [salesList, purchasesList, paymentsList]);

  const baseRows = list?.items || EMPTY_ROWS;
  const rows = useMemo(() => {
    if (page === "Sales") {
      return baseRows.map((r) => {
        const a = alloc.sales[r.id];
        return {
          ...r,
          pay_received: a?.received || "",
          pay_days: a ? a.days : null,
          pay_pending: Boolean(a?.pending),
        };
      });
    }
    if (page === "Purchases") {
      return baseRows.map((r) => ({
        ...r,
        paid_on: alloc.purchases[r.id]?.received || "",
      }));
    }
    return baseRows;
  }, [baseRows, page, alloc]);

  const firstLoad = Boolean(list?.loading && !list?.loaded);
  const refreshing = Boolean(list?.loading && list?.loaded);

  const summaryParts = [purchasesList, salesList, paymentsList, rentsList];
  const summaryLoading = summaryParts.some((l) => l.loading);
  const summaryFirstLoad = summaryParts.some((l) => l.loading && !l.loaded);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [dupAsk, setDupAsk] = useState(null);
  const [dupClean, setDupClean] = useState(null);

  const dupGroups = useMemo(
    () =>
      DUP_CLEAN_PAGES.includes(dataPage)
        ? findDuplicateGroups(dataPage, dataItems)
        : [],
    [dataPage, dataItems],
  );

  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(
      () => setNotice(null),
      notice.tone === "error" ? 9000 : 6000,
    );
    return () => clearTimeout(timer);
  }, [notice]);

  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(false);
  const [mobile, setMobile] = useState(false);

  const [openFolders, setOpenFolders] = useState({});
  const [biz, setBiz] = useState(() => readView().biz);
  // last business that was open: the top menu keeps using it on the dashboard
  const [lastBiz, setLastBiz] = useState(() => readView().biz);
  useEffect(() => {
    if (biz) setLastBiz(biz);
  }, [biz]);

  useEffect(() => {
    dispatch(setBusiness(biz));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("ms-view", JSON.stringify({ page, biz }));
    } catch {
      /* ignore */
    }
  }, [page, biz]);

  const [exporting, setExporting] = useState(false);
  const [tPCompany, setTPCompany] = useState("");
  const [tSCompany, setTSCompany] = useState("");
  const [tFrom, setTFrom] = useState("");
  const [tTo, setTTo] = useState("");
  const [tStatus, setTStatus] = useState("");
  const [tMismatch, setTMismatch] = useState(false);
  const [tSort, setTSort] = useState({ key: "pdate", dir: "asc" });

  const [vPCompany, setVPCompany] = useState("");
  const [vSCompany, setVSCompany] = useState("");
  const [vFrom, setVFrom] = useState("");
  const [vTo, setVTo] = useState("");
  const [vPay, setVPay] = useState("");
  const [vSort, setVSort] = useState({ key: "pdate", dir: "asc" });

  const [rCompany, setRCompany] = useState("");
  const [rAccount, setRAccount] = useState("");
  const [rFrom, setRFrom] = useState("");
  const [rTo, setRTo] = useState("");
  const [rStatus, setRStatus] = useState("");
  const [rSort, setRSort] = useState({ key: "entry_date", dir: "asc" });

  const [lSupplier, setLSupplier] = useState("");
  const [lCustomer, setLCustomer] = useState("");
  const [lType, setLType] = useState("");
  const [lFrom, setLFrom] = useState("");
  const [lTo, setLTo] = useState("");
  const [lSort, setLSort] = useState({ key: "date", dir: "asc" });
  const sortL = (k, d) => setLSort((c) => nextSort(c, k, d));

  const [dueSort, setDueSort] = useState({ key: "amount", dir: "desc" });
  const [paySort, setPaySort] = useState({ key: "amount", dir: "desc" });
  const [rateP, setRateP] = useState({ key: "company", dir: "asc" });
  const [rateS, setRateS] = useState({ key: "company", dir: "asc" });
  const sortDue = (k, d) => setDueSort((c) => nextSort(c, k, d));
  const sortPay = (k, d) => setPaySort((c) => nextSort(c, k, d));
  const sortRateP = (k, d) => setRateP((c) => nextSort(c, k, d));
  const sortRateS = (k, d) => setRateS((c) => nextSort(c, k, d));

  const [uCompany, setUCompany] = useState("");
  const [uStatus, setUStatus] = useState("");
  const [uFrom, setUFrom] = useState("");
  const [uTo, setUTo] = useState("");
  const [uSort, setUSort] = useState({ key: "entry_date", dir: "desc" });
  const sortU = (k, d) => setUSort((c) => nextSort(c, k, d));
  const [unloadEdit, setUnloadEdit] = useState(null);
  const [dataSorts, setDataSorts] = useState({});
  const dataSort = dataSorts[page] || DEFAULT_SORT[page] || NO_SORT;

  const sortT = (k, d) => setTSort((c) => nextSort(c, k, d));
  const sortV = (k, d) => setVSort((c) => nextSort(c, k, d));
  const sortR = (k, d) => setRSort((c) => nextSort(c, k, d));
  const sortData = (k, d) =>
    setDataSorts((all) => ({
      ...all,
      [page]: nextSort(all[page] || DEFAULT_SORT[page] || NO_SORT, k, d),
    }));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState("signin");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loginNote, setLoginNote] = useState("");

  // ===================================================
  // 6. AUTHENTICATION SESSION
  // ===================================================

  useEffect(() => {
    let active = true;

    const initializeAuth = async () => {
      try {
        const { data, error } = await auth.auth.getSession();
        if (error) throw error;
        if (active) setSession(data.session);
      } catch (err) {
        if (active) setError(err?.message || "Auth error");
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    initializeAuth();

    const {
      data: { subscription },
    } = auth.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return undefined;

    const readStamp = () => {
      try {
        return Number(localStorage.getItem(ACTIVE_KEY)) || 0;
      } catch {
        return 0;
      }
    };
    const writeStamp = (t) => {
      try {
        localStorage.setItem(ACTIVE_KEY, String(t));
      } catch {
        /* storage unavailable */
      }
    };

    let last = Date.now();
    let signingOut = false;

    const saved = readStamp();
    if (saved && Date.now() - saved > IDLE_LIMIT_MS) last = saved;
    else writeStamp(last);

    const check = async () => {
      last = Math.max(last, readStamp());
      if (signingOut || Date.now() - last < IDLE_LIMIT_MS) return;
      signingOut = true;
      setLoginNote(
        "You were signed out after 30 minutes of inactivity. Please sign in again.",
      );
      clearActive();
      await auth.auth.signOut({ scope: "local" });
      dispatch(setBusiness(""));
      setBiz("");
      setPage("Dashboard");
    };

    let lastWrite = 0;
    const onActivity = () => {
      const now = Date.now();
      if (signingOut) return;
      if (now - last >= IDLE_LIMIT_MS) return check();
      last = now;
      if (now - lastWrite > 10000) {
        lastWrite = now;
        writeStamp(now);
      }
      return undefined;
    };

    const events = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "click",
    ];
    events.forEach((e) =>
      window.addEventListener(e, onActivity, { passive: true }),
    );
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 30 * 1000);
    check();

    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, [session?.user?.id, dispatch]);

  // ===================================================
  // 7. API REQUEST HEADERS
  // ===================================================

  const headers = useCallback(async () => {
    if (!session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    return {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    };
  }, [session]);

  // ===================================================
  // 8. CENTRAL API FUNCTION
  // ===================================================

  const api = useCallback(
    async (path, options = {}) => {
      if (!API) {
        throw new Error(
          "VITE_API_URL is missing. Check GitHub Actions variables.",
        );
      }
      const requestHeaders = await headers();
      const cleanPath = path.replace(/^\/+/, "");
      const url = `${API}/${cleanPath}`;

      let response;
      try {
        response = await fetch(url, {
          ...options,
          headers: {
            ...requestHeaders,
            ...options.headers,
          },
        });
      } catch (err) {
        console.error("API connection error:", err);
        throw new Error(
          "Cannot connect to Render backend. Check API URL and CORS.",
        );
      }

      const responseText = await response.text();
      let data = null;

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch (e) {
          console.error("Invalid API response:", {
            url,
            status: response.status,
            response: responseText.slice(0, 300),
          });
          throw new Error(
            `Invalid JSON response. HTTP ${response.status}. URL: ${url}`,
          );
        }
      }

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Authentication failed. Please sign in again.");
        }
        throw new Error(
          data?.error || `API request failed (${response.status})`,
        );
      }
      return data;
    },
    [headers],
  );

  // ===================================================
  // 9. LOAD DATA
  // =====================================================

  const role = session ? getRole(session) : "";
  const pending =
    Boolean(session) &&
    !role &&
    session.user?.user_metadata?.self_signup === true;
  const userId = pending ? null : session?.user?.id || null;
  const isOwner = role === "owner";
  const isViewer = role === "viewer";
  const canSeeFinance = isOwner || isViewer;
  const allowedLists = (lists) =>
    lists.filter((p) =>
      p === "Rents" || p === "Payments" ? canSeeFinance : true,
    );

  const refresh = useCallback(
    (force = false) => {
      if (!session) return;
      dispatch(fetchStats({ api, force, business: biz }));
      if (biz) dispatch(fetchList({ api, page: "Companies", force, business: biz }));

      if (page === TRACK || page === TRIPS || page === RATES) {
        allowedLists(["Purchases", "Sales", "Payments", "Rents"]).forEach((p) =>
          dispatch(fetchList({ api, page: p, force, business: biz })),
        );
      } else if (page === RENT) {
        allowedLists(["Rents", "Purchases"]).forEach((p) =>
          dispatch(fetchList({ api, page: p, force, business: biz })),
        );
      } else if ([LEDGER, DUES, UNLOAD].includes(page)) {
        allowedLists(["Purchases", "Sales", "Payments"]).forEach((p) =>
          dispatch(fetchList({ api, page: p, force, business: biz })),
        );
      } else if (
        page !== "Dashboard" &&
        page !== "Companies" &&
        allowedLists([page]).length
      ) {
        dispatch(fetchList({ api, page, force, business: biz }));
        if (page === "Sales" || page === "Purchases") {
          allowedLists(["Payments"]).forEach((p) =>
            dispatch(fetchList({ api, page: p, force, business: biz })),
          );
        }
      }
    },
    [session, page, biz, api, dispatch, isOwner, isViewer],
  );

  const [bootedFor, setBootedFor] = useState(null);
  const [bootSlow, setBootSlow] = useState(false);
  const booting = Boolean(userId) && bootedFor !== userId;

  useEffect(() => {
    if (!userId) {
      setBootedFor(null);
      return undefined;
    }
    let active = true;
    const slowTimer = setTimeout(() => active && setBootSlow(true), 6000);
    dispatch(bootstrap({ api })).then(() => {
      if (active) setBootedFor(userId);
    });
    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, [userId]);

  useEffect(() => {
    if (API) fetch(`${API}/health`, { cache: "no-store" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (
      session &&
      ((!isOwner && OWNER_ONLY_PAGES.includes(page)) ||
        (isViewer && VIEWER_HIDDEN_PAGES.includes(page)))
    ) {
      dispatch(setBusiness(""));
      setBiz("");
      setPage("Dashboard");
    }
  }, [session, isOwner, isViewer, page, dispatch]);

  useEffect(() => {
    if (!session) {
      dispatch(clearData());
    } else if (!booting) {
      refresh(false);
    }
  }, [session, booting, page, refresh, dispatch]);

  // ===================================================
  // 10. FILTER + SORT
  // ===================================================

  const cachedBusinesses = useSelector((s) => s.data.cache);
  const companyMap = useMemo(() => {
    const all = [...companies];
    // dashboard (no business open): names from every business
    if (!biz) {
      Object.values(cachedBusinesses).forEach((entry) =>
        all.push(...(entry.lists?.Companies?.items || [])),
      );
    }
    return Object.fromEntries(all.map((c) => [c.id, c.name]));
  }, [companies, cachedBusinesses, biz]);

  const companyOptions = useMemo(
    () =>
      [...companies].sort((a, b) =>
        String(a.name).localeCompare(String(b.name), { sensitivity: "base" }),
      ),
    [companies],
  );

  const suppliers = useMemo(
    () => companyOptions.filter((c) => c.company_type !== "Customer"),
    [companyOptions],
  );
  const customers = useMemo(
    () => companyOptions.filter((c) => c.company_type !== "Supplier"),
    [companyOptions],
  );

  // Ledger always shows one company: pick the first one that has entries
  useEffect(() => {
    if (page !== LEDGER || lSupplier || lCustomer) return;
    if (!salesList.loaded && !purchasesList.loaded) return;
    const used = new Set(
      [...salesList.items, ...purchasesList.items, ...paymentsList.items].map(
        (r) => r.company_id,
      ),
    );
    const first = companyOptions.find((co) => used.has(co.id));
    if (!first) return;
    if (first.company_type === "Customer") setLCustomer(first.id);
    else setLSupplier(first.id);
  }, [
    page,
    biz,
    lSupplier,
    lCustomer,
    companyOptions,
    salesList.loaded,
    purchasesList.loaded,
    salesList.items,
    purchasesList.items,
    paymentsList.items,
  ]);

  const dateKey = DATE_KEY[page];
  const hasFilters = Boolean(dateKey);

  const activeFilterCount = [
    filters.company,
    filters.from,
    filters.to,
    filters.direction,
  ].filter(Boolean).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = rows.filter((record) => {
      const searchStr = [
        record.id,
        record.voucher_no || "",
        record.vehicle_number || "",
        record.name || "",
        record.po_number || "",
        record.reference || "",
        companyMap[record.company_id] || "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (q && !searchStr.includes(q)) return false;
      if (!dateKey) return true;
      const day = dayOf(record[dateKey]);
      if (filters.company && record.company_id !== filters.company)
        return false;
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
      if (
        page === "Payments" &&
        filters.direction &&
        record.direction !== filters.direction
      )
        return false;
      return true;
    });

    const getValue = (key) => (r) => {
      if (key === "company_id") return companyMap[r.company_id];
      if (
        [
          "quantity",
          "rate",
          "purchase_total",
          "gross_total",
          "amount",
          "credit_days",
          "unload_quantity",
          "rejected_quantity",
          "pay_days",
          "order_total",
        ].includes(key)
      )
        return r[key] == null || r[key] === "" ? null : Number(r[key]);
      if (
        [
          "entry_date",
          "payment_date",
          "payment_due_date",
          "unload_date",
          "paid_date",
          "pay_received",
          "paid_on",
          "order_date",
          "delivery_date",
        ].includes(key)
      )
        return dayOf(r[key]) || null;
      return r[key];
    };

    out = sortRows(out, getValue(dataSort.key), dataSort, byCreated);
    return out;
  }, [rows, search, filters, dataSort, dateKey, page, companyMap]);

  const totals = useMemo(() => {
    const t = { quantity: 0, amount: 0, received: 0, paid: 0 };
    filtered.forEach((r) => {
      if (page === "Payments") {
        const amount = Number(r.amount || 0);
        if (r.direction === "received") t.received += amount;
        if (r.direction === "paid") t.paid += amount;
      } else if (TOTAL_KEY[page]) {
        t.quantity += Number(r.quantity || 0);
        t.amount += Number(r[TOTAL_KEY[page]] || 0);
      }
    });
    return t;
  }, [filtered, page]);

  const rentMatching = useMemo(
    () => matchRents(rentsList.items, purchasesList.items),
    [rentsList.items, purchasesList.items],
  );

  // ===================================================
  // 10c. VEHICLE TRACKING
  // =====================================================

  const tracking = useMemo(() => {
    const { rentByPurchase } = rentMatching;
    const loads = new Map();
    purchasesList.items.forEach((p) => {
      const vehicle = normVehicle(p.vehicle_number);
      const key = vehicle
        ? `${vehicle}|${dayOf(p.entry_date)}|${p.company_id}`
        : `single-${p.id}`;
      if (!loads.has(key)) loads.set(key, []);
      loads.get(key).push(p);
    });

    const round3 = (n) => Math.round(n * 1000) / 1000;
    const purchases = [...loads.values()].map((list) => {
      const first = list[0];
      if (list.length === 1)
        return { ...first, _sales: [], _vouchers: [first.voucher_no] };

      const quantity = round3(
        list.reduce((t, p) => t + Number(p.quantity || 0), 0),
      );
      const purchase_total = list.reduce(
        (t, p) => t + Number(p.purchase_total || 0),
        0,
      );

      return {
        ...first,
        quantity,
        purchase_total,
        rate: quantity > 0 ? purchase_total / quantity : first.rate,
        voucher_no: list
          .map((p) => p.voucher_no)
          .filter(Boolean)
          .join(" + "),
        _parts: list.length,
        _items: list, // the original purchase entries (each with its own rate)
        _vouchers: list.map((p) => p.voucher_no),
        _rent: list.reduce((t, p) => t + (rentByPurchase[p.id] || 0), 0),
        _sales: [],
      };
    });

    const sales = [...salesList.items].sort((a, b) =>
      dayOf(a.entry_date).localeCompare(dayOf(b.entry_date)),
    );

    const byVoucher = {};
    const byVehicle = {};
    purchases.forEach((p) => {
      p._vouchers.forEach((voucher) => {
        const v = normVehicle(voucher);
        if (v) byVoucher[v] = p;
      });
      const k = normVehicle(p.vehicle_number);
      if (k) (byVehicle[k] = byVehicle[k] || []).push(p);
    });

    const orphans = [];
    sales.forEach((s) => {
      let match = byVoucher[normVehicle(s.purchase_reference)];
      if (!match) {
        const candidates = vehicleCandidates(
          byVehicle[normVehicle(s.vehicle_number)] || [],
          s,
        );
        match = candidates.find((p) => !p._sales.length) || candidates[0];
      }
      if (match) match._sales.push(s);
      else orphans.push(s);
    });

    const all = [];
    const MISMATCH_TOL = 0.05;
    const mismatch = { count: 0, net: 0 };

    purchases.forEach((p) => {
      if (!p._sales.length) {
        all.push({
          key: `p-${p.id}`,
          status: "Pending",
          p,
          s: null,
          sales: [],
        });
      } else {
        const soldQty = p._sales.reduce(
          (t, x) => t + Number(x.quantity || 0),
          0,
        );
        const diff = round3(Number(p.quantity || 0) - soldQty);
        const isMismatch = Math.abs(diff) > MISMATCH_TOL;
        if (isMismatch) {
          mismatch.count += 1;
          mismatch.net += diff;
        }
        all.push({
          key: `p-${p.id}`,
          status: "Sold",
          p,
          s: p._sales[0],
          sales: p._sales,
          single: p._sales.length === 1,
          soldQty,
          diff,
          mismatch: isMismatch,
        });
      }
    });

    orphans.forEach((s) =>
      all.push({
        key: `s-${s.id}`,
        status: "No purchase",
        p: null,
        s,
        sales: [s],
      }),
    );

    const q = search.trim().toLowerCase();
    const trackGet = {
      vehicle: (r) => r.p?.vehicle_number || r.s?.vehicle_number,
      pco: (r) => companyMap[r.p?.company_id],
      pdate: (r) => dayOf((r.p || r.s).entry_date),
      pqty: (r) => (r.p ? Number(r.p.quantity || 0) : null),
      prate: (r) => (r.p ? Number(r.p.rate || 0) : null),
      ptotal: (r) => (r.p ? Number(r.p.purchase_total || 0) : null),
      sco: (r) => r.sales.map((x) => companyMap[x.company_id]).join(", "),
      sdate: (r) => (r.s ? dayOf(r.s.entry_date) : null),
      sqty: (r) =>
        r.s ? r.sales.reduce((t, x) => t + Number(x.quantity || 0), 0) : null,
      srate: (r) => (r.s ? Number(r.s.rate || 0) : null),
      stotal: (r) =>
        r.s ? r.sales.reduce((t, x) => t + Number(x.gross_total || 0), 0) : null,
      days: (r) => (r.s ? (alloc.sales[r.s.id]?.days ?? null) : null),
      rent: (r) => (r.p ? r.rent : null),
      margin: (r) => r.margin,
    };

    const unsorted = all
      .filter((r) => {
        const date = dayOf((r.p || r.s).entry_date);
        if (tPCompany && r.p?.company_id !== tPCompany) return false;
        if (tSCompany && !r.sales.some((x) => x.company_id === tSCompany))
          return false;
        if (tFrom && date < tFrom) return false;
        if (tTo && date > tTo) return false;
        if (tStatus && r.status !== tStatus) return false;
        if (tMismatch && !r.mismatch) return false;
        if (q) {
          const text = [
            r.p?.vehicle_number,
            r.s?.vehicle_number,
            r.p?.voucher_no,
            r.s?.voucher_no,
            companyMap[r.p?.company_id],
            companyMap[r.s?.company_id],
          ]
            .join(" ")
            .toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .map((r) => {
        const rent = r.p ? (r.p._rent ?? rentByPurchase[r.p.id] ?? 0) : 0;
        return {
          ...r,
          rent,
          days: r.s ? (alloc.sales[r.s.id]?.days ?? null) : null,
          daysPending: r.s ? Boolean(alloc.sales[r.s.id]?.pending) : false,
          margin:
            r.p && r.s
              ? r.sales.reduce((t, x) => t + Number(x.gross_total || 0), 0) -
                Number(r.p.purchase_total || 0) -
                rent
              : null,
        };
      });
    const rowsOut = sortRows(unsorted, trackGet[tSort.key], tSort);

    const seen = new Set();
    const totals = {
      pQty: 0,
      pTotal: 0,
      sQty: 0,
      sTotal: 0,
      soldPurchase: 0,
      rent: 0,
      soldRent: 0,
      pending: 0,
    };

    rowsOut.forEach((r) => {
      if (r.p && !seen.has(r.p.id)) {
        seen.add(r.p.id);
        totals.pQty += Number(r.p.quantity || 0);
        totals.pTotal += Number(r.p.purchase_total || 0);
        totals.rent += r.rent;
        if (r.status === "Sold") {
          totals.soldPurchase += Number(r.p.purchase_total || 0);
          totals.soldRent += r.rent;
        }
      }
      r.sales.forEach((x) => {
        totals.sQty += Number(x.quantity || 0);
        totals.sTotal += Number(x.gross_total || 0);
      });
      if (r.status === "Pending") totals.pending += 1;
    });

    totals.margin = totals.sTotal - totals.soldPurchase - totals.soldRent;
    mismatch.net = round3(mismatch.net);
    return { rows: rowsOut, totals, mismatch };
  }, [
    purchasesList,
    salesList,
    rentsList,
    alloc,
    companyMap,
    tPCompany,
    tSCompany,
    tFrom,
    tTo,
    tStatus,
    tMismatch,
    tSort,
    search,
    rentMatching,
  ]);

  const trackFiltered = Boolean(
    tPCompany || tSCompany || tFrom || tTo || tStatus || tMismatch || search,
  );

  // ===================================================
  // 10c-1. VEHICLE DETAILS
  // =====================================================

  const tripsView = useMemo(() => {
    const { rentByPurchase, linked } = rentMatching;
    const round3 = (n) => Math.round(n * 1000) / 1000;

    const loads = new Map();
    purchasesList.items.forEach((p) => {
      const vehicle = normVehicle(p.vehicle_number);
      const key = vehicle
        ? `${vehicle}|${dayOf(p.entry_date)}|${p.company_id}`
        : `single-${p.id}`;
      if (!loads.has(key)) loads.set(key, []);
      loads.get(key).push(p);
    });

    const purchases = [...loads.values()].map((list) => {
      const first = list[0];
      const quantity = round3(
        list.reduce((t, p) => t + Number(p.quantity || 0), 0),
      );
      const purchase_total = list.reduce(
        (t, p) => t + Number(p.purchase_total || 0),
        0,
      );
      return {
        ...first,
        quantity,
        purchase_total,
        rate:
          list.length > 1 && quantity > 0
            ? purchase_total / quantity
            : first.rate,
        _items: list, // the original purchase entries (each with its own rate)
        _vouchers: list.map((p) => p.voucher_no),
        _rent: list.reduce((t, p) => t + (rentByPurchase[p.id] || 0), 0),
        _sales: [],
      };
    });

    const byVoucher = {};
    const byVehicle = {};
    purchases.forEach((p) => {
      p._vouchers.forEach((voucher) => {
        const v = normVehicle(voucher);
        if (v) byVoucher[v] = p;
      });
      const k = normVehicle(p.vehicle_number);
      if (k) (byVehicle[k] = byVehicle[k] || []).push(p);
    });

    const orphans = [];
    [...salesList.items]
      .sort((a, b) => dayOf(a.entry_date).localeCompare(dayOf(b.entry_date)))
      .forEach((s) => {
        let match = byVoucher[normVehicle(s.purchase_reference)];
        if (!match) {
          const candidates = vehicleCandidates(
          byVehicle[normVehicle(s.vehicle_number)] || [],
          s,
        );
          match = candidates.find((p) => !p._sales.length) || candidates[0];
        }
        if (match) match._sales.push(s);
        else orphans.push(s);
      });

    const all = [];
    purchases.forEach((p) => {
      if (!p._sales.length) all.push({ key: `p-${p.id}`, p, s: null });
      else
        p._sales.forEach((s) => all.push({ key: `p-${p.id}-${s.id}`, p, s }));
    });
    orphans.forEach((s) => all.push({ key: `s-${s.id}`, p: null, s }));

    const withPay = all.map((r) => {
      const a = r.s ? alloc.sales[r.s.id] : null;
      const paid = a ? a.paid : 0;
      const state = !r.s
        ? ""
        : a?.received
          ? "Paid"
          : paid > 0
            ? "Part"
            : "Pending";
      return {
        ...r,
        rent: r.p ? r.p._rent || 0 : 0,
        paid,
        payDate: a ? a.received || a.last || "" : "",
        payState: state,
        days: r.s
          ? Math.max(0, daysBetween(r.s.entry_date, a?.received || today()))
          : null,
        daysPending: Boolean(r.s) && !a?.received,
        margin:
          r.p && r.s && r.p._sales.length === 1
            ? Number(r.s.gross_total || 0) -
              Number(r.p.purchase_total || 0) -
              (r.p._rent || 0)
            : null,
      };
    });

    const q = search.trim().toLowerCase();
    const get = {
      vehicle: (r) => r.p?.vehicle_number || r.s?.vehicle_number,
      pdate: (r) => (r.p ? dayOf(r.p.entry_date) : null),
      pco: (r) => companyMap[r.p?.company_id],
      prate: (r) => (r.p ? Number(r.p.rate || 0) : null),
      pqty: (r) => (r.p ? Number(r.p.quantity || 0) : null),
      ptotal: (r) => (r.p ? Number(r.p.purchase_total || 0) : null),
      rent: (r) => (r.p ? r.rent : null),
      sdate: (r) => (r.s ? dayOf(r.s.entry_date) : null),
      sco: (r) => companyMap[r.s?.company_id],
      stotal: (r) => (r.s ? Number(r.s.gross_total || 0) : null),
      udate: (r) => (r.s?.unload_date ? dayOf(r.s.unload_date) : null),
      uqty: (r) => (r.s ? Number(r.s.unload_quantity || 0) : null),
      paydate: (r) => r.payDate || null,
      days: (r) => r.days,
      paytotal: (r) => (r.s ? r.paid : null),
      margin: (r) => r.margin,
    };

    const unsorted = withPay.filter((r) => {
      const date = dayOf((r.p || r.s).entry_date);
      if (vPCompany && r.p?.company_id !== vPCompany) return false;
      if (vSCompany && r.s?.company_id !== vSCompany) return false;
      if (vFrom && date < vFrom) return false;
      if (vTo && date > vTo) return false;
      if (vPay && r.payState !== vPay) return false;
      if (q) {
        const text = [
          r.p?.vehicle_number,
          r.s?.vehicle_number,
          r.p?.voucher_no,
          r.s?.voucher_no,
          companyMap[r.p?.company_id],
          companyMap[r.s?.company_id],
        ]
          .join(" ")
          .toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
    const rowsOut = sortRows(unsorted, get[vSort.key], vSort);

    // a purchase sold in several parts appears on several rows: count it once
    const seen = new Set();
    const totals = {
      pQty: 0,
      pTotal: 0,
      rent: 0,
      sTotal: 0,
      paid: 0,
      margin: 0,
    };
    rowsOut.forEach((r) => {
      if (r.p && !seen.has(r.p.id)) {
        seen.add(r.p.id);
        totals.pQty += Number(r.p.quantity || 0);
        totals.pTotal += Number(r.p.purchase_total || 0);
        totals.rent += r.rent;
      }
      if (r.s) {
        totals.sTotal += Number(r.s.gross_total || 0);
        totals.paid += r.paid;
      }
      totals.margin += r.margin || 0;
    });
    totals.pQty = round3(totals.pQty);

    return { rows: rowsOut, totals };
  }, [
    purchasesList.items,
    salesList.items,
    alloc,
    companyMap,
    vPCompany,
    vSCompany,
    vFrom,
    vTo,
    vPay,
    vSort,
    search,
    rentMatching,
  ]);

  // ===================================================
  // 11. ACTIONS
  // ===================================================

  const go = (nextPage, nextBiz = "") => {
    dispatch(setBusiness(nextBiz));
    dispatch(clearError());
    setBiz(nextBiz);
    setPage(nextPage);
    setSearch("");
    setMobile(false);
    setModal(false);
    setUnloadEdit(null);
  };

  // report pages always belong to a business: DDGS when "All" was selected
  const openFromDashboard = (nextPage, nextBiz) =>
    go(nextPage, nextBiz || folders[0].name);

  const submitAuth = async (e) => {
    e.preventDefault();
    setError("");
    setLoginNote("");
    const signingUp = authMode === "signup";

    if (signingUp && password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }

    setBusy(true);
    markActive();
    try {
      const credentials = { email: email.trim(), password };
      const { data, error: authError } = signingUp
        ? await auth.auth.signUp({
            ...credentials,
            options: { data: { self_signup: true } },
          })
        : await auth.auth.signInWithPassword(credentials);
      if (authError) throw authError;

      setPassword("");
      setConfirmPassword("");
      if (signingUp && !data.session) {
        setAuthMode("signin");
        setLoginNote(
          "Account created. Confirm your email if asked, then sign in.",
        );
      }
    } catch (err) {
      setError(err?.message || "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    clearActive();
    await auth.auth.signOut({ scope: "local" });
    go("Dashboard");
  };

  const openForm = (record = false) => {
    setError("");
    setEditing(record);
    setModal(true);
  };

  const save = async (body, id, allowDuplicate = false) => {
    if (!allowDuplicate) {
      const match = dataItems.find(
        (r) => r.id !== id && isDuplicate(dataPage, r, body),
      );
      if (match) {
        setDupAsk({ body, id, match });
        return;
      }
    }

    setDupAsk(null);
    setBusy(true);
    setError("");
    const result = await dispatch(
      saveRecord({ api, page: dataPage, id, body, business: biz }),
    );
    setBusy(false);

    if (saveRecord.rejected.match(result)) {
      setError(result.error.message || "Could not save.");
      return;
    }
    setModal(false);
    setUnloadEdit(null);
    setNotice({ tone: "ok", text: savedLine(result.payload, dataPage) });
  };

  const remove = async (record) => {
    const label = describeRecord(record, companyMap);
    if (!window.confirm(`Delete this record?\n${label}`)) return;

    const result = await dispatch(
      deleteRecord({ api, page: dataPage, id: record.id, business: biz }),
    );
    setNotice(
      deleteRecord.rejected.match(result)
        ? { tone: "error", text: result.error.message || "Could not delete." }
        : { tone: "ok", text: "Record deleted." },
    );
  };

  const reload = () => {
    if (page === "Dashboard") dispatch(bootstrap({ api }));
    refresh(true);
  };

  const exportView = async (view, type) => {
    setExporting(true);
    try {
      const spec = {
        title: biz ? `${view.title} - ${biz}` : view.title,
        company: view.company,
        filterText: [
          ...(view.filters || [])
            .filter((f) => f.value)
            .map((f) => {
              const option = f.options?.find(([v]) => v === f.value);
              return `${f.label}: ${option ? option[1] : f.value}`;
            }),
          search.trim() && `Search: ${search.trim()}`,
        ]
          .filter(Boolean)
          .join(", "),
        headers: view.columns.map((c) => c.label),
        kinds: view.columns.map((c) =>
          ["money", "qty", "int"].includes(c.kind) ? c.kind : null,
        ),
        rows: view.rows.map((r) =>
          view.columns.map((c) => {
            const v = c.value(r);
            if (v === null || v === undefined || v === "") return "";
            if (c.kind === "date") return dayOf(v);
            return ["money", "qty", "int"].includes(c.kind) ? Number(v) : v;
          }),
        ),
        summary: view.totals,
      };
      await (type === "excel" ? exportExcel(spec) : exportPdf(spec));
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Export failed." });
    } finally {
      setExporting(false);
    }
  };

  // ===================================================
  // 12. SCREENS
  // ===================================================

  if (authLoading || booting) {
    return (
      <div className="login-wrap">
        <div className="login-card boot-card">
          <div className="boot-spinner">
            <span className="brand-mark">MS</span>
          </div>
          <h3>Loading your data…</h3>
          {bootSlow && (
            <p className="muted">
              The server is waking up. This can take up to a minute.
            </p>
          )}
          <div className="boot-bar">
            <span className="boot-sweep" />
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    const signingUp = authMode === "signup";
    return (
      <div className="login-wrap">
        <form className="login-card" onSubmit={submitAuth}>
          <div className="brand-mark">MS</div>
          <p className="eyebrow">MANCHANA SRINIVAS</p>
          <h1>{signingUp ? "Create account" : "Welcome back"}</h1>
          <p className="muted">
            {signingUp
              ? "The owner must approve new accounts."
              : "Sign in to your business portal."}
          </p>

          {loginNote && <div className="notice-ok">{loginNote}</div>}
          {error && <div className="error">{error}</div>}

          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {signingUp && (
            <label>
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
          )}

          <button type="submit" className="primary full" disabled={busy}>
            {busy ? "Please wait…" : signingUp ? "Sign up" : "Sign in"}
          </button>

          <small>
            {signingUp ? "Already have an account? " : "New here? "}
            <button
              type="button"
              className="link-btn plain"
              onClick={() => {
                setError("");
                setAuthMode(signingUp ? "signin" : "signup");
              }}
            >
              {signingUp ? "Sign in" : "Create an account"}
            </button>
          </small>
        </form>
      </div>
    );
  }

  if (pending) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <h1>Waiting for approval</h1>
          <p className="muted">
            The owner must give your account a role. After that, sign out and
            sign in again.
          </p>
          <button type="button" className="primary full" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const allowed = (name) =>
    (isOwner || !OWNER_ONLY_PAGES.includes(name)) &&
    !(isViewer && VIEWER_HIDDEN_PAGES.includes(name));

  // viewers do not get Vehicle Tracking or Rate Wise
  const tabs = [LEDGER, DUES, UNLOAD, TRACK, TRIPS, RATES].filter(
    (t) =>
      (canSeeFinance || ![LEDGER, DUES].includes(t)) &&
      !(isViewer && [TRACK, RATES].includes(t)),
  );

  // top menu: Accounts and Vehicle drop-downs (shown on every page)
  const barBiz = biz || lastBiz || folders[0].name;
  const accountItems = [LEDGER, DUES, RATES].filter((t) => tabs.includes(t));
  const vehicleItems = [TRACK, TRIPS, UNLOAD]
    .filter((t) => tabs.includes(t))
    .concat(["Purchases", "Sales", "Vehicle Rent"].filter(allowed));

  const matches = (...values) => {
    const q = search.trim().toLowerCase();
    return !q || values.join(" ").toLowerCase().includes(q);
  };

  // full ledger of one company: old ledger filters are cleared
  const openLedger = (companyId) => {
    go(LEDGER, biz);
    const co = companyOptions.find((x) => x.id === companyId);
    setLSupplier(co && co.company_type !== "Customer" ? companyId : "");
    setLCustomer(co && co.company_type !== "Supplier" ? companyId : "");
    setLType("");
    setLFrom("");
    setLTo("");
  };

  const ctx = {
    page,
    filtered,
    totals,
    companyMap,
    openLedger,
    companyChoices: companyOptions.map((c) => [c.id, c.name]),
    canSeeFinance,
    isOwner,
    dateKey,
    filters,
    setFilterValue: (key, value) => dispatch(setFilter({ page, key, value })),
    clearPageFilters: () => dispatch(clearFilters(page)),
    dataSort,
    sortData,
    sales: salesList.items,
    purchases: purchasesList.items,
    payments: paymentsList.items,
    rents: rentsList.items,
    alloc,
    today: today(),
    daysBetween,
    isRentPaid,
    matches,
    sortRows,
    byCreated,
    lSort,
    sortL,
    // choosing a supplier clears the customer and the other way round
    lSupplier: [
      lSupplier,
      (v) => {
        setLSupplier(v);
        if (v) setLCustomer("");
      },
    ],
    lCustomer: [
      lCustomer,
      (v) => {
        setLCustomer(v);
        if (v) setLSupplier("");
      },
    ],
    supplierChoices: suppliers.map((c) => [c.id, c.name]),
    customerChoices: customers.map((c) => [c.id, c.name]),
    lType: [lType, setLType],
    lFrom: [lFrom, setLFrom],
    lTo: [lTo, setLTo],
    dueSort,
    sortDue,
    paySort,
    sortPay,
    ratePSort: rateP,
    rateSSort: rateS,
    sortRateP,
    sortRateS,
    uSort,
    sortU,
    uCompany: [uCompany, setUCompany],
    uStatus: [uStatus, setUStatus],
    uFrom: [uFrom, setUFrom],
    uTo: [uTo, setUTo],
    rSort,
    sortR,
    rCompany: [rCompany, setRCompany],
    rAccount: [rAccount, setRAccount],
    rFrom: [rFrom, setRFrom],
    rTo: [rTo, setRTo],
    rStatus: [rStatus, setRStatus],
    tracking,
    tSort,
    sortT,
    tPCompany: [tPCompany, setTPCompany],
    tSCompany: [tSCompany, setTSCompany],
    tFrom: [tFrom, setTFrom],
    tTo: [tTo, setTTo],
    tStatus: [tStatus, setTStatus],
    tMismatch: [tMismatch, setTMismatch],
    tripsView,
    vSort,
    sortV,
    vPCompany: [vPCompany, setVPCompany],
    vSCompany: [vSCompany, setVSCompany],
    vFrom: [vFrom, setVFrom],
    vTo: [vTo, setVTo],
    vPay: [vPay, setVPay],
  };

  // pages where records can be added, edited and deleted
  const editable = ["Companies", ...Object.keys(DATE_KEY), RENT].includes(page);
  const canEdit = editable && !isViewer;

  const rowActions = (record) => (
    <div className="row-actions">
      <button
        type="button"
        aria-label="Edit"
        onClick={() =>
          // use the stored record, without the extra columns added for display
          openForm(dataItems.find((r) => r.id === record.id) || record)
        }
      >
        <Edit3 size={13} />
      </button>
      <button type="button" aria-label="Delete" onClick={() => remove(record)}>
        <Trash2 size={13} />
      </button>
    </div>
  );

  const table = (view, tools, loading) => (
    <TablePanel
      view={view}
      tools={tools}
      loading={loading}
      exporting={exporting}
      canExcel={!isViewer}
      onExport={(type) => exportView(view, type)}
    />
  );

  const duplicateButton = !isViewer && DUP_CLEAN_PAGES.includes(dataPage) && (
    <button
      type="button"
      className="icon-btn check-btn"
      title="Check for duplicates"
      onClick={() => setDupClean(true)}
    >
      <ListChecks size={17} />
      {dupGroups.length > 0 && (
        <span className="check-badge">{dupGroups.length}</span>
      )}
    </button>
  );

  const content = () => {
    if (page === "Dashboard") {
      return (
        <Dashboard
          api={api}
          canSeeFinance={canSeeFinance}
          companyMap={companyMap}
          onOpen={openFromDashboard}
        />
      );
    }
    if (page === USERS) {
      return isOwner ? <UsersPanel api={api} myId={session.user.id} /> : null;
    }
    // viewers cannot open Vehicle Tracking or Rate Wise (even from a saved link)
    if (isViewer && [TRACK, RATES].includes(page)) {
      return <p className="muted pad">You do not have access to this page.</p>;
    }
    // finance pages stay hidden from accounts without a role
    if (!canSeeFinance && [LEDGER, DUES].includes(page)) {
      return <p className="muted pad">You do not have access to this page.</p>;
    }
    if (page === DUES) {
      return (
        <div className="dues-page">
          <div className="dues-grid">
            {["receive", "pay"].map((side) => (
              <div className="dues-panel" key={side}>
                {table(duesView(ctx, side), null, summaryFirstLoad)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (page === RATES) {
      return (
        <div className="dues-page">
          <div className="dues-grid">
            {["purchases", "sales"].map((side) => (
              <div className="dues-panel" key={side}>
                {table(ratesView(ctx, side), null, summaryFirstLoad)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const reports = {
      [LEDGER]: ledgerView,
      [UNLOAD]: unloadView,
      [TRACK]: trackingView,
      [TRIPS]: tripsDetailView,
      [RENT]: rentView,
    };

    if (reports[page]) {
      const view = { title: labelOf(page), ...reports[page](ctx) };
      if (page === RENT && canEdit) view.actions = rowActions;
      if (page === UNLOAD && !isViewer) {
        view.actions = (record) => (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setError("");
              setUnloadEdit(record);
            }}
          >
            {record.status === "Pending" ? "Unload" : "Edit"}
          </button>
        );
      }
      return table(
        view,
        page === RENT && duplicateButton,
        page === RENT
          ? rentsList.loading && !rentsList.loaded
          : summaryFirstLoad,
      );
    }

    const view = { title: labelOf(page), ...recordView(ctx) };
    if (canEdit) view.actions = rowActions;
    return table(view, duplicateButton, firstLoad);
  };

  return (
    <div className="app-shell">
      {mobile && (
        <div className="sidebar-scrim" onClick={() => setMobile(false)} />
      )}

      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <button
          type="button"
          className="sidebar-close"
          aria-label="Close menu"
          onClick={() => setMobile(false)}
        >
          <X size={16} />
        </button>

        <div className="brand">
          <span className="brand-mark">MS</span>
          <div>
            <b>Manchana Srinivas</b>
            <small>BUSINESS PORTAL</small>
          </div>
        </div>

        <div className="nav-label">MENU</div>

        {nav
          .filter(([name]) => allowed(name))
          .map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              className={`nav-item ${page === name && !biz ? "active" : ""}`}
              onClick={() => go(name)}
            >
              <Icon size={17} /> {labelOf(name)}
            </button>
          ))}

        {folders.map((folder) => {
          const open = openFolders[folder.name] ?? biz === folder.name;
          const FolderIcon = open ? FolderOpen : Folder;
          return (
            <div key={folder.name}>
              <button
                type="button"
                className={`nav-item nav-folder-btn ${biz === folder.name ? "has-active" : ""}`}
                aria-expanded={open}
                onClick={() =>
                  setOpenFolders((all) => ({ ...all, [folder.name]: !open }))
                }
              >
                <FolderIcon size={17} />
                <span className="nav-folder-name">{folder.name}</span>
                <ChevronDown
                  size={14}
                  className={`nav-chevron ${open ? "open" : ""}`}
                />
              </button>

              {open && (
                <div className="nav-sub">
                  {folder.items
                    .filter(([name]) => allowed(name))
                    .map(([name, Icon]) => (
                      <button
                        key={name}
                        type="button"
                        className={`nav-item ${page === name && biz === folder.name ? "active" : ""}`}
                        onClick={() => go(name, folder.name)}
                      >
                        <Icon size={15} /> {labelOf(name)}
                      </button>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            <button
              type="button"
              className="icon-btn mobile-menu"
              aria-label="Open menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <b>{labelOf(page)}</b>
            {biz && <span className="muted">{biz}</span>}
          </div>

          {page !== "Dashboard" && page !== USERS ? (
            <div className="searchbox top-search">
              <Search size={14} />
              <input
                placeholder="Search company, vehicle, voucher…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          ) : null}

          <div className="top-actions">
            <button
              type="button"
              className="icon-btn"
              title="Refresh"
              disabled={refreshing || summaryLoading}
              onClick={reload}
            >
              <RefreshCw size={16} />
            </button>
            {canEdit && (
              <button
                type="button"
                className="primary"
                onClick={() => openForm()}
              >
                <Plus size={14} />
                <span className="add-text">Add</span>
              </button>
            )}
            <span className="top-avatar" title={session.user.email}>
              {(session.user.email || "?")[0].toUpperCase()}
            </span>
            <button
              type="button"
              className="icon-btn"
              title="Sign out"
              onClick={signOut}
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        <div className="subtabs">
          {/* business the menus below open in */}
          <NavMenu
            label={barBiz}
            items={folders.map((f) => ({
              id: f.name,
              label: f.name,
              active: f.name === barBiz,
            }))}
            onPick={(name) => {
              setLastBiz(name);
              if (biz) go(page, name);
            }}
          />
          <span className="subtabs-sep" />
          <NavMenu
            label="Accounts"
            items={accountItems.map((t) => ({
              id: t,
              label: labelOf(t),
              active: biz && page === t,
            }))}
            onPick={(t) => go(t, barBiz)}
          />
          <NavMenu
            label="Vehicle"
            items={vehicleItems.map((t) => ({
              id: t,
              label: labelOf(t),
              active: biz && page === t,
            }))}
            onPick={(t) => go(t, barBiz)}
          />
        </div>

        <div className="content">
          {storeError && (
            <div className="error">
              {storeError}{" "}
              <button
                type="button"
                className="link-btn plain"
                onClick={() => dispatch(clearError())}
              >
                Dismiss
              </button>
            </div>
          )}
          {content()}
        </div>
      </main>

      {modal && (
        <RecordModal
          page={dataPage}
          title={`${editing ? "Edit" : "Add"} ${RECORD_LABEL[dataPage]}`}
          record={editing || null}
          companies={companyOptions}
          today={today()}
          busy={busy}
          error={error}
          onSave={(body) => save(body, editing?.id)}
          onClose={() => setModal(false)}
        />
      )}

      {unloadEdit && (
        <UnloadModal
          sale={unloadEdit}
          today={today()}
          busy={busy}
          error={error}
          onSave={async (body) => {
            // a row made of several parts: the same unload goes on every part
            const parts = unloadEdit._parts?.length > 1 ? unloadEdit._parts : [unloadEdit];
            for (const p of parts.slice(1)) {
              await dispatch(
                saveRecord({ api, page: dataPage, id: p.id, body, business: biz }),
              );
            }
            save(body, parts[0].id, true);
          }}
          onClose={() => setUnloadEdit(null)}
        />
      )}

      {dupAsk && (
        <Modal
          title="This looks like a duplicate"
          onClose={() => setDupAsk(null)}
        >
          <p>{describeRecord(dupAsk.match, companyMap)}</p>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setDupAsk(null)}
            >
              Go back
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => save(dupAsk.body, dupAsk.id, true)}
            >
              Save anyway
            </button>
          </div>
        </Modal>
      )}

      {dupClean && (
        <DuplicatesModal
          groups={dupGroups}
          describe={(r) => describeRecord(r, companyMap)}
          canDelete={!isViewer}
          onDelete={remove}
          onClose={() => setDupClean(null)}
        />
      )}

      {notice && (
        <div
          className={`toast ${notice.tone === "error" ? "error" : ""}`}
          role="status"
        >
          <div className="toast-head">
            <b>{notice.tone === "error" ? "Problem" : "Done"}</b>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close"
              onClick={() => setNotice(null)}
            >
              <X size={14} />
            </button>
          </div>
          <p>{notice.text}</p>
        </div>
      )}
    </div>
  );
}
