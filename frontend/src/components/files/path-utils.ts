export interface Breadcrumb {
  label: string;
  path: string;
}

const WINDOWS_DRIVE = /^[A-Za-z]:/;

// API はサーバーの OS のパスをそのまま返すので、POSIX と Windows の両方を扱う。
// node:path を使う案もあるが、ブラウザでは使えず、サーバーの OS とも一致しない。
function separatorOf(path: string): "/" | "\\" {
  return WINDOWS_DRIVE.test(path) ? "\\" : "/";
}

export function toBreadcrumbs(path: string): Breadcrumb[] {
  const separator = separatorOf(path);
  const [head = "", ...rest] = path.split(separator);
  const root = separator === "/" ? "/" : `${head}\\`;
  const crumbs: Breadcrumb[] = [{ label: separator === "/" ? "/" : head, path: root }];
  let current = root;
  for (const segment of rest) {
    if (segment === "") {
      continue;
    }
    current = current.endsWith(separator)
      ? `${current}${segment}`
      : `${current}${separator}${segment}`;
    crumbs.push({ label: segment, path: current });
  }
  return crumbs;
}

export function joinPath(directory: string, name: string): string {
  const separator = separatorOf(directory);
  return directory.endsWith(separator) ? `${directory}${name}` : `${directory}${separator}${name}`;
}

export function fileNameOf(path: string): string {
  return path.split(separatorOf(path)).at(-1) ?? "";
}
