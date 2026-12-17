
import type { Statement } from "@/types/services";

export function paymentAmountMinor(
  value: string
): number {
  const normalized = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(
      "Enter a valid amount with up to two decimal places."
    );
  }

  const [whole, fraction = ""] =
    normalized.split(".");

  const amount =
    BigInt(whole) * BigInt(100) +
    BigInt(fraction.padEnd(2, "0"));

  if (
    amount <= BigInt(0) ||
    amount > BigInt(10000000)
  ) {
    throw new Error(
      "Amount must be between ₹0.01 and ₹1,00,000."
    );
  }

  return Number(amount);
}

export function displayMoney(
  amountMinor: number,
  currency = "INR"
): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

export function displayDate(
  value: string | null
): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return date.toLocaleString("en-IN");
}

export function statusLabel(value: string) {
  return value
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}

export function csvCell(
  value: string | number
): string {
  let text = String(value);

  // Prevent spreadsheet formula injection.
  if (/^[\s]*[=+\-@\t\r\n]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function statementCsv(
  statement: Statement
): string {
  const rows: Array<Array<string | number>> = [
    [
      "Transaction ID",
      "Direction",
      "Amount",
      "Currency",
      "Date",
    ],
    ...statement.entries.map(entry => [
      entry.transaction_id,
      entry.direction,
      (entry.amount_minor / 100).toFixed(2),
      entry.currency,
      entry.created_at,
    ]),
  ];

  return rows
    .map(row => row.map(csvCell).join(","))
    .join("\r\n");
}

export function downloadStatement(
  statement: Statement
) {
  const blob = new Blob(
    ["\uFEFF", statementCsv(statement)],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download =
    `fincore-statement-${statement.wallet.id}.csv`;

  document.body.appendChild(anchor);

  anchor.click();
  anchor.remove();

  window.setTimeout(
    () => URL.revokeObjectURL(url),
    1000
  );
}
