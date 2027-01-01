import re

_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$")


def is_valid_time(value: str) -> bool:
    return isinstance(value, str) and _TIME_RE.fullmatch(value) is not None


def parse_time(value: str) -> int:
    if not is_valid_time(value):
        raise ValueError("Time must use HH:MM:SS (00:00:00-23:59:59)")
    hours, minutes, seconds = (int(part) for part in value.split(":"))
    return hours * 3600 + minutes * 60 + seconds


def format_time(total_seconds: int) -> str:
    seconds_in_day = 24 * 3600
    clamped = total_seconds % seconds_in_day
    hours, remainder = divmod(clamped, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"
