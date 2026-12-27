// get.mygamestation.app/<system> sends a browser to the newest file of that system on GitHub.
// get.mygamestation.app/info/<system> says the same as text, for the install script: version, address, SHA-256.
// install.mygamestation.app gives the install script.
// repo.mygamestation.app is the package repository of dnf, apt and pacman: the signed indexes come from repo/ of this site,
// and a package from its GitHub release. The indexes hold every package's checksum.
const FILES = "https://files.mygamestation.app/";
// The script lives with the app it installs.
const INSTALLER = "https://raw.githubusercontent.com/my-game-station/mygs/main/install.sh";
const RELEASES = "https://github.com/my-game-station/mygs/releases/";
const GUIDES = "https://github.com/my-game-station/mygs#install";
const NAMES = {
  appimage: v => `MyGS-${v}-x86_64.AppImage`,
  fedora: v => new RegExp(`^mygs-${v.replaceAll(".", "\\.")}-1\\.fc\\d+\\.x86_64\\.rpm$`),
  arch: v => `mygs-${v}-1-x86_64.pkg.tar.zst`,
  ubuntu: v => `mygs_${v}-1_amd64.deb`,
  linux: v => `mygs-${v}-linux-x86_64.tar.zst`,
  phone: v => `mygs-phone-${v}.apk`,
  tv: v => `mygs-tv-${v}.apk`,
  "tv-launcher": v => `mygs-tv-launcher-${v}.apk`,
};

/** The package files the three indexes name, with the version in them. */
const PACKAGES = [
  /^\/fedora\/x86_64\/(mygs-(\d+\.\d+\.\d+)-1\.fc\d+\.x86_64\.rpm)$/,
  /^\/ubuntu\/(mygs_(\d+\.\d+\.\d+)-1_amd64\.deb)$/,
  /^\/arch\/x86_64\/(mygs-(\d+\.\d+\.\d+)-1-x86_64\.pkg\.tar\.zst(?:\.sig)?)$/,
];
const INDEXES = /^\/(mygs\.asc|fedora\/mygs\.repo|fedora\/x86_64\/repodata\/[\w.-]+|ubuntu\/(InRelease|Packages|Packages\.gz|mygs\.sources)|arch\/x86_64\/mygs\.(db|files)(\.sig)?)$/;

/** The Flatpak repository: small files from this site, large ones from the release that `large` names, under the SHA-256 of
 *  their path (tools/flatpak_repo.py). Flatpak checks all of them against the signed summary. */
const FLATPAK = /^\/flatpak\/(config|summary|summary\.sig|mygs\.flatpakrepo|MyGS\.flatpakref|(summaries|objects|deltas|delta-indexes|appstream)\/[\w.+-]+(\/[\w.+-]+)*)$/;

async function flatpak(path, read) {
  const site = `${FILES}repo/flatpak/`;
  // An index of one release must not come with the signature of another.
  const fresh = /^summar/.test(path) ? `?${Math.floor(Date.now() / 60000)}` : "";
  const file = await read(`${site}${path.replaceAll("+", "%2B")}${fresh}`);
  if (file.ok) return new Response(file.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
  if (file.status !== 404) return text("Not available right now.\n", 503);
  if (!/^(objects|deltas)\//.test(path)) return text("Not in this repository.\n", 404);
  const large = await read(`${site}large`);
  const address = large.ok ? (await large.text()).trim() : "";
  if (!address.startsWith("https://github.com/my-game-station/")) return text("Not available right now.\n", 503);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path)));
  return Response.redirect(address + Array.from(digest, b => b.toString(16).padStart(2, "0")).join(""), 302);
}

async function repository(path, read) {
  const [, wanted] = FLATPAK.exec(path.replaceAll("%2B", "+")) ?? [];
  if (wanted && !wanted.split("/").some(part => /^\.+$/.test(part))) return flatpak(wanted, read);
  for (const pattern of PACKAGES) {
    const found = pattern.exec(path);
    if (found) return Response.redirect(`${RELEASES}download/v${found[2]}/${found[1]}`, 302);
  }
  if (!INDEXES.test(path)) return text("Not in this repository.\n", 404);
  // The minute in the address keeps an old index out of a cache on the way: index and signature must be of one release.
  const file = await read(`${FILES}repo${path}?${Math.floor(Date.now() / 60000)}`);
  if (!file.ok) return text("Not available right now.\n", file.status === 404 ? 404 : 503);
  return new Response(file.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
}

const parts = tag => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number);
const newer = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The newest file for `system`: from a full release when there is one, else from a pre-release. */
export function newest(list, system) {
  const releases = list.filter(r => parts(r.tag_name));
  const full = releases.filter(r => !r.prerelease);
  for (const release of (full.length ? full : releases).sort((a, b) => newer(parts(b.tag_name), parts(a.tag_name)))) {
    const version = release.tag_name.slice(1);
    const name = NAMES[system](version);
    const file = release.assets.find(a => name instanceof RegExp ? name.test(a.name) : a.name === name);
    // Only our own release files, whatever the list says.
    if (file?.browser_download_url === `${RELEASES}download/v${version}/${file?.name}` && /^sha256:[0-9a-f]{64}$/.test(file.digest))
      return { version, url: file.browser_download_url, sha256: file.digest.slice(7) };
  }
  return null;
}

const text = (body, status = 200) => new Response(body, {
  status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" } });

export default {
  async fetch(request, _env, _context, read = url => fetch(url, { cf: { cacheTtl: 60 } })) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return text("Only GET.\n", 405);
    // A script or a program is never given over plain HTTP, where someone on the way could change it.
    if (url.protocol === "http:") return Response.redirect(`https://${url.host}${url.pathname}`, 301);
    if (url.hostname.startsWith("install.")) {
      const script = await read(INSTALLER);
      return script.ok ? text(await script.text()) : text("echo 'The MyGS installer is not available right now. Try again later.' >&2; exit 1\n", 503);
    }
    if (url.hostname.startsWith("repo.")) return url.pathname === "/" ? Response.redirect(GUIDES, 302) : repository(url.pathname, read);
    const [, first, second, ...rest] = url.pathname.replace(/\/$/, "").split("/");
    if (!first) return Response.redirect(GUIDES, 302);
    const info = first === "info";
    const system = info ? second : first;
    if (rest.length || (!info && second) || !Object.hasOwn(NAMES, system ?? "")) return text("No such download.\n", 404);
    const list = await read(FILES + "updates/releases.json");
    const file = list.ok ? newest(await list.json(), system) : null;
    if (info) return file ? text(`${file.version} ${file.url} ${file.sha256}\n`) : text("Not available right now.\n", 503);
    return Response.redirect(file ? file.url : RELEASES, 302);
  },
};
