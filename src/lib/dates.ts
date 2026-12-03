export function parseTRDate(value: string) {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00+03:00`
    : /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
      ? value
      : `${value}+03:00`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) throw new Error("INVALID_DATE");
  return date;
}

export function istanbulStartOfDay(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "00";
  return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00+03:00`);
}

export function istanbulMonthStart(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).formatToParts(value);
  const year = parts.find((item) => item.type === "year")?.value || "2026";
  const month = parts.find((item) => item.type === "month")?.value || "01";
  return new Date(`${year}-${month}-01T00:00:00+03:00`);
}

export function trDateTime(value: Date) {
  return value.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
}
