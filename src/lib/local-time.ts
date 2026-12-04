const pad2 = (value: number): string => String(value).padStart(2, '0');

// Calendar dates (such as a post's chosen publication date) are not instants.
export function localDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function localDateTime(value: string | number | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${localDate(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function localDateAtMinutes(minutes: number, reference: Date = new Date()): Date {
  const date = new Date(reference);
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
}

interface SkyKeyframe { hour: number; sky: string; }
interface LightKeyframe { hour: number; ambient: number; sun: number; light: string; elevation: number; }

// 天空色轨。晨昏紧贴太阳越过地平线的 6:00 与 18:00，各留三刻钟从夜色经紫、玫瑰
// 走到暖光，中间调只占几分钟；其余时间天空停在夜色或亮色上，字色与天空始终拉开明暗。
// 晨昏关键帧（5:15–5:45 与 18:00–18:45）关于 12:00 对称，白昼与夜色的平台各关于 12:30 对称。
const SKY: SkyKeyframe[] = [
  { hour: 0, sky: '#182945' },
  { hour: 5, sky: '#243c5c' },
  { hour: 5.25, sky: '#2b3668' },
  { hour: 5.5, sky: '#6a4498' },
  { hour: 5.75, sky: '#c4688e' },
  { hour: 6, sky: '#ef8f76' },
  { hour: 7, sky: '#f5b879' },
  { hour: 9, sky: '#82dafa' },
  { hour: 16, sky: '#82dafa' },
  { hour: 18, sky: '#f3a67c' },
  { hour: 18.25, sky: '#c4688e' },
  { hour: 18.5, sky: '#6a4498' },
  { hour: 18.75, sky: '#2b3668' },
  { hour: 20, sky: '#253b5c' },
  { hour: 24, sky: '#182945' },
];

// 光照轨沿用整点节奏：环境光、太阳强度与颜色、太阳高度。
const LIGHT: LightKeyframe[] = [
  { hour: 0, ambient: 0.95, sun: 0.35, light: '#a8c7ec', elevation: 16 },
  { hour: 5, ambient: 1.05, sun: 0.45, light: '#adc9e5', elevation: 18 },
  { hour: 7, ambient: 1.7, sun: 1.6, light: '#ffd5a0', elevation: 32 },
  { hour: 9, ambient: 2.25, sun: 2.4, light: '#fff2d3', elevation: 62 },
  { hour: 16, ambient: 2.25, sun: 2.4, light: '#fff2d3', elevation: 62 },
  { hour: 18, ambient: 1.65, sun: 1.45, light: '#ffc799', elevation: 28 },
  { hour: 20, ambient: 1.05, sun: 0.45, light: '#b5c9e8', elevation: 17 },
  { hour: 24, ambient: 0.95, sun: 0.35, light: '#a8c7ec', elevation: 16 },
];

// 无底色的场景文字只在深浅两色里选，取与各自背景对比更高的那个：背景亮度越过
// 平衡点时字色切换一次，不再跟着背景一起经过中间调（那时两者亮度相同）。
// 深色比纸面墨色 #173d3e 更黑一档：欢迎语压在被雾压暗的远海上，天空已经亮到
// 该换深色字时它仍偏暗，墨色不够黑就拉不开对比。
// 平衡点处两色对比相等，这个值就是两色方案的上限：当前这对颜色约 4.0:1，想更高
// 只能把两色逼近纯黑与纯白（那样约 4.6:1）。超过 4.0 的时长断言都不要写。
const INK = { light: '#f3f8ff', dark: '#081f23' } as const;

// 海面是朝上的 Lambert 平面，亮度只跟光照轨走：环境光加太阳光乘入射余弦，
// 与天空色轨无关。海面比天空晚亮、也晚暗，所以底部提示的切换（约 06:25、18:23）
// 都晚于天空（约 05:42、18:19）。
// 系数按当前海面与半球光实测标定：luma(#25ade1 ⊙ #f0fcff)/π ≈ 0.111，取 0.11。
// 它依赖海面颜色 #25ade1（存档 environment.color）、半球光天空色 #f0fcff
// （engine.ts 的 HemisphereLight）、Lambert 的 1/π 约定、sRGB 输出且无 tone mapping。
// 改动其中任何一项都要重算：系数偏大会让白字压在白亮水面上，偏小会过早切深色字。
const SEA_LUMA_PER_LIGHT = 0.11;

function segment<T extends { hour: number }>(track: T[], hour: number): { start: T; end: T; t: number } {
  const nextIndex = track.findIndex(frame => frame.hour > hour);
  const end = track[nextIndex] as T;
  const start = track[nextIndex - 1] as T;
  return { start, end, t: (hour - start.hour) / (end.hour - start.hour) };
}

const blend = (a: number, b: number, t: number): number => a + (b - a) * t;

function mixColor(a: string, b: string, t: number): string {
  // 通道值必须转回十六进制再补零：补零针对的是十六进制位宽，
  // 直接补十进制会把 #82dafa 变成非法的 #130218250，three.js 会拒绝并沿用旧色。
  const channel = (offset: number): number => Math.round(parseInt(a.slice(offset, offset + 2), 16) * (1 - t) + parseInt(b.slice(offset, offset + 2), 16) * t);
  const hex2 = (value: number): string => value.toString(16).padStart(2, '0');
  return `#${[1, 3, 5].map((offset): string => hex2(channel(offset))).join('')}`;
}

// WCAG 相对亮度；对比度只由它决定，与色相无关。
function luminance(hex: string): number {
  const channel = (offset: number): number => { const s = parseInt(hex.slice(offset, offset + 2), 16) / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
// 深浅两色与背景对比度相等时的背景亮度。
const INK_BALANCE = Math.sqrt((luminance(INK.dark) + 0.05) * (luminance(INK.light) + 0.05)) - 0.05;
const inkFor = (background: number): string => background >= INK_BALANCE ? INK.dark : INK.light;

export type WorldTimePhase = 'morning' | 'day' | 'evening' | 'night';
export interface WorldTime {
  phase: WorldTimePhase;
  sky: string;
  /** 压在天空上的文字：标题、标语、当地时间和欢迎语。 */
  ink: string;
  /** 压在海面上的底部提示：海面比天空晚亮早暗，单独选色。 */
  hintInk: string;
  light: string;
  ambient: number;
  sun: number;
  sunX: number;
  elevation: number;
  sunZ: number;
}

export function localWorldTime(date: Date = new Date()): WorldTime {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  // +X is east and -X is west in the harbor. Continue behind the town at night.
  const orbit = (hour - 6) * Math.PI / 12;
  const skyTrack = segment(SKY, hour);
  const { start, end, t } = segment(LIGHT, hour);
  const sky = mixColor(skyTrack.start.sky, skyTrack.end.sky, skyTrack.t);
  const light = mixColor(start.light, end.light, t);
  const ambient = blend(start.ambient, end.ambient, t);
  const sun = blend(start.sun, end.sun, t);
  const sunX = Math.cos(orbit) * 80;
  const elevation = blend(start.elevation, end.elevation, t);
  const sunZ = Math.sin(orbit) * 40;
  // 海面法线朝上，只取太阳高度分量。
  const cosine = elevation / Math.hypot(sunX, elevation, sunZ);
  const seaLuma = SEA_LUMA_PER_LIGHT * (ambient + sun * luminance(light) * cosine);
  return {
    phase: hour < 5 || hour >= 20 ? 'night' : hour < 9 ? 'morning' : hour < 16 ? 'day' : 'evening',
    sky,
    ink: inkFor(luminance(sky)),
    hintInk: inkFor(seaLuma),
    light,
    ambient,
    sun,
    sunX,
    elevation,
    sunZ,
  };
}
