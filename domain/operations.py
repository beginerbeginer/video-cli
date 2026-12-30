COMPRESS = "compress"
FPS = "fps"
SPLIT = "split"
TRIM = "trim"
CONCAT = "concat"
RESIZE = "resize"
VOLUME = "volume"
AUDIO_EXTRACT = "audio_extract"
THUMBNAIL = "thumbnail"
GIF = "gif"
SPEED = "speed"
MUTE = "mute"
CONVERT = "convert"
ROTATE = "rotate"
INFO = "info"
CROP = "crop"
AUDIO_MIX = "audio_mix"
EXIT = "exit"

# Why not ui/cli/main_menu.py に置く: API が ui/ を参照せずに表示名を使えるようにするため。
# 並び順は CLI メニューの表示順を兼ねる。
OPERATION_LABELS: dict[str, str] = {
    TRIM: "動画を切り出す",
    CONCAT: "動画を結合する",
    RESIZE: "動画サイズを変更する",
    VOLUME: "音量を調整する",
    AUDIO_EXTRACT: "音声を抽出する",
    THUMBNAIL: "サムネイルを抽出する",
    GIF: "GIFに変換する",
    SPEED: "速度を変更する",
    MUTE: "音声を削除する",
    CONVERT: "フォーマットを変換する",
    ROTATE: "回転・反転する",
    INFO: "動画情報を確認する",
    CROP: "動画をクロップする",
    COMPRESS: "動画を圧縮する",
    FPS: "フレームレートを変換する",
    SPLIT: "動画を分割する",
    AUDIO_MIX: "音声を追加・ミックスする",
    EXIT: "終了する",
}

GROUP_CUT_JOIN = "cut_join"
GROUP_LOOK_FORMAT = "look_format"
GROUP_AUDIO = "audio"
GROUP_IMAGE = "image"
GROUP_INFO = "info"

# Why not 画面（frontend）に表を持つ: 操作を足したときに Python と TypeScript の 2 か所を直すことになり、
# 入れ忘れても API のテストで気付けない。並び順はサイドバーの表示順を兼ねる。
OPERATION_GROUPS: dict[str, str] = {
    GROUP_CUT_JOIN: "切る・つなぐ",
    GROUP_LOOK_FORMAT: "見た目・形式",
    GROUP_AUDIO: "音声",
    GROUP_IMAGE: "画像に書き出す",
    GROUP_INFO: "情報",
}

OPERATION_GROUP_OF: dict[str, str] = {
    TRIM: GROUP_CUT_JOIN,
    SPLIT: GROUP_CUT_JOIN,
    CONCAT: GROUP_CUT_JOIN,
    CROP: GROUP_CUT_JOIN,
    RESIZE: GROUP_LOOK_FORMAT,
    ROTATE: GROUP_LOOK_FORMAT,
    FPS: GROUP_LOOK_FORMAT,
    SPEED: GROUP_LOOK_FORMAT,
    COMPRESS: GROUP_LOOK_FORMAT,
    CONVERT: GROUP_LOOK_FORMAT,
    VOLUME: GROUP_AUDIO,
    MUTE: GROUP_AUDIO,
    AUDIO_EXTRACT: GROUP_AUDIO,
    AUDIO_MIX: GROUP_AUDIO,
    THUMBNAIL: GROUP_IMAGE,
    GIF: GROUP_IMAGE,
    INFO: GROUP_INFO,
}
