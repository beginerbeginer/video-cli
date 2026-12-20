// 小数のピクセルや、行の高さの端数で「ぴったり最下行」にならないことがあるので、少しの誤差は許す。
const BOTTOM_TOLERANCE_PX = 8;

export function isNearBottom({
  scrollTop,
  clientHeight,
  scrollHeight,
}: {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}): boolean {
  return scrollHeight - (scrollTop + clientHeight) <= BOTTOM_TOLERANCE_PX;
}
