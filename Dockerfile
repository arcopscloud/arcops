# =============================================================================
# ArcOps 1.0 All-in-One Backend Image (Gateway + ArcAuth + DBMux + BuckStream + Frontedge)
# Excludes web dashboard. Ideal for Fly.io, Railway, Render, Cloud Run, and 1-container deploys.
# =============================================================================
FROM golang:1.26-alpine AS builder

RUN apk add --no-cache ca-certificates git tzdata

ARG TARGETARCH
ENV CGO_ENABLED=0 GOOS=linux GOARCH=${TARGETARCH}

WORKDIR /src

# 1. ArcAuth
COPY arcauth/go.mod arcauth/go.sum ./arcauth/
RUN cd arcauth && go mod download
COPY arcauth/ ./arcauth/
RUN cd arcauth && go build -ldflags="-s -w" -trimpath -o /out/arcauth ./cmd/server

# 2. DBMux
COPY dbmux/go.mod dbmux/go.sum ./dbmux/
RUN cd dbmux && go mod download
COPY dbmux/ ./dbmux/
RUN cd dbmux && go build -ldflags="-s -w" -trimpath -o /out/dbmux ./cmd/server

# 3. BuckStream
COPY buckstream/go.mod buckstream/go.sum ./buckstream/
RUN cd buckstream && go mod download
COPY buckstream/ ./buckstream/
RUN cd buckstream && go build -ldflags="-s -w" -trimpath -o /out/buckstream ./cmd/main.go

# 4. Frontedge
COPY frontedge/go.mod frontedge/go.sum ./frontedge/
RUN cd frontedge && go mod download
COPY frontedge/ ./frontedge/
RUN cd frontedge && go build -ldflags="-s -w" -trimpath -o /out/frontedge ./cmd/server

# 5. Gateway
COPY gateway/go.mod gateway/go.sum ./gateway/
RUN cd gateway && go mod download
COPY gateway/ ./gateway/
RUN cd gateway && go build -ldflags="-s -w" -trimpath -o /out/gateway ./cmd/server

# =============================================================================
# Runtime Stage
# =============================================================================
FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata

COPY --from=builder /out/arcauth /usr/local/bin/arcauth
COPY --from=builder /out/dbmux /usr/local/bin/dbmux
COPY --from=builder /out/buckstream /usr/local/bin/buckstream
COPY --from=builder /out/frontedge /usr/local/bin/frontedge
COPY --from=builder /out/gateway /usr/local/bin/gateway
COPY entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 8000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

