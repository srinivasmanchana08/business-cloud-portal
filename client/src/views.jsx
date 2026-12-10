// Describes the table shown on each page: columns, filters and totals.
import React from "react";
import { AlertTriangle } from "lucide-react";
import { money, qty, showDate } from "./ui";

const col = (key, label, kind, value, render) => ({
  key,
  label,
  kind,
  value: value || ((r) => r[key]),
  render,
});

// Company name that opens that company's ledger.
// Plain text for accounts that cannot see the ledger.
const companyLink = (c, id, name = c.companyMap[id] || "Unknown") => {
  if (!id) return "—";
  if (!c.canSeeFinance) return name;
  return (
    <button type="button" className="link-btn" onClick={() => c.openLedger(id)}>
      {name}
    </button>
  );
};

const companyCol = (key, label, c) =>
  col(
    key,
    label,
    null,
    (r) => c.companyMap[r[key]] || "Unknown",
    (r) => companyLink(c, r[key]),
  );

const day = (v) => String(v || "").slice(0, 10);
const num = (v) => Number(v || 0);
const sum = (rows, get) => rows.reduce((t, r) => t + num(get(r)), 0);

const filter = (label, type, value, set, options) => ({
  label,
  type,
  value,
  set,
  options,
});

const STATUS_CLASS = {
  Sold: "sold",
  Paid: "sold",
  Unloaded: "sold",
  Pending: "pending",
  Part: "pending",
  "No purchase": "orphan",
};

const pill = (text) =>
  text ? (
    <span className={`status-pill ${STATUS_CLASS[text] || "pending"}`}>
      {text}
    </span>
  ) : (
    "—"
  );

// =====================================================
// Companies, Purchases, Sales, Payments, Purchase Orders
// =====================================================

export function recordView(c) {
  const { page, filtered, totals } = c;
  const company = companyCol("company_id", "Company", c);
  const quantity = col("quantity", "Qty (qtl)", "qty");
  const rate = col("rate", "Rate", "money");

  const columns = {
    Companies: [
      col("name", "Name", null, null, (r) => companyLink(c, r.id, r.name)),
      col("company_type", "Type"),
      col("credit_days", "Credit days", "int"),
      col("phone", "Phone"),
      col("email", "Email"),
      col("address", "Address"),
    ],
    Purchases: [
      col("entry_date", "Date", "date"),
      company,
      col("voucher_no", "Voucher"),
      col("vehicle_number", "Vehicle"),
      col("particulars", "Particulars"),
      quantity,
      rate,
      col("purchase_total", "Total", "money"),
      c.canSeeFinance && col("paid_on", "Paid on", "date"),
    ],
    Sales: [
      col("entry_date", "Date", "date"),
      company,
      col("voucher_no", "Voucher"),
      col("vehicle_number", "Vehicle"),
      quantity,
      rate,
      col("gross_total", "Total", "money"),
      col("unload_date", "Unload date", "date"),
      col("unload_quantity", "Unload qty", "qty"),
      col("payment_due_date", "Due date", "date"),
      c.canSeeFinance && col("pay_received", "Payment received", "date"),
      c.canSeeFinance && col("pay_days", "Days", "int"),
    ],
    Payments: [
      col("payment_date", "Date", "date"),
      company,
      col("direction", "Direction", null, null, (r) => (
        <span className={`type-pill t-${r.direction}`}>{r.direction}</span>
      )),
      col("amount", "Amount", "money"),
      col("reference", "Reference"),
      col("notes", "Notes"),
    ],
    Orders: [
      col("order_date", "Order date", "date"),
      company,
      quantity,
      rate,
      col("order_total", "Total", "money"),
      col("status", "Status"),
    ],
  }[page].filter(Boolean);

  let filters = [];
  if (c.dateKey) {
    filters = [
      filter(
        "Company",
        "select",
        c.filters.company,
        (v) => c.setFilterValue("company", v),
        c.companyChoices,
      ),
      filter("From", "date", c.filters.from, (v) =>
        c.setFilterValue("from", v),
      ),
      filter("To", "date", c.filters.to, (v) => c.setFilterValue("to", v)),
    ];
  }
  if (page === "Payments") {
    filters.push(
      filter(
        "Direction",
        "select",
        c.filters.direction,
        (v) => c.setFilterValue("direction", v),
        [
          ["received", "Received"],
          ["paid", "Paid"],
        ],
      ),
    );
  }

  let totalItems = [];
  if (page === "Payments") {
    totalItems = [
      ["Received", totals.received, "money"],
      ["Paid", totals.paid, "money"],
      ["Net", totals.received - totals.paid, "money"],
    ];
  } else if (page !== "Companies") {
    totalItems = [
      ["Quantity (qtl)", totals.quantity, "qty"],
      ["Amount", totals.amount, "money"],
    ];
  }

  return {
    columns,
    rows: filtered,
    sort: c.dataSort,
    onSort: c.sortData,
    filters,
    onClear: c.clearPageFilters,
    totals: totalItems,
    company: c.companyMap[c.filters.company],
  };
}

