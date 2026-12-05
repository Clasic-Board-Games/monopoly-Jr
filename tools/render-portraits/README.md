# Portrait renderer

Renders the hero and guardian portraits in `plugin/client/art/` from the Kids Quest `.glb` characters with three.js
in headless Chrome. Characters are posed with the `Idle_A` clip from the KayKit rig files.

1. Check out `thefamilyhub-online/kidsquest-game` next to this repo and serve their parent folder:
   `python3 -m http.server 8765`.
2. `npm i three playwright-core` in a scratch folder, put `render.html` and `run.mjs` there, and fix the import map
   paths in `render.html` to point at that `node_modules`.
3. `node run.mjs <out-dir> '{"items":[{"url":"/kidsquest-game/assets/quest/chars/Knight.glb","clip":"Idle_A","t":0.4,"mode":"full","yaw":0.4,"out":"hero-knight"}]}'`
   (large characters such as OrcBrute need `"rig":"/kidsquest-game/assets/anims_large/Rig_Large_General.glb"`).
4. Crop to a square and save as 256 px WebP.
