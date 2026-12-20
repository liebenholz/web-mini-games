/**
 * 화면 설정 (설정 시트). 움직임 줄이기는 사이트 안에서 직접 바꾸고, 정하지 않았으면 기기의 "동작 줄이기" 설정을 따른다.
 */
const MOTION_KEY = 'wmg.reduceMotion';

function stored(): string | null {
  try {
    return localStorage.getItem(MOTION_KEY);
  } catch {
    return null;
  }
}

/** 움직임을 줄일지: 직접 정한 값이 먼저, 없으면 기기 설정 */
export function reduceMotion(): boolean {
  const v = stored();
  if (v === '1') return true;
  if (v === '0') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** CSS가 읽는 표시: <html data-motion="reduce|full"> */
export function applyMotionPref(): void {
  document.documentElement.dataset.motion = reduceMotion() ? 'reduce' : 'full';
}

export function setReduceMotion(on: boolean): void {
  try {
    localStorage.setItem(MOTION_KEY, on ? '1' : '0');
  } catch {
    // 저장소를 쓸 수 없으면 이번 화면에서만 적용된다
    document.documentElement.dataset.motion = on ? 'reduce' : 'full';
    return;
  }
  applyMotionPref();
}
