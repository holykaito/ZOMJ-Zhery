# ZOMJ Combat

Prototype game chiến thuật thời gian thực 2D (TypeScript + Phaser 3 + Vite). Chơi được trên điện thoại và máy tính, không cần hình ảnh bên ngoài.

## Chạy

```bash
npm install
npm run dev          # chơi thử tại http://localhost:5173
npm test             # kiểm tra không giao diện: luật chơi, từng thẻ, 20 trận AI vs AI
npm run build        # bản build nhiều file trong dist/
npm run build:single # 1 file HTML tự chứa trong dist-single/index.html
```

## Cấu trúc mã nguồn (`src/`)

| Module | Nội dung |
|---|---|
| `data/` | **Toàn bộ chỉ số**: `cards.ts` (44 thẻ, bộ bài mẫu), `config.ts` (sân, thời gian, quỷ hỏa, đền, cấp thẻ, phần thưởng, độ khó AI), `types.ts` |
| `core/` | Toán học, RNG có seed, sự kiện trận đấu, lưu trữ localStorage |
| `entities/` | `Unit` (thức thần, đại linh, đền), `Projectile`, `Zone`, `Status` |
| `combat/` | `World` (vòng lặp trận, máy trạng thái IDLE/MOVE/ATTACK, sát thương, hồi máu, thắng/thua/hiệp phụ), `Attack`, `Targeting`, `StatusSystem` |
| `movement/` | Tìm đường qua cầu, chặn sông, va chạm mềm |
| `cards/` | Vòng xoay bài, vùng triệu hồi, chỉ số theo cấp, nâng cấp/gộp thẻ |
| `skills/` | `SkillRegistry` (kỹ năng thức thần/đại linh dạng hook), `Spells` (8 phép) |
| `ai/` | `AIController`: thủ, phản công, đánh đường yếu, tank + dps, dùng phép theo cụm, quản lý quỷ hỏa, có thời gian phản ứng |
| `animation/` | `SpriteAnimation` (sheet 4x8, 8 hướng), `SpriteLibrary`, `PlaceholderArt` (chibi vẽ bằng code) |
| `scenes/` | `BootScene`, `BattleScene`, vẽ sân, hiệu ứng |
| `ui/` | HUD trận đấu (Phaser) và các màn hình HTML/CSS: Menu, Bộ bài, Bộ sưu tập, Chi tiết thẻ, Cài đặt, Kết quả |
| `assets/` | Chỗ đặt sprite sheet thật sau này |

Logic trận đấu (`World`) không phụ thuộc Phaser, nên test chạy được cả trận trong Node.

## Thêm / chỉnh nhân vật

1. Thêm một mục vào `CARDS` trong `src/data/cards.ts` (chỉ số, `skills: [{ id, params }]`, màu và chữ cho placeholder).
2. Nếu cần cơ chế mới: thêm một entry vào `SKILLS` trong `src/skills/SkillRegistry.ts` với các hook `onSpawn / onUpdate / onBeforeAttack / onHit / onKill / onDamaged / onAllyDamaged`.
3. Chạy `npm test` (test tự triệu hồi từng thẻ và chạy 20 giây để bắt lỗi).

## Thêm sprite thật

Cách nhanh nhất: đặt `<id>_walk.webp` (4 cột x 8 hàng) vào `src/assets/sprites/` rồi thêm một dòng vào `src/assets/spriteManifest.ts` (đang có Tửu Thôn Đồng Tử, Cốt Nữ, Tiêu Đồ, Hắc Vô Thường, frame 128px). Ảnh được đóng gói luôn vào bản build; ảnh chân dung trên thẻ được cắt tự động từ frame đầu tiên hướng Nam.

Hoặc khai báo URL trực tiếp trong thẻ:

Đặt ảnh vào `public/assets/...` rồi khai báo trong thẻ:

```ts
sprite: {
  walk:   { url: 'assets/xich_walk.webp', frameWidth: 64, frameHeight: 64, fps: 9 }, // 4 cột x 8 hàng: S, SE, E, NE, N, NW, W, SW
  attack: { url: 'assets/xich_attack.png', frameWidth: 64, frameHeight: 64, cols: 4, rows: 8 },
  scale: 0.9, pivotX: 0.5, pivotY: 0.9, offsetX: 0, offsetY: -4,
}
```

Idle / Attack / Skill / Death đều tùy chọn; thiếu sheet nào thì dùng walk hoặc placeholder. Khi đứng yên giữ frame đầu của hướng hiện tại.

## Phạm vi v1

