import type { SettingsProps } from "../form-types";

export function MuteSettings({ mediaInfo }: SettingsProps) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="text-muted-foreground">設定する項目はありません。</p>
      {mediaInfo?.audio === null && (
        <p>この動画には音声がありません。出力は入力と同じ内容になります。</p>
      )}
    </div>
  );
}
