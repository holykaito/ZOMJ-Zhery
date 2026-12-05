// Role icon images (Toàn's set, 128px WebP). Kept out of cards/Roles.ts so Node scripts can import the role logic.
import melee from '../assets/roles/melee.webp'; import ranged from '../assets/roles/ranged.webp'; import tank from '../assets/roles/tank.webp';
import heal from '../assets/roles/heal.webp'; import shield from '../assets/roles/shield.webp'; import aoe from '../assets/roles/aoe.webp';
import air from '../assets/roles/air.webp'; import water from '../assets/roles/water.webp'; import siege from '../assets/roles/siege.webp';
import buff from '../assets/roles/buff.webp'; import control from '../assets/roles/control.webp'; import summon from '../assets/roles/summon.webp';
const ICONS: Record<string, string> = { melee, ranged, tank, heal, shield, aoe, air, water, siege, buff, control, summon };
export const roleImg = (id: string) => `<img src="${ICONS[id]}" alt="" draggable="false"/>`;