// =====================================================
// Ledger
// =====================================================

// =====================================================
// Company statement (ledger of one company, like the Excel sheet)
// =====================================================

const TDS_LIMIT = 5000000; // 50 lakh
const TDS_RATE = 0.001; // 0.1 %

const cuttingLabel = (grams) =>
  !grams
    ? ""
    : grams >= 1000
      ? `${grams / 1000} KG Cutting`
      : `${grams} Grms Cutting`;

// One side (sales or purchases) of one company.
function statementSection(c, selling, companyId, from, to) {
  const inRange = (d) => (!from || day(d) >= from) && (!to || day(d) <= to);

  const bills = (selling ? c.sales : c.purchases)
    .filter((b) => b.company_id === companyId && inRange(b.entry_date))
    .sort((a, b) => day(a.entry_date).localeCompare(day(b.entry_date)));

  const rows = bills.map((b, i) => {
    const rate = num(b.rate);
    const quantity = num(b.quantity);
    const unloaded = selling && num(b.unload_quantity) > 0;
    const billed = unloaded ? num(b.unload_quantity) : quantity;
    // sales are billed on the unloaded quantity once it is known
    const totals = unloaded
      ? Math.round(billed * rate * 100) / 100
      : num(selling ? b.gross_total : b.purchase_total);
    const grams = num(b.cutting_grams);
    const cutting =
      grams > 0 ? Math.round(((billed * grams) / 1000) * (rate / 100)) : 0;
    const rusum = num(b.rusum);

    return {
      id: b.id,
      kind: selling ? "Sale" : "Purchase",
      sno: i + 1,
      date: b.entry_date,
      vehicle: b.vehicle_number || "",
      quantity,
      unload: selling ? num(b.unload_quantity) : null,
      rate,
      totals,
      cuttingText: cuttingLabel(grams),
      cutting,
      rusum,
      total: totals - cutting - rusum,
    };
  });

  const payments = c.payments
    .filter(
      (p) =>
        p.company_id === companyId &&
        p.direction === (selling ? "received" : "paid") &&
        inRange(p.payment_date),
    )
    .sort((a, b) => day(a.payment_date).localeCompare(day(b.payment_date)))
    .map((p) => ({ id: p.id, date: p.payment_date, amount: num(p.amount) }));

  const grossTotal = sum(rows, (r) => r.totals);
  // TDS: 0.1 % of everything above 50 lakh, rounded up
  const tds =
    grossTotal > TDS_LIMIT ? Math.ceil((grossTotal - TDS_LIMIT) * TDS_RATE) : 0;
  const paid = sum(payments, (p) => p.amount) + tds; // TDS counts as settled
  const total = sum(rows, (r) => r.total);

  return {
    title: selling ? "Sales" : "Purchases",
    selling,
    rows,
    payments,
    tds,
    sums: {
      quantity: sum(rows, (r) => r.quantity),
      unload: sum(rows, (r) => r.unload),
      totals: grossTotal,
      cutting: sum(rows, (r) => r.cutting),
      rusum: sum(rows, (r) => r.rusum),
      total,
      paid,
      balance: total - paid,
    },
  };
}

// One company: its sales and/or purchases statement.
function companyBlock(c, companyId, from, to, only) {
  const sections = [true, false]
    .filter((selling) => only === null || selling === only)
    .map((selling) => statementSection(c, selling, companyId, from, to))
    .filter((s) => s.rows.length || s.payments.length);
  if (!sections.length) return null;

  const net =
    sections.length > 1
      ? sections.reduce(
          (t, s) => t + (s.selling ? s.sums.balance : -s.sums.balance),
          0,
        )
      : null;

  return {
    id: companyId,
    company: c.companyMap[companyId] || "Company",
    sections,
    net,
  };
}

