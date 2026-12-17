
export function toMinor(value: string): number {
  const normalized = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(
      "Enter a positive amount with at most two decimal places"
    );
  }

  const [whole, fraction = ""] =
    normalized.split(".");

  const minor =
    BigInt(whole) * BigInt(100) +
    BigInt(fraction.padEnd(2, "0"));

  if (
    minor <= BigInt(0) ||
    minor > BigInt(10000000000)
  ) {
    throw new Error(
      "Amount must be between ₹0.01 and ₹10 crore"
    );
  }

  return Number(minor);
}

export function formatMoney(
  value: string | bigint,
  currency = "INR"
): string {
  const amount = BigInt(value);

  const absolute =
    amount < BigInt(0) ? -amount : amount;

  const whole = new Intl.NumberFormat("en-IN")
    .format(absolute / BigInt(100));

  const fraction = String(
    absolute % BigInt(100)
  ).padStart(2, "0");

  const sign = amount < BigInt(0) ? "-" : "";

  const symbol =
    currency === "INR" ? "₹" : `${currency} `;

  return `${sign}${symbol}${whole}.${fraction}`;
}
