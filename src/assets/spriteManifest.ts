// Real sprite sheets shipped with the game. Each walk sheet is 4 columns (walk phases) x 8 rows
// (S, SE, E, NE, N, NW, W, SW), 128px frames, stored as WebP to keep the bundle small.
// Add a character: drop `<id>_walk.webp` in ./sprites, import it here and add it to WALK_SHEETS.
// Size is derived from the unit's radius; totems (Đại Linh) are always drawn TOTEM_SPRITE_SCALE larger.
import type { SpriteConfig } from '../data/types';
import { CARD_MAP } from '../data/cards';
import yenyenla from './sprites/yenyenla_walk.webp';
import ngusoantan from './sprites/ngusoantan_walk.webp';
import choithan from './sprites/choithan_walk.webp';
import huebitho from './sprites/huebitho_walk.webp';
import daxoa from './sprites/daxoa_walk.webp';
import vunu from './sprites/vunu_walk.webp';
import thanhco from './sprites/thanhco_walk.webp';
import manhba from './sprites/manhba_walk.webp';
import thucphatquy from './sprites/thucphatquy_walk.webp';
import phanquan from './sprites/phanquan_walk.webp';
import bachdongtu from './sprites/bachdongtu_walk.webp';
import bachmucquy from './sprites/bachmucquy_walk.webp';
import codocsu from './sprites/codocsu_walk.webp';
import quythiet from './sprites/quythiet_walk.webp';
import limieu from './sprites/limieu_walk.webp';
import battuonghothien from './sprites/battuonghothien_walk.webp';
import colunghoa from './sprites/colunghoa_walk.webp';
import diemma from './sprites/diemma_walk.webp';
import ngonlinh from './sprites/ngonlinh_walk.webp';
import hoang from './sprites/hoang_walk.webp';
import battrihoa from './sprites/battrihoa_walk.webp';
import tuuthon from './sprites/tuuthon_walk.webp';
import cotnu from './sprites/cotnu_walk.webp';
import tieudo from './sprites/tieudo_walk.webp';
import hacvo from './sprites/hacvo_walk.webp';
import daohoa from './sprites/daohoa_walk.webp';
import hoangxuyen from './sprites/hoangxuyen_walk.webp';
import binhdung from './sprites/binhdung_walk.webp';
import sontho from './sprites/sontho_walk.webp';
import bachhoaho from './sprites/bachhoaho_walk.webp';
import khongtuoc from './sprites/khongtuoc_walk.webp';
import thietthu from './sprites/thietthu_walk.webp';
import bachlang from './sprites/bachlang_walk.webp';
import huynhthao from './sprites/huynhthao_walk.webp';
import quybinh from './sprites/quybinh_walk.webp';
import xich from './sprites/xich_walk.webp';
import thuvo from './sprites/thuvo_walk.webp';
import toaphu from './sprites/toaphu_walk.webp';
import bachvo from './sprites/bachvo_walk.webp';
import thanlong from './sprites/thanlong_walk.webp';
import bingan from './sprites/bingan_walk.webp';
import haiphuong from './sprites/haiphuong_walk.webp';
import thanhhang from './sprites/thanhhang_walk.webp';
import kim from './sprites/kim_walk.webp';
import lam from './sprites/lam_walk.webp';
import luc from './sprites/luc_walk.webp';
import luongdien from './sprites/luongdien_walk.webp';
import tuyetnu from './sprites/tuyetnu_walk.webp';
import tymoc from './sprites/tymoc_walk.webp';
import batchio from './sprites/batchio_walk.webp';
import daithiencau from './sprites/daithiencau_walk.webp';
import hacbao from './sprites/hacbao_walk.webp';
import cohoach from './sprites/cohoach_walk.webp';
import docnhan from './sprites/docnhan_walk.webp';
import khuyenthan from './sprites/khuyenthan_walk.webp';
import liemdu from './sprites/liemdu_walk.webp';
import tycau from './sprites/tycau_walk.webp';
import nguyetma from './sprites/nguyetma_walk.webp';
import thehon from './sprites/thehon_walk.webp';
import tieuhac from './sprites/tieuhac_walk.webp';
import hoalinh from './sprites/hoalinh_walk.webp';
import hohoa from './sprites/hohoa_walk.webp';
import tranmo from './sprites/tranmo_walk.webp';
import chamnu from './sprites/chamnu_walk.webp';
import tieutycau from './sprites/tieutycau_walk.webp';
import kimngu from './sprites/kimngu_walk.webp';
import xama from './sprites/xama_walk.webp';
import daoquybinh from './sprites/daoquybinh_walk.webp';
import cungquybinh from './sprites/cungquybinh_walk.webp';
import batky from './sprites/batky_walk.webp';
import yaodaoji from './sprites/yaodaoji_walk.webp';
import kimnguco from './sprites/kimnguco_walk.webp';
import sonphong from './sprites/sonphong_walk.webp';
import tieutung from './sprites/tieutung_walk.webp';
import tinhhung from './sprites/tinhhung_walk.webp';
import thucmong from './sprites/thucmong_walk.webp';
import bisa from './sprites/bisa_walk.webp';
import thienco from './sprites/thienco_walk.webp';
import nhathiencau from './sprites/nhathiencau_walk.webp';
import hacdong from './sprites/hacdong_walk.webp';
import trungsu from './sprites/trungsu_walk.webp';
import truynguyet from './sprites/truynguyet_walk.webp';
import tanyeu from './sprites/tanyeu_walk.webp';
import hodiep from './sprites/hodiep_walk.webp';
import hongdiep from './sprites/hongdiep_walk.webp';
import khieuca from './sprites/khieuca_walk.webp';
import lyngu from './sprites/lyngu_walk.webp';
import hoaphung from './sprites/hoaphung_walk.webp';
import nhandien from './sprites/nhandien_walk.webp';
import tieuloc from './sprites/tieuloc_walk.webp';
import anhhoa from './sprites/anhhoa_walk.webp';
import vannien from './sprites/vannien_walk.webp';
import daomo from './sprites/daomo_walk.webp';
import ngoctao from './sprites/ngoctao_walk.webp';
import tram from './sprites/tram_walk.webp';
import hapxuyet from './sprites/hapxuyet_walk.webp';
import dongnam from './sprites/dongnam_walk.webp';
import huyda from './sprites/huyda_walk.webp';
import yeuho from './sprites/yeuho_walk.webp';
import huan from './sprites/huan_walk.webp';
import dongnu from './sprites/dongnu_walk.webp';
import batnha from './sprites/batnha_walk.webp';
import tamvi from './sprites/tamvi_walk.webp';
import dungsi from './sprites/dungsi_walk.webp';
import hadong from './sprites/hadong_walk.webp';
import khoiloi from './sprites/khoiloi_walk.webp';
import giac from './sprites/giac_walk.webp';
import dobich from './sprites/dobich_walk.webp';
import nhatmuc from './sprites/nhatmuc_walk.webp';
import sondong from './sprites/sondong_walk.webp';
import minhvuong from './sprites/minhvuong_walk.webp';
import kysinh from './sprites/kysinh_walk.webp';
import quanho from './sprites/quanho_walk.webp';
import danglung from './sprites/danglung_walk.webp';
import hoadieu from './sprites/hoadieu_walk.webp';