// Statements of the chosen companies (or of every company).
function buildStatement(c, ids, from, to, only, ledgerTotals) {
  const blocks = ids
    .map((id) => companyBlock(c, id, from, to, only))
    .filter(Boolean)
    .sort((a, b) =>
      a.company.localeCompare(b.company, undefined, { sensitivity: "base" }),
    );
  if (!blocks.length) return null;

  const many = blocks.length > 1;
  const rows = blocks.flatMap((b) =>
    b.sections.flatMap((s) =>
      s.rows.map((r) => ({ ...r, company: b.company })),
    ),
  );

  // totals for one company: its own summary; for many: the ledger totals
  let totals = ledgerTotals;
  if (!many) {
    const [b] = blocks;
    const prefix = (s, label) =>
      b.sections.length > 1 ? `${s.title} ${label}` : label;
    totals = b.sections.flatMap((s) => [
      [prefix(s, "Totals"), s.sums.totals, "money"],
      [prefix(s, "Cutting + Rusum"), s.sums.cutting + s.sums.rusum, "money"],
      [prefix(s, "Total"), s.sums.total, "money"],
      ...(s.tds ? [[prefix(s, "TDS"), s.tds, "money"]] : []),
      [prefix(s, "Payments (incl. TDS)"), s.sums.paid, "money"],
      [prefix(s, "Balance"), s.sums.balance, "money"],
      ...(b.net !== null && s === b.sections[b.sections.length - 1]
        ? [["Net (receive - pay)", b.net, "money"]]
        : []),
    ]);
  }

  return {
    statement: { blocks },
    // used by the Excel / PDF export
    view: {
      columns: [
        ...(many ? [col("company", "Company")] : []),
        col("kind", "Type"),
        col("sno", "Sno", "int"),
        col("date", "Date", "date"),
        col("vehicle", "Vehicle number"),
        col("quantity", "Quantity", "qty"),
        col("unload", "Unload qty", "qty"),
        col("rate", "Rate", "money"),
        col("totals", "Totals", "money"),
        col("cuttingText", "Cutting"),
        col("cutting", "Cutting amount", "money"),
        col("rusum", "Rusum", "money"),
        col("total", "Total", "money"),
      ],
      rows,
      rowKey: (r) => `${r.company}-${r.kind}-${r.id}`,
      totals,
    },
  };
}

