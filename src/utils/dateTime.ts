export function isNotPastMinute(isoDatetime: string): boolean {
  const timestamp = Date.parse(isoDatetime);
  if (Number.isNaN(timestamp)) return false;
  const currentMinuteStart = Math.floor(Date.now() / 60_000) * 60_000;
  return timestamp >= currentMinuteStart;
}
