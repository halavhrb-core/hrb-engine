FROM golang:1.23-alpine AS builder
WORKDIR /build
COPY go.mod go.sum* ./
RUN go mod download
COPY main.go .
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /bridge main.go

FROM alpine:3.20
RUN apk add --no-cache ca-certificates && adduser -u 10007 -D platform
COPY --from=builder /bridge /usr/local/bin/bridge
USER platform
CMD ["bridge"]