export function ledgerView(c) {
  const [supplier, setSupplier] = c.lSupplier;
  const [customer, setCustomer] = c.lCustomer;
  const [type, setType] = c.lType;
  const picked = [supplier, customer].filter(Boolean);
  const [from, setFrom] = c.lFrom;
  const [to, setTo] = c.lTo;

  const entry = (r, kind, date, reference, amount) => ({
    key: `${kind}-${r.id}`,
    type: kind,
    company_id: r.company_id,
    company: c.companyMap[r.company_id] || "Unknown",
    date: day(date),
    ref: reference || "",
    qty: r.quantity ?? null,
    rate: r.rate ?? null,
    amount: num(amount),
    created_at: r.created_at,
  });

  const all = [
    ...c.purchases.map((r) =>
      entry(
        r,
        "Purchase",
        r.entry_date,
        r.voucher_no || r.vehicle_number,
        r.purchase_total,
      ),
    ),
    ...c.sales.map((r) =>
      entry(
        r,
        "Sale",
        r.entry_date,
        r.voucher_no || r.vehicle_number,
        r.gross_total,
      ),
    ),
    ...c.payments.map((r) =>
      entry(
        r,
        r.direction === "paid" ? "Paid" : "Received",
        r.payment_date,
        r.reference,
        r.amount,
      ),
    ),
  ];

  const rows = c.sortRows(
    all.filter(
      (r) =>
        (!picked.length || picked.includes(r.company_id)) &&
        (!type || r.type === type) &&
        (!from || r.date >= from) &&
        (!to || r.date <= to) &&
        c.matches(r.company, r.ref),
    ),
    (r) => r[c.lSort.key],
    c.lSort,
    c.byCreated,
  );

  const of = (kind) =>
    sum(
      rows.filter((r) => r.type === kind),
      (r) => r.amount,
    );

  // ---- totals
  const buy = of("Purchase");
  const paid = of("Paid");
  const sold = of("Sale");
  const got = of("Received");
  const qtyOf = (kind) =>
    sum(
      rows.filter((r) => r.type === kind),
      (r) => r.qty,
    );
  const qBuy = qtyOf("Purchase");
  const qSell = qtyOf("Sale");

  const hasBuy = rows.some((r) => r.type === "Purchase" || r.type === "Paid");
  const hasSell = rows.some((r) => r.type === "Sale" || r.type === "Received");

  const buyItems = [
    ["Purchases", buy, "money"],
    ["Paid", paid, "money"],
    ["Need to pay", buy - paid, "money"],
    ["Purchase qty", qBuy, "qty"],
  ];
  const sellItems = [
    ["Sales", sold, "money"],
    ["Received", got, "money"],
    ["Need to receive", sold - got, "money"],
    ["Sales qty", qSell, "qty"],
  ];

  let totals;
  if (!picked.length) {
    // nothing selected: everything, as before, plus what is still due
    totals = [
      ["Purchases", buy, "money"],
      ["Paid", paid, "money"],
      ["Sales", sold, "money"],
      ["Received", got, "money"],
      ["Need to pay", buy - paid, "money"],
      ["Need to receive", sold - got, "money"],
      ["Purchase qty", qBuy, "qty"],
      ["Sales qty", qSell, "qty"],
      ["Qty balance (purchase - sales)", qBuy - qSell, "qty"],
    ];
  } else if (hasBuy && hasSell) {
    // company that is both supplier and customer
    totals = [
      ...buyItems.slice(0, 3),
      ...sellItems.slice(0, 3),
      ["Net (receive - pay)", sold - got - (buy - paid), "money"],
      buyItems[3],
      sellItems[3],
      ["Qty balance (purchase - sales)", qBuy - qSell, "qty"],
    ];
  } else {
    totals = hasSell ? sellItems : buyItems;
  }

  const view = {
    columns: [
      col("date", "Date", "date"),
      col("type", "Type", null, null, (r) => (
        <span className={`type-pill t-${r.type.toLowerCase()}`}>{r.type}</span>
      )),
      col("company", "Company", null, null, (r) =>
        companyLink(c, r.company_id, r.company),
      ),
      col("ref", "Reference"),
      col("qty", "Qty (qtl)", "qty"),
      col("rate", "Rate", "money"),
      col("amount", "Amount", "money"),
    ],
    rows,
    rowKey: (r) => r.key,
    sort: c.lSort,
    onSort: c.sortL,
    filters: [
      {
        ...filter(
          "Supplier",
          "select",
          supplier,
          setSupplier,
          c.supplierChoices,
        ),
        placeholder: "Select supplier",
      },
      {
        ...filter(
          "Customer",
          "select",
          customer,
          setCustomer,
          c.customerChoices,
        ),
        placeholder: "Select customer",
      },
      filter(
        "Type",
        "select",
        type,
        setType,
        ["Purchase", "Sale", "Paid", "Received"].map((t) => [t, t]),
      ),
      filter("From", "date", from, setFrom),
      filter("To", "date", to, setTo),
    ],
    onClear: () =>
      [setSupplier, setCustomer, setType, setFrom, setTo].forEach((set) =>
        set(""),
      ),
    totals,
    company:
      picked.length === 1 || (picked.length === 2 && supplier === customer)
        ? c.companyMap[picked[0]]
        : "",
  };

  // statements: the picked companies, or every company when none is picked
  const ids = picked.length
    ? [...new Set(picked)]
    : [
        ...new Set(
          [...c.sales, ...c.purchases, ...c.payments].map((r) => r.company_id),
        ),
      ].filter((id) => c.matches(c.companyMap[id] || ""));
  const only =
    type === "Sale" || type === "Received"
      ? true
      : type === "Purchase" || type === "Paid"
        ? false
        : null;
  const found = buildStatement(c, ids, from, to, only, totals);
  return found ? { ...view, ...found.view, statement: found.statement } : view;
}

// =====================================================
// Payment dues (two tables: to receive / to pay)
// =====================================================

// What is still due on one side, per company. The amount is the same balance
// the Ledger statement shows: bills on the unloaded quantity, minus cutting
// and rusum, minus payments and TDS. Bill count and oldest bill come from the
// unpaid bills.
function dueByCompany(c, receive) {
  const bills = receive ? c.sales : c.purchases;
  const allocation = receive ? c.alloc.sales : c.alloc.purchases;
  const unpaid = {};
  const oldestBill = {};

  bills.forEach((bill) => {
    const d = day(bill.entry_date);
    if (!oldestBill[bill.company_id] || d < oldestBill[bill.company_id]) {
      oldestBill[bill.company_id] = d;
    }
    if ((allocation[bill.id]?.balance || 0) <= 1) return;
    const row = (unpaid[bill.company_id] ||= { bills: 0, oldest: d });
    row.bills += 1;
    if (d < row.oldest) row.oldest = d;
  });

  const byCompany = {};
  Object.keys(oldestBill).forEach((id) => {
    const balance = statementSection(c, receive, id, "", "").sums.balance;
    if (balance <= 1) return;
    byCompany[id] = {
      id,
      company: c.companyMap[id] || "Unknown",
      bills: unpaid[id]?.bills || 0,
      oldest: unpaid[id]?.oldest || oldestBill[id],
      amount: balance,
    };
  });

  return byCompany;
}

