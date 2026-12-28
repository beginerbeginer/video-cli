import os
from collections.abc import Iterable
from pathlib import Path

from domain.audio_formats import AUDIO_CODEC_BY_EXTENSION
from shared.errors import ValidationError

SUPPORTED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".avi", ".webm"}
SUPPORTED_H264_OUTPUT_EXTENSIONS = {".mp4", ".mov", ".mkv"}
SUPPORTED_AUDIO_EXTENSIONS = set(AUDIO_CODEC_BY_EXTENSION)
SUPPORTED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}
SUPPORTED_GIF_EXTENSIONS = {".gif"}


def validate_input_file_exists(file_path: str) -> None:
    raw = Path(file_path)
    if raw.is_symlink():
        raise ValidationError(f"シンボリックリンクは使用できません: {file_path}")
    path = raw.resolve()
    if not path.exists():
        raise ValidationError(f"入力ファイルが見つかりません: {file_path}")
    if not path.is_file():
        raise ValidationError(f"ファイルではありません: {file_path}")


def validate_video_file_extension(file_path: str) -> None:
    ext = Path(file_path).suffix.lower()
    if ext not in SUPPORTED_VIDEO_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_VIDEO_EXTENSIONS))
        raise ValidationError(f"対応していない動画拡張子です: {ext}\n対応形式: {supported}")


def validate_audio_output_extension(file_path: str) -> None:
    ext = Path(file_path).suffix.lower()
    if ext not in SUPPORTED_AUDIO_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_AUDIO_EXTENSIONS))
        raise ValidationError(f"対応していない音声拡張子です: {ext}\n対応形式: {supported}")


def validate_different_extension(input_file: str, output_file: str) -> None:
    in_ext = Path(input_file).suffix.lower()
    out_ext = Path(output_file).suffix.lower()
    if in_ext == out_ext:
        raise ValidationError(f"入力と出力の拡張子が同じです: {in_ext}\n変換するには異なる拡張子を指定してください。")


def validate_compress_output_extension(file_path: str) -> None:
    ext = Path(file_path).suffix.lower()
    if ext not in SUPPORTED_H264_OUTPUT_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_H264_OUTPUT_EXTENSIONS))
        raise ValidationError(f"H.264 圧縮に対応していない拡張子です: {ext}\n対応形式: {supported}")


def validate_gif_output_extension(file_path: str) -> None:
    ext = Path(file_path).suffix.lower()
    if ext not in SUPPORTED_GIF_EXTENSIONS:
        raise ValidationError(f"対応していない拡張子です: {ext}\n対応形式: .gif")


def validate_image_output_extension(file_path: str) -> None:
    ext = Path(file_path).suffix.lower()
    if ext not in SUPPORTED_IMAGE_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_IMAGE_EXTENSIONS))
        raise ValidationError(f"対応していない画像拡張子です: {ext}\n対応形式: {supported}")


def validate_output_directory_exists(file_path: str) -> None:
    raw = Path(file_path)
    raw_parent = raw.parent if str(raw.parent) != "" else Path(".")
    if raw_parent.is_symlink():
        raise ValidationError(f"シンボリックリンクは使用できません: {raw_parent}")
    parent = raw_parent.resolve()
    if not parent.exists():
        raise ValidationError(f"出力先ディレクトリが存在しません: {parent}")
    if not parent.is_dir():
        raise ValidationError(f"出力先ディレクトリではありません: {parent}")


def is_same_entity(a: Path, b: Path) -> bool:
    # Why not resolve の比較だけ: ハードリンクは別のパスでも同じ実体なので、samefile でも確かめる。
    if a.resolve() == b.resolve():
        return True
    try:
        return os.path.samefile(a, b)
    except OSError:
        return False


def validate_outputs_differ_from_input(output_files: Iterable[str], input_file: str) -> None:
    # Why not ffmpeg に任せる: 出力が 1 つなら ffmpeg が同じファイルだと気付いて止まるが、
    # 連番で書き出すときは確かめずに書き始め、元の動画を壊す。
    source = Path(input_file)
    for output_file in output_files:
        if is_same_entity(source, Path(output_file)):
            raise ValidationError(
                f"出力ファイルが入力ファイルと同じになります: {Path(output_file).name}\n"
                "元の動画が壊れるため、別の名前にしてください。"
            )