/** Sprite scale for a radius-0.45 shikigami (character ~80px tall in a 128px frame -> ~47px on screen). */
export const SHIKIGAMI_SPRITE_SCALE = 0.59;
/** Đại Linh (totems) render this much larger than a shikigami. */
export const TOTEM_SPRITE_SCALE = 1.3;
/** Feet sit ~111px down the 128px frame. */
const PIVOT_Y = 0.87;
/** Per-sheet pivot overrides (art drawn hovering higher in the frame). */
const PIVOT_OVERRIDE: Record<string, number> = { batchio: 0.8, thanlong: 0.8, thietthu: 0.8 };

const WALK_SHEETS: Record<string, string> = {
  yenyenla, ngusoantan, choithan, huebitho, daxoa, vunu, thanhco, manhba, thucphatquy, phanquan, bachdongtu, bachmucquy, codocsu, quythiet, limieu, battuonghothien, colunghoa, diemma, ngonlinh, hoang, battrihoa,
  tuuthon, cotnu, tieudo, hacvo, daohoa, hoangxuyen, binhdung, sontho, bachhoaho, khongtuoc,
  thuvo, toaphu, bachvo, thanlong, bingan, haiphuong, thanhhang, kim, lam, luc,
  thietthu, bachlang, huynhthao, quybinh, xich,
  luongdien, tuyetnu, tymoc, batchio, daithiencau, hacbao, cohoach, docnhan, khuyenthan, liemdu,
  hapxuyet, dongnam, huyda, yeuho, huan, dongnu, batnha, tamvi, dungsi, hadong, khoiloi, giac, dobich, nhatmuc, sondong, minhvuong, kysinh, quanho, danglung, hoadieu,
  khieuca, lyngu, hoaphung, nhandien, tieuloc, anhhoa, vannien, daomo, ngoctao, tram,
  thucmong, bisa, thienco, nhathiencau, hacdong, trungsu, truynguyet, tanyeu, hodiep, hongdiep,
  daoquybinh, cungquybinh, tycau, nguyetma, thehon, tieuhac, hoalinh, hohoa, tranmo, chamnu, tieutycau, batky, yaodaoji, kimnguco, sonphong, tieutung, tinhhung, kimngu, xama,
};

const sheet = (url: string) => ({ url, frameWidth: 128, frameHeight: 128, cols: 4, rows: 8, fps: 9 });

/** Per-character size overrides (Tiểu Tỳ Cầu is a small summon). */
const SCALE_OVERRIDE: Record<string, number> = { tieutycau: SHIKIGAMI_SPRITE_SCALE * 0.4, daoquybinh: SHIKIGAMI_SPRITE_SCALE * 0.78, cungquybinh: SHIKIGAMI_SPRITE_SCALE * 0.78, kimngu: SHIKIGAMI_SPRITE_SCALE * 0.75, xama: SHIKIGAMI_SPRITE_SCALE * 0.8 };

function scaleFor(id: string): number {
  if (SCALE_OVERRIDE[id]) return SCALE_OVERRIDE[id];
  const def = CARD_MAP[id];
  if (def?.type === 'totem') return SHIKIGAMI_SPRITE_SCALE * TOTEM_SPRITE_SCALE;
  const r = def?.unit?.radius ?? 0.45;
  return SHIKIGAMI_SPRITE_SCALE * (1 + (r - 0.45) * 1.2);
}

/** cardId -> sprite config. */
export const SPRITES: Record<string, SpriteConfig> = Object.fromEntries(
  Object.entries(WALK_SHEETS).map(([id, url]) => [id, { walk: sheet(url), scale: scaleFor(id), pivotX: 0.5, pivotY: PIVOT_OVERRIDE[id] ?? PIVOT_Y }]),
);