export function duesView(c, side) {
  const receive = side === "receive";

  // A company that is both a customer and a supplier is netted:
  // (we receive) - (we pay). The result goes to To receive when positive,
  // or to To pay when negative, so the same company never shows in both.
  const toReceive = dueByCompany(c, true);
  const toPay = dueByCompany(c, false);
  const mine = receive ? toReceive : toPay;
  const other = receive ? toPay : toReceive;
  const byCompany = {};

  Object.values(mine).forEach((row) => {
    const against = other[row.id]?.amount || 0;
    const left = row.amount - against;
    if (left > 1) byCompany[row.id] = { ...row, amount: left };
  });

  const sort = receive ? c.dueSort : c.paySort;
  const rows = c.sortRows(
    Object.values(byCompany)
      .filter((r) => c.matches(r.company))
      .map((r) => ({
        ...r,
        days: Math.max(0, c.daysBetween(r.oldest, c.today)),
      })),
    (r) => r[sort.key],
    sort,
  );

  return {
    title: receive ? "To receive" : "To pay",
    columns: [
      col("company", "Company", null, null, (r) =>
        companyLink(c, r.id, r.company),
      ),
      col("bills", "Unpaid bills", "int"),
      col("oldest", "Oldest bill", "date"),
      col("days", "Days", "int"),
      col("amount", "Amount", "money", null, (r) => (
        <span className={receive ? "due-in" : "due-out"}>
          {money(r.amount)}
        </span>
      )),
    ],
    rows,
    sort,
    onSort: receive ? c.sortDue : c.sortPay,
    totals: [["Total due", sum(rows, (r) => r.amount), "money"]],
  };
}

// =====================================================
// Rate wise: quantity bought / sold at each rate, per company
// =====================================================

export function ratesView(c, side) {
  const selling = side === "sales";
  const bills = selling ? c.sales : c.purchases;
  const groups = {};

  bills.forEach((bill) => {
    const rate = Math.round(num(bill.rate) * 100) / 100;
    const key = `${bill.company_id}|${rate}`;
    const row = (groups[key] ||= {
      key,
      id: bill.company_id,
      company: c.companyMap[bill.company_id] || "Unknown",
      rate,
      quantity: 0,
    });
    row.quantity =
      Math.round((row.quantity + num(bill.quantity)) * 1000) / 1000;
  });

  const sort = selling ? c.rateSSort : c.ratePSort;
  const rows = c.sortRows(
    Object.values(groups).filter((r) => c.matches(r.company, r.rate)),
    (r) => r[sort.key],
    sort,
  );

  return {
    title: selling ? "Sales (quantity sent)" : "Purchases (quantity received)",
    columns: [
      col("company", "Company", null, null, (r) =>
        companyLink(c, r.id, r.company),
      ),
      col("rate", "Rate", "money"),
      col("quantity", selling ? "Qty sent (qtl)" : "Qty received (qtl)", "qty"),
    ],
    rows,
    rowKey: (r) => r.key,
    sort,
    onSort: selling ? c.sortRateS : c.sortRateP,
    totals: [["Total quantity", sum(rows, (r) => r.quantity), "qty"]],
  };
}

// =====================================================
// Unload status
// =====================================================

