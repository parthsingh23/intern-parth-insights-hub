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
        self._attempts: dict[str, deque[float]] = {}
        self._lock = Lock()

    def check_and_record(self, username: str) -> tuple[bool, int]:
        key = username.strip().casefold()
        now = self._clock()

        with self._lock:
            for tracked_username, timestamps in list(self._attempts.items()):
                while timestamps and now - timestamps[0] >= self.window_seconds:
                    timestamps.popleft()

                if not timestamps:
                    del self._attempts[tracked_username]

            timestamps = self._attempts.setdefault(key, deque())

            if len(timestamps) >= self.max_attempts:
                retry_after = ceil(self.window_seconds - (now - timestamps[0]))
                return False, max(1, retry_after)

            timestamps.append(now)
            return True, 0

    def reset(self) -> None:
        """Clear tracked attempts. Useful for isolated tests."""
        with self._lock:
            self._attempts.clear()


login_rate_limiter = LoginRateLimiter()
