import time
from collections import deque
from collections.abc import Callable
from math import ceil
from threading import Lock


class LoginRateLimiter:
    def __init__(
        self,
        max_attempts: int = 5,
        window_seconds: int = 60,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _normalize_username(self, username: str) -> str:
        return username.strip().casefold()

    def _remove_expired(self, now: float) -> None:
        for username, timestamps in list(self._failures.items()):
            while timestamps and now - timestamps[0] >= self.window_seconds:
                timestamps.popleft()

            if not timestamps:
                del self._failures[username]

    def is_limited(self, username: str) -> tuple[bool, int]:
        key = self._normalize_username(username)
        now = self._clock()

        with self._lock:
            self._remove_expired(now)

            timestamps = self._failures.get(key)

            if timestamps is None or len(timestamps) < self.max_attempts:
                return False, 0

            retry_after = ceil(self.window_seconds - (now - timestamps[0]))

            return True, max(1, retry_after)

    def record_failure(self, username: str) -> None:
        key = self._normalize_username(username)
        now = self._clock()

        with self._lock:
            self._remove_expired(now)

            timestamps = self._failures.setdefault(key, deque())
            timestamps.append(now)

    def reset(self) -> None:
        """Clear tracked failures. Useful for isolated tests."""
        with self._lock:
            self._failures.clear()


login_rate_limiter = LoginRateLimiter()
