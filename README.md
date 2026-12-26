<p align="center">
  <img src="assets/logo.svg" width="112" alt="">
</p>

<h1 align="center">files.mygamestation.app</h1>

<p align="center"><b>The files the MyGS app reads.</b></p>

| File | What it is |
| --- | --- |
| `updates/releases.json` | The releases the app can offer |
| `addons/index.json` | The official add-on list, made in [addons](https://github.com/my-game-station/addons) |
| `install.sh` | The Linux installer, given out at `install.mygamestation.app` |
| `links/` | The small Cloudflare program behind `get.mygamestation.app` and `install.mygamestation.app` |
| `recompgs/index.json` | The RecompGS list, made in [recompgs](https://github.com/my-game-station/recompgs) |

The two lists are signed, and any change to them breaks the signature. Change them in their own repository.
