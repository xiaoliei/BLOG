import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { localDate, localDateAtMinutes, localDateTime, localWorldTime } from '../src/lib/local-time.ts';

// WCAG 对比度在这里独立再写一遍，不复用被测实现里的亮度函数。
const luminance = (hex: string): number => {
  const channel = (offset: number): number => { const s = parseInt(hex.slice(offset, offset + 2), 16) / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};
const contrast = (a: string, b: string): number => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const channels = (hex: string): number[] => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
// 次级小字带 opacity:.88，先按 sRGB 与背景合成，再算用户实际看到的对比度。
const overOpacity = (ink: string, background: string, alpha: number): string => '#' + channels(ink).map((value, index) => Math.round(value * alpha + channels(background)[index] * (1 - alpha)).toString(16).padStart(2, '0')).join('');
const DAY = Array.from({ length: 1440 }, (_, minutes) => localWorldTime(localDateAtMinutes(minutes, new Date(2026, 8, 29, 12))));
const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const flipsOf = (key: 'ink' | 'hintInk'): { minutes: number; value: string }[] => DAY.flatMap((time, minutes) => minutes && time[key] !== DAY[minutes - 1][key] ? [{ minutes, value: time[key] }] : []);
const inDawn = (minutes: number): boolean => minutes >= 300 && minutes <= 420;
const inDusk = (minutes: number): boolean => minutes >= 1080 && minutes <= 1170;

test('world lighting follows local wall time at day boundaries', () => {
  for (const [hour, phase] of [[0, 'night'], [6, 'morning'], [12, 'day'], [18, 'evening'], [23, 'night']] as [number, string][]) {
    assert.equal(localWorldTime(new Date(2026, 8, 29, hour)).phase, phase);
  }
  assert.ok(localWorldTime(new Date(2026, 8, 29, 12)).sun > localWorldTime(new Date(2026, 8, 29, 0)).sun);
  assert.equal(localWorldTime(new Date(2026, 8, 29, 12)).ink, '#081f23');
  assert.equal(localWorldTime(new Date(2026, 8, 29, 0)).ink, '#f3f8ff');
  const sunrise=localWorldTime(new Date(2026, 8, 29, 6));
  const noon=localWorldTime(new Date(2026, 8, 29, 12));
  const sunset=localWorldTime(new Date(2026, 8, 29, 18));
  assert.ok(sunrise.sunX > 0 && sunset.sunX < 0);
  assert.ok(Math.abs(noon.sunX) < 0.001 && noon.elevation > sunrise.elevation);
  assert.ok(localWorldTime(new Date(2026, 8, 29, 0)).sunZ < 0);
});

test('the same instant displays as each visitor’s local calendar day', () => {
  const moduleUrl = new URL('../src/lib/local-time.ts', import.meta.url).href;
  const script = `import { localDate, localDateTime, localWorldTime } from ${JSON.stringify(moduleUrl)}; const value = '2026-09-29T00:30:00.000Z'; console.log(JSON.stringify([localDate(new Date(value)), localDateTime(value), localWorldTime(new Date(value)).phase]));`;
  const inZone = (zone: string) => JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { env: { ...process.env, TZ: zone }, encoding: 'utf8' }));
  assert.deepEqual(inZone('Asia/Shanghai'), ['2026-09-29', '2026-09-29 08:30', 'morning']);
  assert.deepEqual(inZone('America/Los_Angeles'), ['2026-09-28', '2026-09-28 17:30', 'evening']);
  assert.equal(localDateTime('invalid'), '');
  assert.match(localDate(new Date()), /^\d{4}-\d{2}-\d{2}$/);
});

test('preview minutes use the device’s local calendar date', () => {
  const reference = new Date(2026, 8, 29, 12, 34);
  const preview = localDateAtMinutes(23 * 60 + 15, reference);
  assert.equal(localDate(preview), localDate(reference));
  assert.equal(localDateTime(preview), '2026-09-29 23:15');
  assert.equal(localWorldTime(preview).phase, 'night');
});

