import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const root = fs.realpathSync(new URL("../", import.meta.url));
const { name } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const files = new Map();

// Only ship reachable runtime files. Never follow symlinks outside the source tree.
function resource(file) {
  if (files.has(file)) return files.get(file);
  if (file !== "LICENSE" && (!/^[\w][\w./-]*\.(?:html|js|css|json|png|svg|webp|jpe?g|gif|woff2?|ttf|otf)$/.test(file) ||
      file.split("/").some(part => !part || part.startsWith(".") || part === "_metadata" || part === "node_modules"))) {
    throw new Error(`Invalid resource path: ${file}`);
  }
  const source = path.join(root, file === "LICENSE" ? "" : "src", file);
  const stat = fs.lstatSync(source);
  if (!stat.isFile() || !stat.size || fs.realpathSync(source) !== source) {
    throw new Error(`Invalid or empty resource: ${file}`);
  }
  files.set(file, source);
  return source;
}

function text(file) {
  return fs.readFileSync(resource(file), "utf8");
}

function relativeTo(file, url) {
  const ref = decodeURIComponent(url.split(/[?#]/, 1)[0]);
  if (path.posix.isAbsolute(ref)) throw new Error(`Invalid resource path: ${url}`);
  return path.posix.join(path.posix.dirname(file), ref);
}

function asset(file, url) {
  if (!/^(?:[a-z][\w+.-]*:|\/\/|[?#])/i.test(url)) resource(relativeTo(file, url));
}

const manifest = JSON.parse(text("manifest.json"));
if (!/^[\w-]+$/.test(name) || !/^\d+(\.\d+){0,3}$/.test(manifest.version)) {
  throw new Error("Invalid package name or manifest version");
}
resource("LICENSE");
resource(manifest.background.service_worker);
for (const script of manifest.content_scripts) {
  for (const file of [...script.js, ...(script.css || [])]) resource(file);
}
for (const rule of manifest.declarative_net_request.rule_resources) resource(rule.path);
for (const icon of [manifest.icons, manifest.action.default_icon]) Object.values(icon).forEach(resource);

const html = text("app.html").replace(/<!--[\s\S]*?-->/g, "");
for (const [, url] of html.matchAll(/\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)) asset("app.html", url);
const locales = new Set([manifest.default_locale]);
for (const [, lang] of html.matchAll(/\sdata-lang\s*=\s*["']([^"']+)["']/gi)) locales.add(lang.replaceAll("-", "_"));
for (const locale of locales) {
  resource(`_locales/${locale}/messages.json`);
  resource(`_locales/${locale}/ui.json`);
}

// Link static imports and re-exports without executing extension code.
const modules = new Map();
function moduleFor(file) {
  if (!modules.has(file)) modules.set(file, new vm.SourceTextModule(text(file), { identifier: file }));
  return modules.get(file);
}

// Iteration also visits dependencies discovered in modules and imported stylesheets.
for (const file of files.keys()) {
  if (file.endsWith(".json") && file !== "manifest.json") JSON.parse(text(file));
  if (file.endsWith(".js")) {
    const mod = moduleFor(file);
    if (mod.status === "unlinked") {
      await mod.link((url, parent) => {
        if (!/^\.{1,2}\//.test(url)) throw new Error(`Invalid import in ${parent.identifier}: ${url}`);
        return moduleFor(relativeTo(parent.identifier, url));
      });
    }
  }
  if (file.endsWith(".css")) {
    const css = text(file).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, url] of css.matchAll(/(?:@import\s*(?=["'])|url\(\s*)["']?([^"')]+)/gi)) asset(file, url.trim());
  }
}

const dist = path.join(root, "dist");
const target = path.join(dist, `${name}-${manifest.version}`);
fs.mkdirSync(dist, { recursive: true });
const temp = fs.mkdtempSync(path.join(dist, ".build-"));
const unpacked = path.join(temp, "unpacked");
const archive = path.join(temp, "extension.zip");
const previous = path.join(temp, "previous");
let published = false;
try {
  for (const [file, source] of files) {
    const dest = path.join(unpacked, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest);
  }

  // Archive individual paths relative to the extension root, not its parent folder.
  if (process.platform === "win32") {
    const tar = path.join(process.env.SystemRoot, "System32", "tar.exe");
    execFileSync(tar, ["-a", "-cf", archive, ...files.keys()], { cwd: unpacked });
  } else {
    execFileSync("zip", ["-q", archive, ...files.keys()], { cwd: unpacked });
  }

  // Replace the ZIP last, in one rename. Roll back the folder if either rename fails.
  if (fs.existsSync(target)) fs.renameSync(target, previous);
  try {
    fs.renameSync(unpacked, target);
    fs.renameSync(archive, `${target}.zip`);
    published = true;
  } catch (error) {
    if (!fs.existsSync(unpacked)) fs.renameSync(target, unpacked);
    if (fs.existsSync(previous)) fs.renameSync(previous, target);
    throw error;
  }
  console.log(`${target}${path.sep}\n${target}.zip`);
} finally {
  // Preserve the backup if Windows file locks also prevent rollback.
  if (published || !fs.existsSync(previous)) fs.rmSync(temp, { recursive: true, force: true });
}
