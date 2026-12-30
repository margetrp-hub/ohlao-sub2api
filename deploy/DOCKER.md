# Sub2API Docker Image

Sub2API is an AI API Gateway Platform for distributing and managing AI product subscription API quotas.

## Quick Start

```bash
docker run -d \
  --name sub2api \
  -p 8080:8080 \
  -e DATABASE_URL="postgres://user:pass@host:5432/sub2api" \
  -e REDIS_URL="redis://host:6379" \
  ghcr.io/ohlao/ohlao-sub2api:latest
```

## Docker Compose

```yaml
version: '3.8'

services:
  sub2api:
    image: ghcr.io/ohlao/ohlao-sub2api:latest
    ports:
      - "8080:8080"
    environment:
      - DATABASE_URL=postgres://postgres:postgres@db:5432/sub2api?sslmode=disable
      - REDIS_URL=redis://redis:6379
    depends_on:
      - db
      - redis

  db:
    image: postgres:15-alpine
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=postgres
      - POSTGRES_DB=sub2api
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data

volumes:
  postgres_data:
  redis_data:
```

## Startup and Database Recovery

Sub2API runs database migrations while starting. PostgreSQL may still be
recovering briefly after a host or Docker daemon restart. The application
retries transient PostgreSQL startup and connection errors with bounded
exponential backoff, then continues startup when the database is ready.
Permanent errors such as invalid credentials, migration checksum mismatches,
SQL errors, and incompatible data fail immediately.

The Compose deployment also checks PostgreSQL readiness with both `pg_isready`
and a simple SQL query. `depends_on: condition: service_healthy` helps order a
fresh Compose start, but application-level retries are still required when
Docker restores existing containers after a host restart.

## In-Place Updates & Read-Only Container Rootfs

The container entrypoint automatically stages `/app/sub2api` into a writable
persistent runtime directory (`${SUB2API_RUNTIME_DIR:-${DATA_DIR:-/app/data}/.runtime}/sub2api`)
and records the base image binary's SHA256 digest in `base-image-sha256`:

- **Read-only rootfs (`read_only: true`)**: Web UI one-click updates and
  rollbacks write to `${DATA_DIR}/.runtime` instead of `/app`, then perform a
  zero-downtime blue-green reload via the built-in supervisor.
- **Persistence vs. explicit image upgrades**: Web UI updates persist across
  `docker restart` and container recreations while the base image digest is
  unchanged. Running `docker compose pull && docker compose up -d` updates
  `/app/sub2api`'s SHA256 digest so the new image binary automatically takes over.
- **`noexec` safety**: If `${DATA_DIR}` is mounted `noexec`, the entrypoint
  falls back cleanly without failing boot; set `SUB2API_RUNTIME_DIR` to a
  writable executable volume (or set `UPDATE_DISABLE_IN_PLACE=true` for
  immutable image-only upgrades).

## Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Yes | - |
| `REDIS_URL` | Redis connection string | Yes | - |
| `PORT` | Server port | No | `8080` |
| `GIN_MODE` | Gin framework mode (`debug`/`release`) | No | `release` |

## Supported Architectures

- `linux/amd64`
- `linux/arm64`

## Tags

- `latest` - Latest stable release
- `x.y.z` - Specific version
- `x.y` - Latest patch of minor version
- `x` - Latest minor of major version

## Links

- [GitHub Repository](https://github.com/ohlao/ohlao-sub2api)
- [Documentation](https://github.com/ohlao/ohlao-sub2api#readme)
