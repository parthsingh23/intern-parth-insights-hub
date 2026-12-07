# Security Notes

## 1. Authentication overview

The Emami Insights Analytics Hub uses username/password authentication backed by PostgreSQL.

The backend is responsible for authenticating users, issuing access tokens, checking permissions, and enforcing data-access scopes. The frontend controls the user experience, but it is not the security boundary.

## 2. Password storage

User passwords are never stored as plaintext.

- Passwords are hashed using Argon2 through `pwdlib`.
- The database stores the resulting password hash in `users.password_hash`.
- During login, the submitted password is verified against the stored hash.
- The API does not include password hashes in user responses.
- The user-seeding script hashes temporary passwords and does not print them.

For an unknown username, the login handler performs a dummy Argon2 verification. This helps reduce timing differences between unknown usernames and incorrect passwords.

### 3. Login failure responses

The authentication endpoint uses the following responses:

- `401 Unauthorized`: Unknown username or incorrect password.
- `403 Forbidden`: Correct credentials supplied for a disabled account.
- `429 Too Many Requests`: More than five failed login attempts within the configured 60-second window.

Unknown usernames and incorrect passwords receive the same response message to reduce account enumeration.

Disabled accounts receive `403` after successful password verification, as required by the Week 7 acceptance criteria. This reveals that the account exists and is disabled, which is an intentional trade-off to satisfy the specified behavior.

No JWT cookie is issued for failed or disabled-account login attempts.

## 4. JWT access tokens

The backend issues JSON Web Tokens (JWTs) after successful authentication.

- Signing algorithm: HS256.
- Expiration: 30 minutes by default.
- The signing secret is read from `JWT_SECRET_KEY` in the backend environment.
- The token contains a subject (`sub`), issued-at time (`iat`), and expiration time (`exp`).
- The backend validates the signature, algorithm, required claims, subject format, and expiration.

The local development environment may use a shorter expiration to test token expiry. The configured production/default value must remain 30 minutes.

The JWT is stored in an httpOnly cookie named `access_token`. The browser cannot read this cookie through JavaScript. The browser submits login requests to the Next.js /api/auth/login route handler. This handler forwards the request to the FastAPI authentication endpoint and forwards the upstream Set-Cookie header to the browser. The JWT is stored in an HttpOnly cookie and is not returned in the JSON response body. This keeps the browser-facing authentication flow behind the Next.js server boundary and prevents client-side JavaScript from directly reading the token.

Cookie settings include:

- `HttpOnly`
- `SameSite=Lax`
- `Path=/`
- `Max-Age` matching the configured token lifetime
- `Secure` controlled by `COOKIE_SECURE`

Production deployments must enable HTTPS and set `COOKIE_SECURE=true`.

## 5. What happens if a token is stolen?

A stolen, valid bearer token can be used by someone else until it expires or the associated account is disabled.

The backend checks the user record and account status when authenticating requests. Disabling an account therefore prevents subsequent authenticated requests from succeeding.

Logout deletes the browser's authentication cookie. It does not revoke an already copied JWT on the server. A copied token can remain valid until its expiration, unless the account is disabled or the signing secret is rotated.

For this reason:

- Use HTTPS in production.
- Keep the JWT signing secret private.
- Never log or commit access tokens.
- Rotate the signing secret if it is exposed.
- Keep token lifetimes short.

## 6. Server-side authorization

Hiding a navigation item or button in the frontend is not authorization.

A user can manually send HTTP requests, change URL parameters, or call an API without using the frontend.

The backend therefore enforces:

- Authentication through `get_current_user`.
- Role permissions through `require_permission`.
- Region and brand restrictions in the sales service and repository access path.
- Export permission checks on the export endpoint.
- User-management permission checks on admin endpoints.

The frontend hides navigation options the user cannot access, but the backend remains authoritative.

## 7. Row-level access control

Users may have a region scope, a brand scope, both, or neither.

The sales service applies these scopes before requesting data from the repository. The same scope rules are applied to sales records, summaries, KPIs, and master-data lists.

A user cannot obtain another region's or brand's data merely by changing URL parameters or sending a different API query.

Requests outside the user's permitted scope are rejected rather than silently granting access.

## 8. Rate limiting

The login endpoint allows up to five failed attempts per normalized username within a 60-second window.

The sixth attempt within that window returns HTTP `429` and a `Retry-After` header.

The current rate limiter uses in-memory state and is suitable for a single backend process. It is not shared across multiple workers or application instances. A production multi-worker deployment should use a shared rate-limit store, such as Redis.

## 9. Attacks tested

The following authentication and access-control failure scenarios are covered by automated tests.

### Attack 1: Credential and account enumeration

**Attempt:** Submit an unknown username, an incorrect password for an existing user, and correct credentials for a disabled user.

**Expected result:**
- Unknown username: HTTP `401` with a generic error message.
- Incorrect password: HTTP `401` with the same generic error message.
- Correct credentials for a disabled account: HTTP `403`.
- No authentication cookie is issued for any failed login attempt.

**Protection:** Consistent responses for unknown usernames and incorrect passwords, combined with dummy Argon2 verification, reduce account-enumeration and timing risks. Disabled accounts receive a separate `403` response as required by the Week 7 acceptance criteria.

### Attack 2: JWT tampering

**Attempt:** Modify a valid token so its signature is no longer valid.

**Expected result:** The backend rejects the token with HTTP `401`.

**Protection:** The backend verifies the JWT signature using the configured signing secret and accepts only the configured algorithm.

### Attack 3: Expired JWT

**Attempt:** Send a token whose expiration time has passed.

**Expected result:** The backend rejects the token with HTTP `401`.

**Protection:** JWT expiration is validated during token decoding. Expired tokens cannot authenticate requests.

### Additional test: Login rate limiting

**Attempt:** Submit six failed login attempts for the same username within one minute.

**Expected result:** The sixth attempt returns HTTP `429`.

**Protection:** The login rate limiter tracks attempts by normalized username and returns a retry interval.

## 10. Security limitations and production considerations

The current implementation is a project-level authentication system, not a complete production identity platform.

Before production deployment:

- Use HTTPS and enable secure cookies.
- Review CSRF protections for cookie-authenticated state-changing requests.
- Replace the in-memory rate limiter with shared storage for multi-worker deployments.
- Consider server-side token revocation or a short-lived access-token and refresh-token design.
- Review login timing behaviour under realistic load.
- Ensure logs never contain passwords, password hashes, JWTs, or cookie values.
- Rotate any credentials or signing secrets that may have been exposed during development.
- Review secret management and database access permissions.

## 11. Test evidence

The backend test suite currently reports:

- 125 tests passed.
- 0 tests failed.

The frontend test suite currently reports:

- 49 tests passed.
- TypeScript typecheck passed.
- ESLint passed.
- Production build passed.

These results describe the latest recorded test run. Rerun the checks before release if any application code changes.
