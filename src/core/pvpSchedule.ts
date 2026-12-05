const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const VIETNAM = 7 * 60 * MINUTE;
const windows = [
  { start: 12 * 60, duration: 60, gold: 1.5, rewards: 1, label: '+50% vàng PvP', time: '12:00–13:00' },
  { start: 19 * 60, duration: 120, gold: 2, rewards: 2, label: 'Gấp đôi thưởng PvP', time: '19:00–21:00' },
  { start: 22 * 60, duration: 180, gold: 1.5, rewards: 1, label: '+50% vàng PvP', time: '22:00–01:00' },
] as const;

/** Calendar UI and rewards use Vietnam time. The caller supplies the time of pairing. */
export function pvpSchedule(now: number) {
  const midnight = Math.floor((now + VIETNAM) / DAY) * DAY - VIETNAM;
  const minute = (now - midnight) / MINUTE;
  const active = windows.find((w) => (minute - w.start + 1440) % 1440 < w.duration);
  const next = windows.find((w) => w.start > minute) ?? windows[0];
  const until = active
    ? midnight + (active.start - (minute < active.start ? 1440 : 0) + active.duration) * MINUTE
    : midnight + (next.start + (next.start <= minute ? 1440 : 0)) * MINUTE;
  const weekday = new Date(now + VIETNAM).getUTCDay();
  return { active, next, until, gold: active?.gold ?? 1, rewards: active?.rewards ?? 1, weekend: weekday === 0 || weekday === 6 };
}

export const PVP_MISSIONS = [
  { id: 'play1', label: 'Hoàn thành 1 trận hôm nay', target: 1, reward: '120 vàng' },
  { id: 'play3', label: 'Hoàn thành 3 trận hôm nay', target: 3, reward: '250 vàng' },
  { id: 'win1', label: 'Thắng 1 trận hôm nay', target: 1, reward: 'Rương đồng' },
  { id: 'win3', label: 'Thắng 3 trận hôm nay', target: 3, reward: 'Rương bạc' },
  { id: 'week10', label: 'Hoàn thành 10 trận trong tuần', target: 10, reward: 'Rương vàng' },
] as const;

export type PvpMissionId = typeof PVP_MISSIONS[number]['id'];
export type PvpMissionStatus = { dayGames: number; dayWins: number; weekGames: number; claimed: PvpMissionId[] };
