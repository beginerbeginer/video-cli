const SECONDS_PATTERN = /^\d+(?:\.\d+)?$/;
const HMS_PATTERN = /^(\d{2,}):([0-5]\d):([0-5]\d(?:\.\d+)?)$/;

// Why not Number() だけで読む: "1e3" や "-5"、"0x10" まで数値として通ってしまい、
// API（validation/value_validators.py の parse_time_input）が受け付けない形を画面で正しいと言ってしまう。
export function parseTimeInput(raw: string): number | undefined {
  const text = raw.trim();
  if (SECONDS_PATTERN.test(text)) {
    return Number(text);
  }
  const match = HMS_PATTERN.exec(text);
  if (match === null) {
    return undefined;
  }
  const [, hours = "0", minutes = "0", seconds = "0"] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

const pad2 = (value: number) => String(value).padStart(2, "0");

// 0.1 + 0.2 のような浮動小数の誤差で "00:00:00.30000000000000004" と出さないよう、小数は 3 桁で丸める。
const roundMillis = (value: number) => Math.round(value * 1000) / 1000;

export function formatHms(totalSeconds: number): string {
  const rounded = roundMillis(totalSeconds);
  const whole = Math.floor(rounded);
  const fraction = roundMillis(rounded - whole);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  const fractionText = fraction === 0 ? "" : String(fraction).slice(1);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}${fractionText}`;
}

export function formatDurationJa(totalSeconds: number): string {
  const rounded = roundMillis(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = roundMillis(rounded % 60);
  const parts = [
    hours > 0 ? `${String(hours)}時間` : "",
    minutes > 0 ? `${String(minutes)}分` : "",
    seconds > 0 ? `${String(seconds)}秒` : "",
  ].join("");
  return parts === "" ? "0秒" : parts;
}
