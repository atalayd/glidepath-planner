import { constants, copyFileSync, existsSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

// On Windows Next 16.2 can export a segment as __next.group/page.txt,
// while the router prefetches __next.group.page.txt. Preserve the original.
if (process.platform === "win32") {
  const root = "out";
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith(".txt")) continue;
    const parts = file.split(sep);
    const start = parts.findIndex((part) => part.startsWith("__next."));
    if (start < 0 || start === parts.length - 1) continue;
    const target = join(root, ...parts.slice(0, start), parts.slice(start).join("."));
    if (!existsSync(target)) copyFileSync(join(root, file), target, constants.COPYFILE_EXCL);
  }
}
