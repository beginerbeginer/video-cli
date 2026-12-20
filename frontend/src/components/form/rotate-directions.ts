// value は API の rotate の direction（usecases/rotate_flow.py の ROTATE_DIRECTIONS）と同じ。
export const ROTATE_DIRECTIONS = [
  {
    value: "right90",
    label: "右 90°",
    description: "時計回りに 90° 回します。スマホで横にして撮った動画に多い向きです。",
  },
  {
    value: "left90",
    label: "左 90°",
    description: "反時計回りに 90° 回します。",
  },
  {
    value: "rot180",
    label: "180°",
    description: "上下が逆さまの動画を元の向きに戻します。",
  },
  {
    value: "hflip",
    label: "左右反転",
    description: "左右を入れ替えます。鏡に映したような向きになります。",
  },
  {
    value: "vflip",
    label: "上下反転",
    description: "上下を入れ替えます。",
  },
] as const;

export type RotateDirection = (typeof ROTATE_DIRECTIONS)[number]["value"];
