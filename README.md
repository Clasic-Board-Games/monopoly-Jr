# Kids Quest: Kingdom Keys

A junior property board game set in the world of [Kids Quest](https://github.com/thefamilyhub-online/kidsquest-game),
built as a plug-in for the [Clasic Board Games launcher](https://github.com/Clasic-Board-Games/Game-Launcher).
2 to 4 heroes, one die, about 20 minutes, ages 5 and up. Bots fill empty seats.

> **Status: playable beta (v0.2.0).** Works on phones (portrait and landscape), tablets and desktops. The rules, board, bots and launcher plug-in all work. The logo and cover are
> placeholders until the final brand art is ready.

Everything here is original: the name, the board, the space and card wording and the art. The game uses the classic
junior property-trading mechanics (roll, buy, double tolls for a full color set, first one broke ends it), which
are not protected, but no other game's name, artwork or text.

## How it plays

* Roll one die and walk your hero around a 32-space kingdom.
* **Free realm?** Buy it or pass (you can only buy what you can afford). **Someone else's?** Pay the toll. Own both spaces of a color and the toll doubles.
* **Town Gate**: collect 2 coins each time you pass. **Puzzle Doors**: answer a math question for 2 coins
  (easy adding, adding and taking away, or times tables; set by the host).
* **Potion Shops** and the **Dungeon Cell** put coins in the **Treasure Chest**. Land on it to take them all.
* **Stables** let you ride to the next stable. **Quest Cards** help or trick you (Escape Keys, banners, the Witch).
* **Witch's Trap** sends you to the Dungeon Cell. Pay 1 coin or use an Escape Key to leave.
* The game ends when a hero runs out of coins or the Royal Bank runs dry (or after a set number of rounds). The richest
  hero wins.

The eight realm pairs are places from Kids Quest: the Old Crypt and Bone Catacombs, Frostpeak, Hero Village (Fern's Pet
Grove, Sage Mira's Library), the Market (Bram's Trading Post, Greta's Forge), the Orc Lands, Sunscorch, the Haunted Wood
and Castle Vladimir.

## What's in the repo

| Path | What it is |
| --- | --- |
| `plugin/` | The launcher plug-in. Point `games.json` at this folder (see below). |
| `plugin/manifest.json` | Name, lobby options (bots, puzzle level, game length), stats, Elo ranking, leaderboard. |
| `plugin/server.js` | The launcher's `setup / move / view / result / turn` contract. Plays the bot seats after each move. |
| `plugin/client/rules.js` | **The rules, as one pure module** (like `packages/rules` in the Acquire repo). Board, buy-or-pass, cards, tolls, puzzles, bots, views, results. The server and the stand-alone mockup both run this one file. |
| `plugin/client/index.html`, `game.js`, `style.css` | The board. Inside the launcher it uses the launcher SDK. Opened on its own it runs a hot-seat game with bots. |
| `plugin/client/art/` | Hero and realm-guardian portraits rendered from the Kids Quest 3D characters (KayKit, CC0). |
| `plugin/client/fonts/` | Lilita One and Nunito (SIL OFL), the Kids Quest fonts. |
| `test/` | Rules and plug-in tests, including 300 full bot games. |
| `tools/serve.js` | Serves the stand-alone mockup. |
| `tools/render-portraits/` | The three.js script that renders the portraits from the Kids Quest `.glb` models. |

## Run it

Needs Node.js 20 or newer. No dependencies.

```bash
npm test      # rules and plug-in tests
npm start     # stand-alone mockup at http://localhost:5180/client/
```

## Add it to the launcher

In the Game-Launcher repo, add this to `games.json` and run `npm run games:sync`:

```json
{ "repo": "Clasic-Board-Games/monopoly-Jr", "ref": "main", "path": "plugin" }
```

Or, while developing, link this folder into the launcher (the folder name must match the game id):

```bash
ln -s /path/to/monopoly-Jr/plugin /path/to/Game-Launcher/games/kingdom-keys
```

The game then shows up in the library. The host picks bots, puzzle level and game length in the lobby; the launcher
handles seats, turns, reconnects, results and the Kingdom rating.

## Publishing a new version

1. Merge your changes to `main` here (CI runs the tests and checks the plug-in loads in the launcher).
2. Bump `version` in `plugin/manifest.json` and `package.json`, and tag the release, for example
   `git tag v0.2.0 && git push origin v0.2.0` (or make a GitHub release).
3. In Game-Launcher's `games.json`, set this game's `ref` to the new tag (or leave it on `main` to always ship the
   latest).
4. On the games server: `cd Game-Launcher && git pull && docker compose up -d --build`. The build fetches the game.
   Do it when nobody is mid-game, because live games end when the launcher restarts.

## How it fits with Skyline Syndicate (Acquire)

Skyline Syndicate is an *external* game with its own Colyseus server, 3D client and signed-results contract. Kingdom
Keys keeps the same split, a pure rules module that is the only referee plus a thin client that draws views, but runs
as a *plug-in* inside the launcher, so it needs no server or container of its own. If it later needs voice, video or
its own lobby, `plugin/client/rules.js` can move into a `packages/rules` workspace and be hosted the way Acquire is.

## Credits

* 3D characters: KayKit by Kay Lousberg (CC0), as used in Kids Quest.
* Fonts: Lilita One and Nunito, SIL Open Font License (see `plugin/client/fonts/`).
