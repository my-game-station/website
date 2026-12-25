# mygamestation.app

The files behind [mygamestation.app](https://mygamestation.app). The MyGS app reads three of them:

- `updates/releases.json`: the releases it can offer.
- `extensions/index.json`: the official extension list, made in [extensions](https://github.com/my-game-station/extensions).
- `recompgs/index.json`: the RecompGS list, made in [recompgs](https://github.com/my-game-station/recompgs).

The two lists are signed, and any change to them breaks the signature. Change them in their own repository.
