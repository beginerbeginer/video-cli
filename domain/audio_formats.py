# 音声の取り出しで出せる形式（出力の拡張子）と、変換先の FFmpeg のコーデック。
# 入力チェック（validation）とコマンド作成（ffmpeg）の両方がこの表を読む。
# 別々に持たないのは、片方だけに形式を足すと「入力チェックは通るのにコマンドを作れない」
# （またはその逆）になるため。
AUDIO_CODEC_BY_EXTENSION = {
    ".mp3": "libmp3lame",
    ".wav": "pcm_s16le",
    ".aac": "aac",
    ".m4a": "aac",
}
