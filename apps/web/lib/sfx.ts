/*
 * 提示音和振动。只在浏览器里用。没有声音文件：用浏览器自带的音频接口现合成几个短音，不用下载，国内打开不会卡。
 * 声音只会在考生点过屏幕以后响（浏览器的规矩），而且可以在「我的」里关掉。
 */

export type Sfx = 'tap' | 'right' | 'guess' | 'wrong' | 'master' | 'clear' | 'level';

/* 每个音：[频率, 第几秒开始, 响多久] */
const SCORES: Record<Sfx, [number, number, number][]> = {
  tap: [[620, 0, 0.04]],
  right: [
    [659, 0, 0.09],
    [988, 0.09, 0.16],
  ],
  guess: [[587, 0, 0.12]],
  wrong: [
    [330, 0, 0.12],
    [247, 0.12, 0.22],
  ],
  master: [
    [523, 0, 0.09],
    [659, 0.09, 0.09],
    [784, 0.18, 0.09],
    [1047, 0.27, 0.26],
  ],
  clear: [
    [523, 0, 0.1],
    [659, 0.1, 0.1],
    [784, 0.2, 0.1],
    [1047, 0.3, 0.12],
    [1319, 0.42, 0.34],
  ],
  level: [
    [784, 0, 0.1],
    [988, 0.1, 0.1],
    [1175, 0.2, 0.28],
  ],
};

/* 振动的节奏（毫秒）：一个数是振一下，数组是振、停、振…… */
const BUZZ: Record<Sfx, number | number[]> = {
  tap: 8,
  right: 15,
  guess: 10,
  wrong: [25, 50, 25],
  master: [15, 30, 40],
  clear: [20, 40, 20, 40, 70],
  level: [15, 30, 50],
};

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** 给一个反馈：响一声、振一下。设备不支持就什么都不做 */
export function feedback(kind: Sfx, opts: { sound: boolean; haptics: boolean }): void {
  if (typeof window === 'undefined') return;
  if (opts.haptics) {
    try {
      navigator.vibrate?.(BUZZ[kind]);
    } catch {
      /* 不支持振动 */
    }
  }
  if (!opts.sound) return;
  const ctx = audio();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + 0.01;
    for (const [freq, at, dur] of SCORES[kind]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'wrong' ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      /* 很快地响起来、慢慢收掉，不然会有「咔」的一声 */
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.09, t0 + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.02);
    }
  } catch {
    /* 声音放不出来不影响刷题 */
  }
}
