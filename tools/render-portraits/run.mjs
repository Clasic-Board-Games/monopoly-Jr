import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [,, outDir, specJson] = process.argv;
const spec = JSON.parse(specJson);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 600, height: 600 } });
p.on('console', m => console.log('console:', m.text()));
p.on('pageerror', e => console.log('err:', e.message));
await p.goto('http://127.0.0.1:8765/scratch/render/page/render.html');
await p.waitForFunction(() => window.ready);
const clips = await p.evaluate(u => listClips(u), '/kidsquest-game/assets/anims/Rig_Medium_General.glb');
if (spec.listOnly) { console.log(clips.join(', ')); await b.close(); process.exit(0); }
for (const it of spec.items) {
  if (it.rig) console.log(await p.evaluate(u => listClips(u), it.rig));
  const data = await p.evaluate(a => renderChar(a.url, a.clip, a.t, a.mode, a.yaw), it);
  fs.writeFileSync(`${outDir}/${it.out}.png`, Buffer.from(data.split(',')[1], 'base64'));
  console.log('wrote', it.out);
}
await b.close();