Bố cục: màn hình rộng (≥900px, nằm ngang) dùng bố cục máy tính (sân giữa, bảng thông tin trái, bài 2x2 bên phải, phím 1-4/Esc/Space); điện thoại dùng bố cục dọc. Xem `src/scenes/layout.ts` và `src/ui/BattleHUD.ts`.

Có: đấu 1v1 với AI (3 độ khó), 44 thẻ, cấp thẻ 1-10 (gộp thẻ trùng + vàng, nhận từ phần thưởng trận), 3 bộ bài lưu localStorage.
Chưa có: PvP online, âm thanh, gacha, cửa hàng, ngự hồn, cấp tài khoản.

## Card spreadsheet

The balance workbook `data/ZOMJ_Cards.xlsx` is the editable source for numbers and card texts.

- Green columns (pale-yellow cells) are editable; gray columns are computed or view-only; dark columns are row keys.
- `npm run import-cards [-- file.xlsx] [--dry]` validates the edited workbook (numbers, ranges, integers) and merges every difference into `src/data/balance.json`. `cards.ts` and `config.ts` apply that file over their code defaults.
- `npm run export-cards` rewrites the workbook from the current game values (run it after changing code defaults or adding cards).
- Column definitions live in `scripts/cardSheet.ts`; `scripts/xlsxRead.ts` is a tolerant reader so files saved by Excel, LibreOffice or Google Sheets load.
- Adding cards, skills or rows is a code change; the workbook only edits existing values.

## Map art

The arena is built from Toàn's map sheets in `art-src/map/` (base map, two decor sheets, guard and king shrines).
`python3 scripts/build-map-assets.py` cuts them into WebP sprites in `src/assets/map/` (registered in
`src/assets/mapAssets.ts`). `scenes/ArenaArt.ts` composes the static layers (ground + decor below, banks / forest /
bridges / torii above), and `BattleScene` scrolls two copies of the water texture between them for flowing water.
Enemy shrines use the red front view, player shrines the blue back view (they face the river).


## Working on this repo with an AI assistant (ChatGPT, Claude, ...)

**Setup / verify:** `npm install`, then `npm run typecheck && npm test` before every commit (tests run the whole sim headless: rules, every card, 20 AI-vs-AI matches). `npm run dev` to play, `npm run build:single` for a one-file build (`dist-single/index.html`).

**Determinism rule (critical, PvP depends on it):** online PvP is lockstep — both phones simulate the same `World` from the same seed and only exchange card plays. All simulation code (`src/combat`, `skills`, `movement`, `ai`, `entities`, `cards`) must be bit-identical on every device:
- never use `Math.random`, `Date`, `performance.now`, `Math.hypot/sin/cos/atan2` there; use the seeded RNG in `src/core` and `hyp/dsin/dcos/datan2` from `src/core/dmath.ts`;
- no iteration order that depends on object/Map insertion from non-deterministic sources, no floating-point from rendering state.
Check sync with `npx tsx scripts/diag/pvp-sync.ts`.

**Excel balance flow:** `data/ZOMJ_Cards.xlsx` is the designer's (Toàn's) editable source. Flow: edit/receive xlsx -> `npm run import-cards -- path/to.xlsx` (use `--dry` first) -> merges diffs into `src/data/balance.json` (applied over defaults in `cards.ts`/`config.ts`) -> `npm test` -> `npm run export-cards` to rewrite the workbook. Adding cards/skills/columns is a code change (`scripts/cardSheet.ts`).

**Backend:** Supabase free tier (accounts, cloud save, leaderboard, card-request board, PvP matchmaking/results, admin). Schema/RPCs are in `supabase/*.sql`; run in order: phase1, 1b, 1c, 1d, 2, 3, 4, 5, 6, 7, 8-admin-manage, 8-admin-users, 9-admin-v114, 10-admin-card-tiers, 11-admin-maintenance, 12-pvp-events, 13-announce-multi. The publishable (anon) key is meant to be public; never commit service-role keys.

**Conventions:** UI text is Vietnamese. Keep changes small and run tests. Art sources are in `art-src/` (map sheets, portraits); `scripts/build-map-assets.py` regenerates map WebP.


## Vô Tận Dạ Hành (v124)
Endless PvE defence mode. Code in `src/endless/` (config.ts = all balance numbers, blessings.ts, waves.ts, bosses.ts, events.ts, controller.ts, store.ts), UI in `src/ui/EndlessUI.ts`, engine hooks in `src/combat/ext.ts`. Server: `supabase/phase14-endless.sql`. Headless sim: `npx tsx scripts/diag/endless-sim.ts [seed] [level] [maxWave]`.
