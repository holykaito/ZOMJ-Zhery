import { roleImg } from './roleIcons';
// Guided first match: a small card of instructions over the battle canvas. Info steps freeze the match;
// action steps run it and wait until the player has really dropped cards.
import { STARTER } from '../data/config';
import { ROLES, roleExamples, type RoleId } from '../cards/Roles';
import type { World } from '../combat/World';

export interface TutHost {
  world(): World | null;
  hold(on: boolean): void;
  /** the player left the tutorial (skip) */
  skip(): void;
}

type Step = { title: string; body: () => string; act?: (w: World) => boolean; next?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const played = (w: World) => Object.values(w.sides[0].cardUses).reduce((a: number, b) => a + (b as number), 0);

const roleList = (ids: RoleId[]) => `<ul class="tut-roles">${ids.map((id) => {
  const r = ROLES.find((x) => x.id === id)!;
  const ex = roleExamples(id, 2, STARTER.deck).map((c) => esc(c.name)).join(', ');
  return `<li><span class="rico">${roleImg(r.id)}</span><div><b>${r.label}</b> ${esc(r.desc)}${ex ? `<br><i>Ví dụ: ${ex}</i>` : ''}</div></li>`;
}).join('')}</ul>`;

const STEPS: Step[] = [
  { title: 'Mục tiêu', body: () => 'Phá <b>Đền chính</b> của đối thủ (đền lớn ở phía trên) để thắng ngay. Hết giờ thì bên phá được nhiều đền hơn sẽ thắng. Bên bạn là phía <b>dưới</b>, đền màu xanh.' },
  { title: 'Quỷ hỏa', body: () => 'Mỗi thẻ tốn một lượng <b>quỷ hỏa</b> (ngọn lửa xanh ở góc thẻ). Quỷ hỏa hồi dần theo thời gian, nên đừng thả hết thẻ cùng lúc. Bạn cầm 4 thẻ trên tay; dùng thẻ nào thì thẻ kế tiếp trong bộ bài sẽ lên thay.' },
  { title: 'Ba loại thẻ', body: () => `<ul class="tut-types">
      <li><i class="tt s"></i><div><b>Thức thần</b> (viền vàng nâu): tự đi theo đường và đánh.</div></li>
      <li><i class="tt t"></i><div><b>Đại linh</b> (viền đỏ): đứng yên một chỗ, bắn hoặc hỗ trợ cho tới khi tan biến.</div></li>
      <li><i class="tt p"></i><div><b>Phép thuật</b> (viền xanh): tác dụng ngay lên vùng bạn chỉ định.</div></li></ul>` },
  { title: 'Chiến trường', body: () => '<ul class="tut-types"><li><div><b>Sông và cầu:</b> đơn vị mặt đất phải đi qua 2 cây cầu; đơn vị bay và đơn vị bơi thì qua sông tự do.</div></li><li><div><b>Rừng:</b> thức thần mặt đất đứng trong rừng chỉ bị nhắm từ cự ly gần.</div></li><li><div><b>Đền:</b> mỗi bên có 2 đền phòng thủ và 1 đền chính, đền tự bắn kẻ địch đến gần.</div></li></ul>' },
  { title: 'Vai trò của thẻ (1/2)', body: () => `Mỗi thẻ có biểu tượng vai trò ở góc trái. Chạm thẻ để xem đầy đủ.${roleList(['melee', 'ranged', 'tank', 'heal', 'shield'])}` },
  { title: 'Vai trò của thẻ (2/2)', body: () => `${roleList(['aoe', 'air', 'water', 'siege', 'control', 'summon'])}<p class="tut-tip">Một bộ bài tốt có đủ: đỡ đòn ở trước, đánh xa ở sau, ít thẻ phá đền và vài phép.</p>` },
  { title: 'Sát thương và khống chế', body: () => '<ul class="tut-types"><li><div><b>Sát thương cố định</b> (hồi máu, khiên, nổ khi chết...) tăng theo cấp thẻ, mô tả thẻ tự cập nhật số theo cấp.</div></li><li><div><b>Đạn bay</b> có thể bị chống: Tản Yêu giảm 80% sát thương đạn từ thức thần và đại linh.</div></li><li><div><b>Choáng, ngủ, trói, làm chậm, biến hình...</b> là các hiệu ứng khống chế. Đơn vị bị choáng đứng yên, bị trói thì không di chuyển được. Xem đầy đủ trong <b>Sách hướng dẫn</b> ở menu chính.</div></li></ul>' },
  { title: 'Thả thẻ đầu tiên', body: () => 'Chạm một thẻ trên tay, rồi chạm xuống <b>nửa sân phía dưới</b> (phần của bạn) để thả. Thử ngay nào!', act: (w) => played(w) >= 1, next: '' },
  { title: 'Rất tốt!', body: () => 'Thức thần tự đi và đánh. Chạm vào một đơn vị trên sân để xem chỉ số. Hãy thả thêm <b>2 thẻ</b> nữa, ưu tiên thẻ đỡ đòn đi trước, thẻ đánh xa theo sau.', act: (w) => played(w) >= 3, next: '' },
  { title: 'Phá đền thôi!', body: () => 'Đối thủ trong trận tập khá yếu. Hãy tiến công và hạ Đền chính! Sau trận, vào <b>Bộ bài</b> và bấm <b>Gợi ý bộ bài</b> để tự xếp một bộ cân đối.', next: 'Bắt đầu đánh' },
];

export class Tutorial {
  private i = -1;
  private el: HTMLElement;
  private timer = 0;
  constructor(private host: TutHost) {
    this.el = document.createElement('div');
    this.el.className = 'tut';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest('[data-t]')?.getAttribute('data-t');
      if (a === 'next') this.go(this.i + 1);
      else if (a === 'skip') host.skip();
    });
  }

  start() { this.go(0); }

  private go(i: number) {
    clearInterval(this.timer);
    this.i = i;
    if (i >= STEPS.length) { this.el.classList.add('off'); this.host.hold(false); return; }
    const s = STEPS[i];
    const gated = !!s.act;
    this.host.hold(!gated);
    const last = i === STEPS.length - 1;
    this.el.classList.remove('off');
    this.el.classList.toggle('compact', gated || last);
    this.el.innerHTML = `<div class="tut-card"><div class="tut-h"><b>${esc(s.title)}</b><span>${i + 1}/${STEPS.length}</span></div>
      <div class="tut-b">${s.body()}</div>
      <div class="tut-f"><button class="tut-skip" data-t="skip">Bỏ qua hướng dẫn</button>${gated ? '' : `<button class="tut-next" data-t="next">${s.next || 'Tiếp'}</button>`}</div></div>`;
    if (gated) this.timer = window.setInterval(() => { const w = this.host.world(); if (w && s.act!(w)) this.go(this.i + 1); }, 300);
  }

  destroy() { clearInterval(this.timer); this.el.remove(); }
}

/** Welcome popup shown before the tutorial match. */
export function welcomeHtml(): string {
  return `<div class="modal enter"><div class="sheet tut-welcome" data-stop="1">
    <h2>Chào mừng bạn đến với ZOMJ Combat</h2>
    <p>Đây là một minigame của <b>Hội Zhery</b>. Hãy triệu hồi thức thần, đại linh và phép thuật để phá đền của đối thủ.</p>
    <p>Một trận tập ngắn với đối thủ rất yếu sẽ chỉ bạn cách thả thẻ, nhận biết các loại thẻ và vai trò của chúng.</p>
    <div class="row"><button class="btn primary" data-action="tut-go"><span>Vào trận tập</span></button><button class="btn" data-action="tut-skip"><span>Để sau</span></button></div>
  </div></div>`;
}

