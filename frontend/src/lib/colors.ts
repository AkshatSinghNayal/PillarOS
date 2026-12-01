function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function luminance(values: number[]) {
  const c = values.map((v) => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
export function readableAccent(hex: string, dark: boolean) {
  const channels = rgb(hex);
  const background = luminance(rgb(dark ? "#111113" : "#FFFFFF"));
  for (let step = 0; step <= 100; step++) {
    const ratio = step / 100;
    const mixed = channels.map((v) =>
      Math.round(v * (1 - ratio) + (dark ? 255 : 0) * ratio),
    );
    const l = luminance(mixed);
    if (
      (Math.max(l, background) + 0.05) / (Math.min(l, background) + 0.05) >=
      4.5
    )
      return "#" + mixed.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  return dark ? "#FFFFFF" : "#000000";
}
export function accentForeground(hex: string) {
  return luminance(rgb(hex)) > 0.179 ? "#09090B" : "#FFFFFF";
}
