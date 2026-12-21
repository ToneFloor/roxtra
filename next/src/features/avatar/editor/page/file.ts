/** Save something as a file on the computer. */
export function saveFile(name: string, data: Blob | string): void {
  const url = typeof data === "string" ? data : URL.createObjectURL(data), a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  if (typeof data !== "string") setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
const two = (n: number) => String(n).padStart(2, "0");
/** 0.8.0 wrote the weekday and last month in here. */
export const shotName = (d: Date, type: string): string => `ROXTRA Screenshot ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.${type === "jpeg" ? "jpg" : type}`;