test('scene text stays readable against the sky through sunrise and sunset', () => {
  /* 旧实现让字色与天空在同一个两小时窗口里各自线性插值，两者同时穿过中间调：
     05:59–06:19 与 18:37–18:59 的对比度低于 1.5:1，最差恰好 1.00:1。
     现在字色只在深浅两色里切换，天空用三刻钟穿过中间调。 */
  assert.ok(DAY.every(time => ['#f3f8ff', '#081f23'].includes(time.ink)), 'ink must never blend into a mid-tone');
  const solid = DAY.map(time => contrast(time.sky, time.ink));
  /* 平衡点处两色对比相等，约 4.0:1 就是这对颜色的上限；按分钟采样不会正好落在
     平衡点上，所以断言留一点余量，别写成 4.0 或更高。 */
  const lowest = Math.min(...solid);
  assert.ok(lowest >= 3.9, `lowest ink/sky contrast ${lowest.toFixed(2)}:1`);
  /* 低于正文 AA 的分钟只能落在晨昏窗口里，一共不超过十分钟。 */
  const belowAA = solid.flatMap((value, minutes) => value < 4.5 ? [minutes] : []);
  assert.ok(belowAA.length <= 10, `below 4.5:1 for ${belowAA.length} minutes`);
  assert.ok(belowAA.every(minutes => inDawn(minutes) || inDusk(minutes)), belowAA.map(clock).join(', '));
  /* 次级小字带 opacity:.88，按合成色算最低约 3.6；主标题之外的文字层别指望 4.0。 */
  const secondary = DAY.map(time => contrast(overOpacity(time.ink, time.sky, 0.88), time.sky));
  const weakest = Math.min(...secondary);
  assert.ok(weakest >= 3.4, `lowest composited contrast at opacity .88 ${weakest.toFixed(2)}:1`);
  /* 每天各切换一次，颜色先深后浅；不锁死具体分钟，避免美术微调关键帧就假失败。 */
  const flips = flipsOf('ink');
  assert.equal(flips.length, 2, flips.map(f => clock(f.minutes)).join(', '));
  assert.deepEqual(flips.map(f => f.value), ['#081f23', '#f3f8ff']);
  assert.ok(inDawn(flips[0]!.minutes) && inDusk(flips[1]!.minutes), flips.map(f => clock(f.minutes)).join(', '));
});

test('the bottom hint follows the sea, which lags the sky at both ends of the day', () => {
  /* 提示文字压在海面上。海面亮度跟光照轨走，比天空晚亮也晚暗：
     06:12 天空已经亮到用深色字，海面仍该用浅色。 */
  assert.equal(localWorldTime(new Date(2026, 8, 29, 6, 12)).ink, '#081f23');
  assert.equal(localWorldTime(new Date(2026, 8, 29, 6, 12)).hintInk, '#f3f8ff');
  assert.equal(localWorldTime(new Date(2026, 8, 29, 12)).hintInk, '#081f23');
  assert.equal(localWorldTime(new Date(2026, 8, 29, 0)).hintInk, '#f3f8ff');
  const skyFlips = flipsOf('ink'), hintFlips = flipsOf('hintInk');
  assert.equal(hintFlips.length, 2, hintFlips.map(f => clock(f.minutes)).join(', '));
  /* 两次切换都必须晚于天空，否则「海面单独选色」就没意义了；也都要落在晨昏窗口内。 */
  assert.ok(hintFlips.every((flip, index) => flip.minutes > skyFlips[index]!.minutes), hintFlips.map(f => clock(f.minutes)).join(', '));
  assert.ok(hintFlips[0]!.minutes > 360 && hintFlips[0]!.minutes <= 420, clock(hintFlips[0]!.minutes));
  assert.ok(hintFlips[1]!.minutes > 1080 && hintFlips[1]!.minutes <= 1170, clock(hintFlips[1]!.minutes));
  assert.deepEqual(hintFlips.map(f => f.value), ['#081f23', '#f3f8ff']);
});

test('blended colours stay valid six-digit hex at non-keyframe hours', () => {
  /* 关键帧（整点及 5:15、5:30 一类刻度）不参与混合，只在整点采样等于只测关键帧本身。
     混合时通道值必须经过十六进制转换；漏掉 .toString(16) 会产出
     #130218250 这类非法颜色，three.js 会拒绝并沿用上一次的颜色。 */
  const hex = /^#[0-9a-f]{6}$/i;
  for (let hour = 0; hour < 24; hour++) {
    for (const minute of [10, 20, 40, 50]) {
      const time = localWorldTime(new Date(2026, 8, 29, hour, minute));
      for (const field of ['sky', 'light'] as const) {
        assert.match(time[field], hex, `${field} at ${hour}:${minute} must be six-digit hex, got ${time[field]}`);
      }
    }
  }
  /* 固定值：19:30 落在 19:15→20:00 之间（t=0.6），sky 从 #2b3668 混到 #253b5c，
     可手算复核为 #273961。 */
  assert.equal(localWorldTime(new Date(2026, 8, 29, 19, 30)).sky, '#273961');
});
