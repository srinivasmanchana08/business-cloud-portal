import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";

// =====================================================
// Formatting
// =====================================================

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const qtyFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });

export const money = (v) => inr.format(Number(v || 0));
export const qty = (v) => qtyFmt.format(Number(v || 0));

export const showDate = (v) => {
  const [y, m, d] = String(v || "")
    .slice(0, 10)
    .split("-")
    .map(Number);
  if (!y) return "—";
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export function formatValue(value, kind) {
  if (value === null || value === undefined || value === "") return "—";
  if (kind === "money") return money(value);
  if (kind === "qty") return qty(value);
  if (kind === "date") return showDate(value);
  return value;
}

const isNumber = (kind) => ["money", "qty", "int"].includes(kind);

// =====================================================
// Filters (one description -> one control)
// =====================================================

// filter = { label, type: "select" | "date" | "check", value, set, options }
export function Filters({ filters, onClear }) {
  const [open, setOpen] = useState(false);
  if (!filters?.length) return null;
  const active = filters.some((f) => f.value);
  const count = filters.filter((f) => f.value).length;

  return (
    <div className="filter-wrap">
      {/* small screens: filters hide behind this button so the table gets the space */}
      <button
        type="button"
        className="secondary filter-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <SlidersHorizontal size={15} />
        Filters
        {count > 0 && <b className="filter-count">{count}</b>}
      </button>
      <div className={`filter-bar${open ? " open" : ""}`}>
        {filters.map((f) => (
          <label
            key={f.label}
            className={f.type === "check" ? "check-filter" : ""}
          >
            {f.type === "check" ? (
              <span
                title={f.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={f.value}
                  onChange={(e) => f.set(e.target.checked)}
                  style={{ marginRight: "5px" }}
                />
                <AlertTriangle
                  size={16}
                  color={f.value ? "#d98a00" : "#8296aa"}
                />
              </span>
            ) : (
              <>
                {f.label}
                {f.type === "select" ? (
                  <select
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                  >
                    {f.placeholder ? (
                      <option value="" disabled hidden>
                        {f.placeholder}
                      </option>
                    ) : (
                      <option value="">All</option>
                    )}
                    {f.options.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="date"
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                  />
                )}
              </>
            )}
          </label>
        ))}
        {active && (
          <button
            type="button"
            className="secondary clear-filters"
            onClick={onClear}
          >
            <X size={13} /> Clear
          </button>
        )}
      </div>
    </div>
  );
}

// =====================================================
// Table panel
// =====================================================

function SortHead({ column, sort, onSort }) {
  const active = sort?.key === column.key;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <th className={isNumber(column.kind) ? "num" : ""}>
      <button
        type="button"
        className={`sort-btn ${active ? "active" : ""}`}
        onClick={() =>
          onSort(column.key, isNumber(column.kind) ? "desc" : "asc")
        }
      >
        {column.label}
        <Icon size={11} className={active ? "" : "sort-idle"} />
      </button>
    </th>
  );
}

/**
 * view = {
 *   title, columns: [{ key, label, kind, value(row), render?(row) }],
 *   rows, sort, onSort, filters, onClear,
 *   totals: [[label, number, kind]],
 *   rowKey?(row), actions?(row)
 * }
 */
export function TablePanel({
  view,
  loading,
  onExport,
  exporting,
  tools,
  canExcel = true,
}) {
  const { title, columns, rows, totals = [], actions } = view;

  return (
    <div className="panel fill">
      <div className="table-toolbar">
        <div>
          <h3>{title}</h3>
          <p className="muted">
            {loading ? "Loading…" : `${rows.length} records`}
          </p>
        </div>

        <Filters filters={view.filters} onClear={view.onClear} />

        <div className="export-actions">
          {tools}
          {canExcel && (
            <button
              type="button"
              className="secondary"
              disabled={exporting || !rows.length}
              onClick={() => onExport("excel")}
              title="Export to Excel"
              aria-label="Export to Excel"
            >
              <FileSpreadsheet size={16} />
            </button>
          )}
          <button
            type="button"
            className="secondary"
            disabled={exporting || !rows.length}
            onClick={() => onExport("pdf")}
            title="Export to PDF"
            aria-label="Export to PDF"
          >
            <FileText size={16} />
          </button>
        </div>
      </div>

      {view.statement ? (
        <Statement data={view.statement} />
      ) : (
        <div className="table-wrap">
          <table className="summary-table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <SortHead
                    key={c.key}
                    column={c}
                    sort={view.sort}
                    onSort={view.onSort}
                  />
                ))}
                {actions && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={view.rowKey ? view.rowKey(row) : row.id}>
                  {columns.map((c) => (
                    <td key={c.key} className={isNumber(c.kind) ? "num" : ""}>
                      {c.render
                        ? c.render(row)
                        : formatValue(c.value(row), c.kind)}
                    </td>
                  ))}
                  {actions && <td>{actions(row)}</td>}
                </tr>
              ))}
            </tbody>
          </table>

          {!rows.length && !loading && (
            <p className="muted pad">No records found.</p>
          )}
        </div>
      )}

      {totals.length > 0 && !(view.statement?.blocks.length === 1) && (
        <div className="totals-bar one-line">
          <span className="totals-label">Totals</span>
          <div className="totals-items">
            {totals.map(([label, value, kind]) => (
              <div key={label}>
                <span>{label}</span>
                <b>{formatValue(value, kind)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// =====================================================
// Pop-up windows
// =====================================================

export function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const TYPES = ["Customer", "Supplier", "Both"];

// [name, label, type, extra]
const FIELDS = {
  Companies: [
    ["name", "Company name", "text", { required: true }],
    ["company_type", "Type", "select", { options: TYPES, initial: "Both" }],
    ["credit_days", "Credit days", "number"],
    ["phone", "Phone", "text"],
    ["email", "Email", "email"],
    ["address", "Address", "text", { wide: true }],
    ["notes", "Notes", "text", { wide: true }],
  ],
  Purchases: [
    ["entry_date", "Date", "date", { required: true, today: true }],
    ["company_id", "Supplier", "company", { required: true }],
    ["voucher_no", "Voucher no.", "text"],
    ["vehicle_number", "Vehicle number", "text"],
    ["particulars", "Particulars", "text"],
    ["quantity", "Quantity (qtl)", "number"],
    ["rate", "Rate", "number"],
    ["purchase_total", "Total", "number", { total: true }],
    ["cutting_grams", "Cutting (grams per qtl)", "number"],
    ["rusum", "Rusum (per vehicle)", "number"],
    ["notes", "Notes", "text", { wide: true }],
  ],
  Sales: [
    ["entry_date", "Date", "date", { required: true, today: true }],
    ["company_id", "Customer", "company", { required: true }],
    ["voucher_no", "Voucher no.", "text"],
    ["vehicle_number", "Vehicle number", "text"],
    ["quantity", "Quantity (qtl)", "number"],
    ["rate", "Rate", "number"],
    ["gross_total", "Total", "number", { total: true }],
    ["cutting_grams", "Cutting (grams per qtl)", "number"],
    ["rusum", "Rusum (per vehicle)", "number"],
    ["purchase_reference", "Purchase voucher no.", "text"],
    ["unload_date", "Unload date", "date"],
    ["unload_quantity", "Unload quantity (qtl)", "number"],
    ["rejected_quantity", "Rejected quantity (qtl)", "number"],
    ["rejected_reason", "Rejected reason / resold to", "text", { wide: true }],
    ["payment_due_date", "Payment due date", "date"],
    ["notes", "Notes", "text", { wide: true }],
  ],
  Payments: [
    ["payment_date", "Date", "date", { required: true, today: true }],
    ["company_id", "Company", "company", { required: true }],
    [
      "direction",
      "Direction",
      "select",
      { options: ["received", "paid"], initial: "received" },
    ],
    ["amount", "Amount", "number", { required: true, min: 0.01 }],
    ["reference", "Reference", "text"],
    ["notes", "Notes", "text", { wide: true }],
  ],
  Orders: [
    ["order_date", "Order date", "date", { required: true, today: true }],
    ["company_id", "Company", "company", { required: true }],
    ["quantity", "Quantity (qtl)", "number"],
    ["rate", "Rate", "number"],
    ["order_total", "Total", "number", { total: true }],
    ["status", "Status", "text"],
    ["notes", "Notes", "text", { wide: true }],
  ],
  Rents: [
    ["entry_date", "Loading date", "date", { required: true, today: true }],
    ["company_id", "Supplier", "company", { required: true }],
    ["vehicle_number", "Vehicle number", "text", { required: true }],
    ["amount", "Rent amount", "number", { optional: true }],
    ["paid_date", "Paid date", "date"],
    ["account_name", "Paid to (account)", "text"],
    ["notes", "Notes", "text", { wide: true }],
  ],
};

export function RecordModal({
  page,
  title,
  record,
  companies,
  today,
  busy,
  error,
  onSave,
  onClose,
}) {
  const fields = FIELDS[page];
  const [form, setForm] = useState(() =>
    Object.fromEntries(
      fields.map(([name, , type, extra = {}]) => {
        let value = record?.[name] ?? extra.initial ?? "";
        if (!record && extra.today) value = today;
        if (type === "date") value = String(value).slice(0, 10);
        return [name, value];
      }),
    ),
  );

  // Sales: rejected quantity stays 0 unless this box is ticked
  const [rejectedOn, setRejectedOn] = useState(
    Number(record?.rejected_quantity) > 0,
  );
  const isRejectField = (name) =>
    page === "Sales" &&
    (name === "rejected_quantity" || name === "rejected_reason");

  const change = (name, value) =>
    setForm((old) => {
      const next = { ...old, [name]: value };
      const totalField = fields.find((f) => f[3]?.total);
      if (totalField && (name === "quantity" || name === "rate")) {
        const total = Number(next.quantity || 0) * Number(next.rate || 0);
        next[totalField[0]] = Math.round(total * 100) / 100;
      }
      return next;
    });

  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(
      fields.map(([name, , type, extra = {}]) => {
        const value =
          typeof form[name] === "string" ? form[name].trim() : form[name];
        if (value !== "") {
          return [name, type === "number" ? Number(value) : value];
        }
        // empty box: numbers become 0, everything optional becomes "no value"
        return [name, type === "number" && !extra.optional ? 0 : null];
      }),
    );
    if (page === "Sales" && !rejectedOn) {
      body.rejected_quantity = 0;
      body.rejected_reason = null;
    }
    onSave(body);
  };

  // suppliers for purchases / orders / rent, customers for sales
  // (purchase orders and payments list every company)
  const wrongType =
    page === "Sales"
      ? "Supplier"
      : page === "Payments" || page === "Orders"
        ? ""
        : "Customer";
  const choices = companies.filter(
    (c) => c.company_type !== wrongType || c.id === form.company_id,
  );

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          {fields.map(([name, label, type, extra = {}]) => {
            if (isRejectField(name) && !rejectedOn) {
              return name === "rejected_quantity" ? (
                <label key="rejected_on" className="wide check-row">
                  <input
                    type="checkbox"
                    checked={rejectedOn}
                    onChange={(e) => setRejectedOn(e.target.checked)}
                  />
                  Some quantity was rejected
                </label>
              ) : null;
            }
            return (
              <label key={name} className={extra.wide ? "wide" : ""}>
                {label}
                {type === "select" || type === "company" ? (
                  <select
                    value={form[name]}
                    required={extra.required}
                    onChange={(e) => change(name, e.target.value)}
                  >
                    {type === "company" && <option value="">Select…</option>}
                    {type === "company"
                      ? choices.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))
                      : extra.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                  </select>
                ) : (
                  <input
                    type={type}
                    value={form[name]}
                    required={extra.required}
                    step={type === "number" ? "any" : undefined}
                    min={type === "number" ? (extra.min ?? 0) : undefined}
                    onChange={(e) => change(name, e.target.value)}
                  />
                )}
              </label>
            );
          })}
          {rejectedOn && (
            <label className="wide check-row">
              <input
                type="checkbox"
                checked={rejectedOn}
                onChange={(e) => setRejectedOn(e.target.checked)}
              />
              Some quantity was rejected (untick to reset to 0)
            </label>
          )}
        </div>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            <Plus size={14} /> {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function UnloadModal({ sale, today, busy, error, onSave, onClose }) {
  const [date, setDate] = useState(
    String(sale.unload_date || today).slice(0, 10),
  );
  const [quantity, setQuantity] = useState(
    Number(sale.unload_quantity) || sale.quantity || "",
  );
  const [reason, setReason] = useState(sale.rejected_reason || "");
  // default is 0; tick the box only when the customer rejected some quantity
  const [rejectedOn, setRejectedOn] = useState(
    Number(sale.rejected_quantity) > 0,
  );
  const [rejectedQty, setRejectedQty] = useState(
    Number(sale.rejected_quantity) > 0 ? sale.rejected_quantity : "",
  );
  const rejected = rejectedOn ? Number(rejectedQty || 0) : 0;

  return (
    <Modal
      title={`Unload ${sale.vehicle_number || "vehicle"}`}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            unload_date: date,
            unload_quantity: Number(quantity),
            rejected_quantity: rejected,
            rejected_reason: rejected > 0 ? reason.trim() || null : null,
          });
        }}
      >
        <div className="form-grid">
          <label>
            Unload date
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Unload quantity (qtl)
            <input
              type="number"
              required
              min="0"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <label className="wide check-row">
            <input
              type="checkbox"
              checked={rejectedOn}
              onChange={(e) => setRejectedOn(e.target.checked)}
            />
            Some quantity was rejected
          </label>
          {rejectedOn && (
            <label>
              Rejected quantity (qtl)
              <input
                type="number"
                min="0"
                step="any"
                value={rejectedQty}
                onChange={(e) => setRejectedQty(e.target.value)}
              />
            </label>
          )}
          {rejectedOn && (
            <label className="wide">
              Rejected reason / resold to
              <input
                type="text"
                placeholder="e.g. Quality issue - resold to Sivan Agro & Traders"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
        </div>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DuplicatesModal({
  groups,
  describe,
  canDelete,
  onDelete,
  onClose,
}) {
  return (
    <Modal title="Possible duplicates" onClose={onClose}>
      {!groups.length && <p className="muted pad">No duplicates found.</p>}
      {groups.map((group) => (
        <ul className="dup-list" key={group[0].id}>
          {group.map((row, i) => (
            <li key={row.id}>
              <AlertTriangle size={13} /> {describe(row)}
              {i > 0 && canDelete && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onDelete(row)}
                  aria-label="Delete this copy"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ))}
    </Modal>
  );
}

// Drop-down button for the top navigation bar.
// items = [{ id, label, active }]; onPick(id) is called when one is chosen.
export function NavMenu({ label, items, onPick, current }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const anyActive = items.some((i) => i.active);

  // close when tapping outside or pressing Esc
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (box.current && !box.current.contains(e.target)) setOpen(false);
    };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!items.length) return null;

  return (
    <div className="navmenu" ref={box}>
      <button
        type="button"
        className={`subtab ${anyActive ? "active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        {current ? <span className="navmenu-current">{current}</span> : null}
        <ChevronDown size={14} />
      </button>

      {open && (
        <div className="navmenu-list" role="menu">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`navmenu-item ${item.active ? "active" : ""}`}
              onClick={() => {
                setOpen(false);
                onPick(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================
// Company statement: bills on the left, payments on the right
// =====================================================

function StatementBlock({ data }) {
  const dash = (v, fmt) => (v ? fmt(v) : "-");

  return (
    <div className="stmt-block">
      {data.sections.map((sec) => (
        <section className="stmt-card" key={sec.title}>
          <h4>
            {data.company} <span>{sec.selling ? "Sales" : "Purchases"}</span>
          </h4>

          <div className="stmt-body">
            <div className="stmt-bills">
              {/* bills and payments share one table, so both Total rows sit on the same line */}
              <table className="summary-table stmt-table">
                <thead>
                  <tr>
                    <th>Sno</th>
                    <th>Date</th>
                    <th>Vehicle number</th>
                    <th className="num">Quantity</th>
                    <th className="num">Unload qty</th>
                    <th className="num">Rate</th>
                    <th className="num">Totals</th>
                    <th>Cutting</th>
                    <th className="num">Cutting amount</th>
                    <th className="num">Rusum</th>
                    <th className="num">Total</th>
                    <th className="stmt-gap" />
                    <th colSpan={2}>Payments</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({
                    length: Math.max(
                      sec.rows.length,
                      sec.payments.length + (sec.tds > 0 ? 1 : 0),
                    ),
                  }).map((_, i) => {
                    const r = sec.rows[i];
                    const pay =
                      i < sec.payments.length
                        ? {
                            label: showDate(sec.payments[i].date),
                            amount: sec.payments[i].amount,
                          }
                        : i === sec.payments.length && sec.tds > 0
                          ? { label: "TDS", amount: sec.tds, tds: true }
                          : null;

                    return (
                      <tr key={r ? r.id : `extra-${i}`}>
                        {r ? (
                          <>
                            <td>{r.sno}</td>
                            <td>{showDate(r.date)}</td>
                            <td>{r.vehicle || "—"}</td>
                            <td className="num">
                              {r.parts ? (
                                <div className="stack-cell">
                                  {r.parts.map((p, n) => (
                                    <div key={n}>{qty(p.quantity)}</div>
                                  ))}
                                  <div className="stack-total">
                                    {qty(r.quantity)}
                                  </div>
                                </div>
                              ) : (
                                qty(r.quantity)
                              )}
                            </td>
                            <td className="num">
                              {r.unload === null ? "—" : qty(r.unload)}
                            </td>
                            <td className="num">
                              {r.parts ? (
                                <div className="stack-cell">
                                  {r.parts.map((p, n) => (
                                    <div key={n}>{money(p.rate)}</div>
                                  ))}
                                </div>
                              ) : (
                                money(r.rate)
                              )}
                            </td>
                            <td className="num">
                              {r.parts ? (
                                <div className="stack-cell">
                                  {r.parts.map((p, n) => (
                                    <div key={n}>{money(p.totals)}</div>
                                  ))}
                                  <div className="stack-total">
                                    {money(r.totals)}
                                  </div>
                                </div>
                              ) : (
                                money(r.totals)
                              )}
                            </td>
                            <td>{r.cuttingText}</td>
                            <td className="num">{dash(r.cutting, money)}</td>
                            <td className="num">{dash(r.rusum, money)}</td>
                            <td className="num">{money(r.total)}</td>
                          </>
                        ) : (
                          <td colSpan={11} />
                        )}
                        <td className="stmt-gap" />
                        {pay ? (
                          <>
                            <td className={pay.tds ? "stmt-tds" : ""}>
                              {pay.label}
                            </td>
                            <td className={`num ${pay.tds ? "stmt-tds" : ""}`}>
                              {money(pay.amount)}
                            </td>
                          </>
                        ) : (
                          <td colSpan={2} />
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total</td>
                    <td className="num">{qty(sec.sums.quantity)}</td>
                    <td className="num">
                      {sec.selling ? qty(sec.sums.unload) : "—"}
                    </td>
                    <td />
                    <td className="num">{money(sec.sums.totals)}</td>
                    <td />
                    <td className="num">{money(sec.sums.cutting)}</td>
                    <td className="num">{money(sec.sums.rusum)}</td>
                    <td className="num">{money(sec.sums.total)}</td>
                    <td className="stmt-gap" />
                    <td className="stmt-paytotal">Total</td>
                    <td className="num stmt-paytotal">
                      {money(sec.sums.paid)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="stmt-sum">
            <div>
              <span>Total</span>
              <b>{money(sec.sums.total)}</b>
            </div>
            <div>
              <span>Payments</span>
              <b>{money(sec.sums.paid)}</b>
            </div>
            <div className={sec.sums.balance > 0 ? "due" : ""}>
              <span>
                Balance{" "}
                {sec.sums.balance > 0
                  ? sec.selling
                    ? "(to receive)"
                    : "(to pay)"
                  : ""}
              </span>
              <b>{money(sec.sums.balance)}</b>
            </div>
          </div>
        </section>
      ))}

      {data.net !== null && (
        <div className="stmt-net">
          <span>Net (receive - pay)</span>
          <b className={data.net < 0 ? "due" : ""}>{money(data.net)}</b>
          <small>{data.net < 0 ? "we pay" : "we receive"}</small>
        </div>
      )}
    </div>
  );
}

function Statement({ data }) {
  return (
    <div className="statement">
      {data.blocks.map((block) => (
        <StatementBlock key={block.id} data={block} />
      ))}
    </div>
  );
}
