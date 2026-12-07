from backend.app.rate_limiter import LoginRateLimiter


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
        allowed, retry_after = limiter.check_and_record("test_user")
        assert allowed is True
        assert retry_after == 0

    allowed, retry_after = limiter.check_and_record("test_user")

    assert allowed is False
    assert retry_after == 60

    current_time += 61

    allowed, retry_after = limiter.check_and_record("test_user")

    assert allowed is True
    assert retry_after == 0
