import { Rng } from '../core/rng';

export const PVP_BOT_STYLES = [
  { id: 'rush', name: 'Tấn công nhanh', deck: ['xich', 'luc', 'lam', 'kim', 'danglung', 'bachlang', 'thuvo', 'tatphong', 'phuchu'], flex: ['troi', 'tinh'] },
  { id: 'counter', name: 'Phòng thủ phản công', deck: ['binhdung', 'daohoa', 'tuyetnu', 'thietthu', 'hacbao', 'khongtuoc', 'thu', 'troi', 'phatran'], flex: ['bachlang', 'hacvo'] },
  { id: 'swarm', name: 'Triệu hồi số lượng lớn', deck: ['nhom_thienta', 'quybinhdoi', 'danglung', 'tycau', 'kysinh', 'lam', 'tieudo', 'phuchu', 'tinh'], flex: ['xich', 'tatphong'] },
  { id: 'control', name: 'Kiểm soát chiến trường', deck: ['tuyetnu', 'binhdung', 'cotnu', 'khongtuoc', 'nguyetma', 'troi', 'thandieu', 'loiquang', 'phatran'], flex: ['hacbao', 'luyenguc'] },
  { id: 'reserve', name: 'Tích lũy Quỷ Hỏa', deck: ['xich', 'lam', 'tuuthon', 'daithiencau', 'haiphuong', 'toaphu', 'hoalinh', 'thu', 'phuchu'], flex: ['binhdung', 'thehon'] },
] as const;

export type PvpBotStyle = typeof PVP_BOT_STYLES[number]['id'];

export function pvpBot(seed: number) {
  const rng = new Rng(seed);
  const style = rng.pick([...PVP_BOT_STYLES]);
  return { style: style.id, name: style.name, deck: rng.shuffle([...style.deck, rng.pick([...style.flex])]) };
}