export function unloadView(c) {
  const [company, setCompany] = c.uCompany;
  const [status, setStatus] = c.uStatus;
  const [from, setFrom] = c.uFrom;
  const [to, setTo] = c.uTo;

  const rows = c.sortRows(
    c.sales
      .map((s) => {
        const done = num(s.unload_quantity) > 0;
        return {
          ...s,
          company: c.companyMap[s.company_id] || "Unknown",
          status: done ? "Unloaded" : "Pending",
          shortage: done ? num(s.quantity) - num(s.unload_quantity) : null,
        };
      })
      .filter(
        (r) =>
          (!company || r.company_id === company) &&
          (!status || r.status === status) &&
          (!from || day(r.entry_date) >= from) &&
          (!to || day(r.entry_date) <= to) &&
          c.matches(r.company, r.vehicle_number, r.voucher_no),
      ),
    (r) => r[c.uSort.key],
    c.uSort,
    c.byCreated,
  );

  return {
    columns: [
      col("entry_date", "Sale date", "date"),
      col("company", "Customer", null, null, (r) =>
        companyLink(c, r.company_id, r.company),
      ),
      col("vehicle_number", "Vehicle"),
      col("quantity", "Qty (qtl)", "qty"),
      col("unload_date", "Unload date", "date"),
      col("unload_quantity", "Unload qty", "qty"),
      col("shortage", "Shortage", "qty"),
      col("rejected_quantity", "Rejected qty", "qty"),
      col("rejected_reason", "Rejected note"),
      col("status", "Status", null, null, (r) => pill(r.status)),
    ],
    rows,
    sort: c.uSort,
    onSort: c.sortU,
    filters: [
      filter("Customer", "select", company, setCompany, c.customerChoices),
      filter("Status", "select", status, setStatus, [
        ["Pending", "Pending"],
        ["Unloaded", "Unloaded"],
      ]),
      filter("From", "date", from, setFrom),
      filter("To", "date", to, setTo),
    ],
    onClear: () =>
      [setCompany, setStatus, setFrom, setTo].forEach((set) => set("")),
    totals: [
      ["Sold (qtl)", sum(rows, (r) => r.quantity), "qty"],
      ["Unloaded (qtl)", sum(rows, (r) => r.unload_quantity), "qty"],
      ["Rejected (qtl)", sum(rows, (r) => r.rejected_quantity), "qty"],
      ["Pending", rows.filter((r) => r.status === "Pending").length, "int"],
    ],
    company: c.companyMap[company],
  };
}

// =====================================================
// Vehicle rent
// =====================================================

export function rentView(c) {
  const [company, setCompany] = c.rCompany;
  const [account, setAccount] = c.rAccount;
  const [from, setFrom] = c.rFrom;
  const [to, setTo] = c.rTo;
  const [status, setStatus] = c.rStatus;

  const accounts = [
    ...new Set(c.rents.map((r) => r.account_name).filter(Boolean)),
  ].sort();

  const rows = c.sortRows(
    c.rents
      .map((r) => ({
        ...r,
        company: c.companyMap[r.company_id] || "Unknown",
        status: c.isRentPaid(r) ? "Paid" : "Pending",
      }))
      .filter(
        (r) =>
          (!company || r.company_id === company) &&
          (!account || r.account_name === account) &&
          (!status || r.status === status) &&
          (!from || day(r.entry_date) >= from) &&
          (!to || day(r.entry_date) <= to) &&
          c.matches(r.company, r.vehicle_number, r.account_name),
      ),
    (r) => r[c.rSort.key],
    c.rSort,
    c.byCreated,
  );

  return {
    columns: [
      col("entry_date", "Loading date", "date"),
      col("vehicle_number", "Vehicle"),
      col("company", "Supplier", null, null, (r) =>
        companyLink(c, r.company_id, r.company),
      ),
      col("amount", "Rent", "money"),
      col("paid_date", "Paid date", "date"),
      col("account_name", "Paid to"),
      col("status", "Status", null, null, (r) => pill(r.status)),
    ],
    rows,
    sort: c.rSort,
    onSort: c.sortR,
    filters: [
      filter("Supplier", "select", company, setCompany, c.companyChoices),
      filter(
        "Paid to",
        "select",
        account,
        setAccount,
        accounts.map((a) => [a, a]),
      ),
      filter("Status", "select", status, setStatus, [
        ["Paid", "Paid"],
        ["Pending", "Pending"],
      ]),
      filter("From", "date", from, setFrom),
      filter("To", "date", to, setTo),
    ],
    onClear: () =>
      [setCompany, setAccount, setStatus, setFrom, setTo].forEach((set) =>
        set(""),
      ),
    totals: [
      ["Total rent", sum(rows, (r) => r.amount), "money"],
      [
        "Pending",
        sum(
          rows.filter((r) => r.status === "Pending"),
          (r) => r.amount,
        ),
        "money",
      ],
    ],
    company: c.companyMap[company],
  };
}

// =====================================================
// Vehicle tracking and vehicle details
// =====================================================

// A vehicle bought in two or more entries (e.g. different rates) is one row;
// the purchase columns show one line per entry.
function stackPurchases(k) {
  const pstack = (r, line) =>
    r.p?._items?.length > 1 ? (
      <div className="stack-cell">
        {r.p._items.map((x) => (
          <div key={x.id}>{line(x)}</div>
        ))}
      </div>
    ) : r.p ? (
      line(r.p)
    ) : (
      "—"
    );
  k.pqty = { ...k.pqty, render: (r) => pstack(r, (x) => qty(x.quantity)) };
  k.prate = { ...k.prate, render: (r) => pstack(r, (x) => money(x.rate)) };
  k.ptotal = {
    ...k.ptotal,
    render: (r) =>
      r.p?._items?.length > 1 ? (
        <div className="stack-cell">
          {r.p._items.map((x) => (
            <div key={x.id}>{money(x.purchase_total)}</div>
          ))}
          <div className="stack-total">{money(r.p.purchase_total)}</div>
        </div>
      ) : r.p ? (
        money(r.p.purchase_total)
      ) : (
        "—"
      ),
  };
  return k;
}

