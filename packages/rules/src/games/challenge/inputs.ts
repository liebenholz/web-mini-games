/** RNE-03, TWE-02: 정수, 0 이상 limitTicks 미만, 엄격한 오름차순, 길이 상한 */
export function validateInputLog(input: unknown, limitTicks: number, maxLength: number): input is number[] {
  if (!Array.isArray(input) || input.length > maxLength) return false;
  let prev = -1;
  for (const v of input) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v <= prev || v >= limitTicks) return false;
    prev = v;
  }
  return true;
}
