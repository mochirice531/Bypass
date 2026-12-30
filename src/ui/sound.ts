import { MUTE, readPref, savePref } from './prefs.ts';

const SWING = 3, FULL = 40; // 【變化幾個百分點以上才出聲】【變化多大時最明顯】
const CALM = 250; // 【剛響過重要的聲音，幾毫秒內不出聲】
const TRAIN = 1500, DOOR = 12000; // 【進站聲、關門聲至少隔幾毫秒】

/** 音效全部即時合成，不需要音檔。瀏覽器規定要先有操作才能發聲 */
let ctx: AudioContext | null = null, out: GainNode | null = null, muted = readPref(MUTE, false);
const wake = () => {
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination); }
  if (ctx.state === 'suspended') void ctx.resume();
};
addEventListener('pointerdown', wake); addEventListener('keydown', wake);
/** 每個按鈕按下去都有聲音：自己沒有出聲的，補一聲操作音 */
let sounds = 0;
addEventListener('click', (e) => { const n = sounds; if ((e.target as Element).closest?.('button,summary,[role=button]')) setTimeout(() => { if (sounds === n) play('tap'); }); }, true);
// 手機的 Safari 要有這個，按住時才會套用按下去的樣式
addEventListener('touchstart', () => {}, { passive: true });
export const isMuted = () => muted;
export function setMuted(v: boolean) { muted = v; savePref(MUTE, v); if (v) crowd(0); }

function tone(freq: number, at: number, len: number, gain: number, type: OscillatorType = 'triangle') {
  const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + at;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out!); o.start(t); o.stop(t + len + 0.02);
}
function hiss(at: number, len: number, gain: number, from: number, to: number) {
  const n = Math.ceil(ctx!.sampleRate * len), b = ctx!.createBuffer(1, n, ctx!.sampleRate), d = b.getChannelData(0), t = ctx!.currentTime + at;
  for (let k = 0; k < n; k++) d[k] = Math.random() * 2 - 1;
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = b; f.type = 'bandpass'; f.Q.value = 0.8;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + len * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(out!); s.start(t);
}
/** 月台的人聲：越擠越大聲、越雜，疏通後安靜下來。level 0 到 1 */
let hum: { gain: GainNode; tone: BiquadFilterNode } | null = null;
export function crowd(level: number) {
  if (!ctx || ctx.state !== 'running') return;
  if (!hum) {
    if (level <= 0) return;
    // 雜訊乘上緩慢起伏，經過人聲頻段的濾波，聽起來像遠處的人群
    const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), s = ctx.createBufferSource(), gain = ctx.createGain(), tone = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
    const waves = [3, 5, 7, 11, 13].map((k) => [k / 4, Math.random() * 7]);
    for (let k = 0; k < n; k++) { const t = k / ctx.sampleRate; d[k] = (Math.random() * 2 - 1) * (0.55 + 0.09 * waves.reduce((a, [f, p]) => a + Math.sin(2 * Math.PI * f * t + p), 0)); }
    s.buffer = b; s.loop = true; tone.type = 'bandpass'; tone.Q.value = 0.7; low.type = 'lowpass'; low.frequency.value = 1800; gain.gain.value = 0;
    s.connect(tone).connect(low).connect(gain).connect(out!); s.start();
    hum = { gain, tone };
  }
  const v = muted ? 0 : Math.max(0, Math.min(1, level));
  hum.gain.gain.setTargetAtTime(v * v * 0.5, ctx.currentTime, 0.25);
  hum.tone.frequency.setTargetAtTime(320 + v * 480, ctx.currentTime, 0.4);
}
/** 上一次響起達成目標、撞線、警報的時間：這時不再疊上變鬆變擠的聲音 */
let loud = -1e9, trained = -1e9, doored = -1e9;
/** 依重要性：達成目標、撞線出現與解開、人潮散去、施工、列車進站、操作 */
export function play(kind: 'goal' | 'clear' | 'train' | 'tap' | 'more' | 'less' | 'alarm' | 'doors' | 'warn' | 'fixed' | 'build') {
  sounds++;
  if (['goal', 'alarm', 'warn', 'fixed'].includes(kind)) loud = performance.now();
  if (muted || !ctx || ctx.state !== 'running') return;
  if (kind === 'goal') [659.3, 830.6, 987.8, 1318.5].forEach((f, k) => tone(f, k * 0.085, 0.9, 0.22));
  if (kind === 'clear') hiss(0, 1.9, 0.16, 420, 2400);
  if (kind === 'train') { hiss(0, 0.4, 0.035, 900, 260); tone(146.8, 0.05, 0.22, 0.03, 'sine'); }
  // 關門前的提示音與車門的氣壓聲，自行合成，不是任何營運公司的音效
  if (kind === 'doors') { [740, 622.3, 740, 622.3].forEach((f, k) => tone(f, k * 0.16, 0.2, 0.05, 'sine')); hiss(0.7, 0.35, 0.05, 1600, 500); }
  if (kind === 'alarm') [392, 293.7].forEach((f, k) => tone(f, k * 0.2, 0.5, 0.2, 'square'));
  if (kind === 'warn') [330, 330].forEach((f, k) => tone(f, k * 0.13, 0.12, 0.1));
  if (kind === 'fixed') [587.3, 880].forEach((f, k) => tone(f, k * 0.09, 0.45, 0.15));
  // 轉轍器：先一聲悶響，再一聲扣上
  if (kind === 'build') { tone(92, 0, 0.16, 0.3, 'sine'); hiss(0, 0.05, 0.16, 1400, 500); tone(196, 0.09, 0.07, 0.12, 'square'); hiss(0.09, 0.04, 0.12, 3200, 1500); }
  if (kind === 'tap') tone(520, 0, 0.06, 0.12, 'sine');
  // 加車往上、減車往下
  if (kind === 'more' || kind === 'less') (kind === 'more' ? [440, 660] : [440, 330]).forEach((f, k) => tone(f, k * 0.055, 0.09, 0.12, 'sine'));
}
/** 改完班表，最擠的地方變鬆就往上、變擠就往下；差得越多，音越多越大聲 */
export function swing(from: number, to: number) {
  const d = to - from, big = Math.min(1, Math.abs(d) / FULL);
  if (Math.abs(d) < SWING) return;
  // 等同一次更新裡的達成目標、撞線先響
  setTimeout(() => {
    if (muted || !ctx || ctx.state !== 'running' || performance.now() - loud < CALM) return;
    const l = d < 0 ? [523.3, 659.3, 784, 1046.5] : [293.7, 246.9, 207.7, 174.6];
    l.slice(0, 2 + Math.round(big * 2)).forEach((f, k) => tone(f, k * 0.075, d < 0 ? 0.35 : 0.3, 0.09 + big * 0.07, d < 0 ? 'triangle' : 'sine'));
  }, 60);
}
/** 列車進站。班次密時不會連成一片；doors 是要不要接著關門聲 */
export function arrive(doors: boolean) {
  const t = performance.now();
  if (t - trained > TRAIN) { trained = t; play('train'); }
  if (doors && t - doored > DOOR) { doored = t; setTimeout(() => play('doors'), 350); }
}