function tripColumns(c) {
  const side = (key) => (r) => r[key];
  const vehicle = (r) => r.p?.vehicle_number || r.s?.vehicle_number;
  const name = (key) => (r) => c.companyMap[r[key]?.company_id];
  const field = (key, name_) => (r) => r[key]?.[name_];
  const link = (key) => (r) => companyLink(c, r[key]?.company_id);

  return stackPurchases({
    vehicle: col("vehicle", "Vehicle", null, vehicle),
    pdate: col("pdate", "Purchase date", "date", field("p", "entry_date")),
    pco: col("pco", "Supplier", null, name("p"), link("p")),
    pqty: col("pqty", "Buy qty", "qty", field("p", "quantity")),
    prate: col("prate", "Buy rate", "money", field("p", "rate")),
    ptotal: col("ptotal", "Purchase", "money", field("p", "purchase_total")),
    sdate: col("sdate", "Sale date", "date", field("s", "entry_date")),
    sco: col("sco", "Customer", null, name("s"), link("s")),
    sqty: col("sqty", "Sell qty", "qty", field("s", "quantity")),
    srate: col("srate", "Sell rate", "money", field("s", "rate")),
    stotal: col("stotal", "Sale", "money", field("s", "gross_total")),
    udate: col("udate", "Unload date", "date", field("s", "unload_date")),
    uqty: col("uqty", "Unload qty", "qty", field("s", "unload_quantity")),
    paydate: col("paydate", "Payment date", "date", side("payDate")),
    paytotal: col("paytotal", "Received", "money", (r) =>
      r.s ? r.paid : null,
    ),
    days: col("days", "Days", "int", side("days")),
    rent: col("rent", "Rent", "money", (r) => (r.p ? r.rent : null)),
    margin: col("margin", "Margin", "money", side("margin")),
  });
}

export function trackingView(c) {
  const [pCompany, setPCompany] = c.tPCompany;
  const [sCompany, setSCompany] = c.tSCompany;
  const [from, setFrom] = c.tFrom;
  const [to, setTo] = c.tTo;
  const [status, setStatus] = c.tStatus;
  const [mismatch, setMismatch] = c.tMismatch;
  const k = tripColumns(c);
  const t = c.tracking.totals;

  const statusColumn = col(
    "status",
    "Status",
    null,
    (r) => r.status,
    (r) => (
      <>
        {pill(r.status)}{" "}
        {r.mismatch && (
          <span
            className="qty-mismatch"
            title={`Bought and sold quantity differ by ${qty(r.diff)} qtl`}
          >
            <AlertTriangle size={14} />
          </span>
        )}
      </>
    ),
  );

  // A vehicle sold to two or more customers is one row; the sale columns
  // show one line per sale.
  const stack = (r, line) =>
    r.sales?.length > 1 ? (
      <div className="stack-cell">
        {r.sales.map((x) => (
          <div key={x.id}>{line(x)}</div>
        ))}
      </div>
    ) : r.s ? (
      line(r.s)
    ) : (
      "—"
    );
  const total = (r, get) => sum(r.sales || [], get);

  k.sdate = {
    ...k.sdate,
    render: (r) => stack(r, (x) => showDate(x.entry_date)),
  };
  k.sco = {
    ...k.sco,
    value: (r) =>
      (r.sales || [])
        .map((x) => c.companyMap[x.company_id] || "Unknown")
        .join(", "),
    render: (r) => stack(r, (x) => companyLink(c, x.company_id)),
  };
  k.sqty = {
    ...k.sqty,
    value: (r) => (r.s ? total(r, (x) => x.quantity) : null),
    render: (r) => stack(r, (x) => qty(x.quantity)),
  };
  k.srate = {
    ...k.srate,
    value: (r) => (r.s ? r.s.rate : null),
    render: (r) => stack(r, (x) => money(x.rate)),
  };
  k.stotal = {
    ...k.stotal,
    value: (r) => (r.s ? total(r, (x) => x.gross_total) : null),
    render: (r) =>
      r.sales?.length > 1 ? (
        <div className="stack-cell">
          {r.sales.map((x) => (
            <div key={x.id}>{money(x.gross_total)}</div>
          ))}
          <div className="stack-total">
            {money(total(r, (x) => x.gross_total))}
          </div>
        </div>
      ) : r.s ? (
        money(r.s.gross_total)
      ) : (
        "—"
      ),
  };

  return {
    columns: [
      k.vehicle,
      k.pdate,
      k.pco,
      k.pqty,
      k.prate,
      k.ptotal,
      k.sdate,
      k.sco,
      k.sqty,
      k.srate,
      k.stotal,
      c.canSeeFinance && k.days,
      c.isOwner && k.rent,
      c.canSeeFinance && k.margin,
      statusColumn,
    ].filter(Boolean),
    rows: c.tracking.rows,
    rowKey: (r) => r.key,
    sort: c.tSort,
    onSort: c.sortT,
    filters: [
      filter("Supplier", "select", pCompany, setPCompany, c.companyChoices),
      filter("Customer", "select", sCompany, setSCompany, c.companyChoices),
      filter("From", "date", from, setFrom),
      filter("To", "date", to, setTo),
      filter(
        "Status",
        "select",
        status,
        setStatus,
        ["Sold", "Pending", "No purchase"].map((s) => [s, s]),
      ),
      filter("Quantity mismatch", "check", mismatch, setMismatch),
    ],
    onClear: () => {
      [setPCompany, setSCompany, setFrom, setTo, setStatus].forEach((set) =>
        set(""),
      );
      setMismatch(false);
    },
    totals: [
      ["Bought (qtl)", t.pQty, "qty"],
      ["Purchases", t.pTotal, "money"],
      ["Sold (qtl)", t.sQty, "qty"],
      ["Sales", t.sTotal, "money"],
      c.isOwner && ["Rent", t.rent, "money"],
      c.canSeeFinance && ["Margin", t.margin, "money"],
      ["Pending", t.pending, "int"],
    ].filter(Boolean),
    company: c.companyMap[pCompany || sCompany],
  };
}

