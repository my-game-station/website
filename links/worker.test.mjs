import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker, { newest } from "./worker.js";

const real = JSON.parse(readFileSync(new URL("../updates/releases.json", import.meta.url)));
const systems = ["appimage", "fedora", "arch", "ubuntu", "linux", "phone", "tv", "tv-launcher"];
const ask = (url, list = real, init) => worker.fetch(new Request(url, init), {}, {}, async u =>
  u.endsWith("install.sh") ? new Response("#!/bin/sh\n") : list ? Response.json(list) : new Response("", { status: 500 }));
const release = (tag, prerelease, name, more = {}) => ({ tag_name: tag, prerelease, assets: [{ name, digest: "sha256:" + "a".repeat(64),
  browser_download_url: `https://github.com/my-game-station/mygs/releases/download/${tag}/${name}`, ...more }] });

test("every system of the real list has its own file", async () => {
  const seen = new Set();
  for (const system of systems) {
    const reply = await ask(`https://get.mygamestation.app/${system}`);
    assert.equal(reply.status, 302);
    seen.add(reply.headers.get("location"));
    const [version, url, sum] = (await (await ask(`https://get.mygamestation.app/info/${system}`)).text()).trim().split(" ");
    assert.ok(url === reply.headers.get("location") && url.includes(`/v${version}/`) && sum.length === 64);
  }
  assert.equal(seen.size, systems.length);
  assert.ok(![...seen].some(url => url.endsWith("SHA256SUMS")));
});
test("the highest number wins, and a full release over a pre-release", () => {
  const name = v => `MyGS-${v}-x86_64.AppImage`;
  const list = [release("v0.9.0", true, name("0.9.0")), release("v0.10.0", true, name("0.10.0"))];
  assert.equal(newest(list, "appimage").version, "0.10.0");
  assert.equal(newest([...list, release("v0.8.0", false, name("0.8.0"))], "appimage").version, "0.8.0");
});
test("a file elsewhere, without a sum or with another name is not given", () => {
  const name = "mygs-tv-1.0.0.apk";
  for (const more of [{ browser_download_url: `https://example.com/${name}` }, { digest: "" }])
    assert.equal(newest([release("v1.0.0", false, name, more)], "tv"), null);
  assert.equal(newest([release("v1.0.0", false, "mygs-tv-launcher-1.0.0.apk")], "tv"), null);
});
test("wrong addresses, methods and plain HTTP", async () => {
  for (const path of ["windows", "constructor", "arch/x", "info", "info/arch/x"]) assert.equal((await ask(`https://get.mygamestation.app/${path}`)).status, 404, path);
  assert.equal((await ask("https://get.mygamestation.app/arch", real, { method: "POST" })).status, 405);
  assert.equal((await ask("http://install.mygamestation.app/")).headers.get("location"), "https://install.mygamestation.app/");
  assert.match((await ask("https://get.mygamestation.app/")).headers.get("location"), /#install$/);
  assert.equal(await (await ask("https://install.mygamestation.app/")).text(), "#!/bin/sh\n");
});
test("without the list a browser gets the releases page and the script an error", async () => {
  assert.match((await ask("https://get.mygamestation.app/arch", null)).headers.get("location"), /releases\/$/);
  assert.equal((await ask("https://get.mygamestation.app/info/arch", null)).status, 503);
});

test("the repository sends packages to their release and gives only its own indexes", async () => {
  const seen = [];
  const repo = path => worker.fetch(new Request("https://repo.mygamestation.app" + path), {}, {}, async u => { seen.push(u); return new Response("index"); });
  for (const [path, version, name] of [["/fedora/x86_64/mygs-1.2.3-1.fc45.x86_64.rpm", "1.2.3"], ["/ubuntu/mygs_1.2.3-1_amd64.deb", "1.2.3"], ["/arch/x86_64/mygs-1.2.3-1-x86_64.pkg.tar.zst", "1.2.3"], ["/arch/x86_64/mygs-1.2.3-1-x86_64.pkg.tar.zst.sig", "1.2.3"]]) {
    const reply = await repo(path);
    assert.equal(reply.headers.get("location"), `https://github.com/my-game-station/mygs/releases/download/v${version}/${path.split("/").pop()}`);
  }
  assert.deepEqual(seen, []);
  for (const path of ["/mygs.asc", "/fedora/x86_64/repodata/repomd.xml.asc", "/ubuntu/InRelease", "/arch/x86_64/mygs.db.sig"]) assert.equal(await (await repo(path)).text(), "index", path);
  assert.ok(seen.every(u => /^https:\/\/files\.mygamestation\.app\/repo\/.*\?\d+$/.test(u)));
  for (const path of ["/updates/releases.json", "/ubuntu/../updates/releases.json", "/fedora/x86_64/other-1.2.3-1.fc45.x86_64.rpm", "/arch/x86_64/", "/ubuntu/%2e%2e/install.sh"]) assert.equal((await repo(path)).status, 404, path);
});

test("the Flatpak repository gives small files itself and sends large ones to the release", async () => {
  const site = { summary: "S", large: "https://github.com/my-game-station/mygs/releases/download/v1/\n", "deltas/a%2Bb/superblock": "D" };
  const get = (path, files = site) => worker.fetch(new Request(`https://repo.mygamestation.app/flatpak/${path}`), {}, {}, async url => {
    const name = url.split("/repo/flatpak/")[1].split("?")[0];
    return name in files ? new Response(files[name]) : new Response("", { status: 404 });
  });
  assert.equal(await (await get("summary")).text(), "S");
  assert.equal(await (await get("deltas/a+b/superblock")).text(), "D");
  const large = await get("deltas/a%2Bb/0");
  assert.equal(large.status, 302);
  assert.equal(large.headers.get("location"), "https://github.com/my-game-station/mygs/releases/download/v1/5bbf0c04ee0c053febaa7373417fdb328a6f1eb5132ff6acd20b366d0c851471");
  for (const path of ["large", "refs/heads/x", "objects/../large", "config", "%zz", "summary.idx"]) assert.equal((await get(path)).status, 404, path);
  // Only a release of ours, whatever the site says.
  assert.equal((await get("objects/aa/b.filez", { large: "https://example.com/" })).status, 503);
});
