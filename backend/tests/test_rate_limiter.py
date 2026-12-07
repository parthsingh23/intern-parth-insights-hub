from backend.app.rate_limiter import LoginRateLimiter


def test_rate_limiter_allows_five_failures_and_blocks_sixth():
    current_time = 1000.0

    def fake_clock():
        return current_time

    limiter = LoginRateLimiter(
        max_attempts=5,
        window_seconds=60,
        clock=fake_clock,
    )

    for _ in range(5):
        allowed, retry_after = limiter.is_limited("test_user")
        assert allowed is False
        assert retry_after == 0

        limiter.record_failure("test_user")

    allowed, retry_after = limiter.is_limited("test_user")

    assert allowed is True
    assert retry_after == 60


def test_rate_limiter_allows_attempts_after_window_expires():
    current_time = 1000.0

    def fake_clock():
        return current_time

    limiter = LoginRateLimiter(
        max_attempts=5,
        window_seconds=60,
        clock=fake_clock,
    )

    for _ in range(5):
        limiter.record_failure("test_user")

    allowed, retry_after = limiter.is_limited("test_user")

    assert allowed is True
    assert retry_after == 60

    current_time += 61

    allowed, retry_after = limiter.is_limited("test_user")

    assert allowed is False
    assert retry_after == 0


def test_rate_limiter_is_independent_per_username():
    limiter = LoginRateLimiter()

    for _ in range(5):
        limiter.record_failure("user_a")

    limited_a, _ = limiter.is_limited("user_a")
    limited_b, _ = limiter.is_limited("user_b")

    assert limited_a is True
    assert limited_b is False


def test_rate_limiter_normalizes_usernames():
    limiter = LoginRateLimiter()

    for _ in range(5):
        limiter.record_failure("  Test_User  ")

    limited, _ = limiter.is_limited("test_user")

    assert limited is True