export function tripsDetailView(c) {
  const [pCompany, setPCompany] = c.vPCompany;
  const [sCompany, setSCompany] = c.vSCompany;
  const [from, setFrom] = c.vFrom;
  const [to, setTo] = c.vTo;
  const [payment, setPayment] = c.vPay;
  const k = tripColumns(c);
  const t = c.tripsView.totals;

  const payColumn = col(
    "paystate",
    "Payment",
    null,
    (r) => r.payState,
    (r) => pill(r.payState),
  );

  return {
    columns: [
      k.vehicle,
      k.pdate,
      k.pco,
      k.prate,
      k.pqty,
      k.ptotal,
      c.isOwner && k.rent,
      k.sdate,
      k.sco,
      k.stotal,
      k.udate,
      k.uqty,
      c.canSeeFinance && k.paydate,
      c.canSeeFinance && k.days,
      c.canSeeFinance && k.paytotal,
      c.canSeeFinance && k.margin,
      c.canSeeFinance && payColumn,
    ].filter(Boolean),
    rows: c.tripsView.rows,
    rowKey: (r) => r.key,
    sort: c.vSort,
    onSort: c.sortV,
    filters: [
      filter("Supplier", "select", pCompany, setPCompany, c.companyChoices),
      filter("Customer", "select", sCompany, setSCompany, c.companyChoices),
      filter("From", "date", from, setFrom),
      filter("To", "date", to, setTo),
      c.canSeeFinance &&
        filter(
          "Payment",
          "select",
          payment,
          setPayment,
          ["Paid", "Part", "Pending"].map((s) => [s, s]),
        ),
    ].filter(Boolean),
    onClear: () =>
      [setPCompany, setSCompany, setFrom, setTo, setPayment].forEach((set) =>
        set(""),
      ),
    totals: [
      ["Bought (qtl)", t.pQty, "qty"],
      ["Purchases", t.pTotal, "money"],
      ["Sales", t.sTotal, "money"],
      c.canSeeFinance && ["Received", t.paid, "money"],
      c.isOwner && ["Rent", t.rent, "money"],
      c.canSeeFinance && ["Margin", t.margin, "money"],
    ].filter(Boolean),
    company: c.companyMap[pCompany || sCompany],
  };
}

export const describeRecord = (r, companyMap) =>
  [
    r.name || companyMap[r.company_id],
    showDate(r.entry_date || r.order_date || r.created_at),
    r.voucher_no || r.po_number,
    r.vehicle_number,
    r.quantity ? `${qty(r.quantity)} qtl` : "",
  ]
    .filter((x) => x && x !== "—")
    .join(" · ");
