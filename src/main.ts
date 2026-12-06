import { castSpell } from './skills/Spells';
import Phaser from 'phaser';
import './ui/ui.css';
import './ui/theme.css';
import './ui/polish.css';
import './ui/endless.css';
import { BootScene } from './scenes/BootScene';
import { BattleScene } from './scenes/BattleScene';
import { GAME_W, GAME_H, setLayout, wantsDesktop } from './scenes/layout';

import { initDiscord } from './core/discord';
import { loadCachedBalance } from './data/liveBalance';
loadCachedBalance();
setLayout(wantsDesktop());
import { App } from './ui/App';
import { CARD_MAP } from './data/cards';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#140f1c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, BattleScene],
});

const app = new App(game, document.getElementById('ui')!, document.getElementById('game')!);
// Load the HUD fonts before the first battle so canvas text never renders with a fallback face.
const fontsReady = document.fonts
  ? Promise.all([document.fonts.load('20px Oswald', '0123456789:'), document.fonts.load('800 20px Alegreya', 'Aa Tuyết Nữ')]).catch(() => undefined)
  : Promise.resolve();
Promise.all([initDiscord(), BootScene.ready, Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))])]).then(() => app.start());
(window as any).__zomj = { game, app, cards: CARD_MAP, castSpell };
