export const HOSPITAL_TIME_ZONE = "Asia/Kolkata";

export function hospitalDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: HOSPITAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function hospitalTime(now = new Date()): string {
  return now.toLocaleTimeString("en-US", {
    timeZone: HOSPITAL_TIME_ZONE, hour: "2-digit", minute: "2-digit",
  });
}
