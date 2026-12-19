# ArrowsnAxes build helpers.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     := bin/arrowsnaxes
GOFLAGS := -trimpath -buildvcs=false
LDFLAGS := -s -w -X main.version=$(VERSION)

# CGO must be off: the sandbox uses syscall.AllThreadsSyscall, which is only
# available in cgo-free binaries. The result is a fully static executable.
export CGO_ENABLED=0

PORT     ?= 8080
DATA_DIR ?= data
CERT_DIR ?= tls

.PHONY: all build run demo dev test vet certs certs-letsencrypt install uninstall clean

all: build

build:
	go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o $(BIN) ./cmd/arrowsnaxes

# make run PORT=9000
run: build
	$(BIN) -port $(PORT) -data-dir $(DATA_DIR)

# start straight into demo mode
demo: build
	$(BIN) -port $(PORT) -data-dir $(DATA_DIR) -demo

# serve web/public from disk (edit and reload without rebuilding)
dev: build
	$(BIN) -port $(PORT) -data-dir $(DATA_DIR) -web-dir web/public -log-level debug

test: vet
	go test ./...

# also vet for macOS, so Linux-only code stays behind build tags
vet:
	go vet ./...
	GOOS=darwin GOARCH=arm64 go vet ./...
	GOOS=linux GOARCH=arm64 go vet ./...

certs:
	scripts/gen-selfsigned.sh -o $(CERT_DIR)

# make certs-letsencrypt DOMAIN=game.example.com EMAIL=me@example.com
certs-letsencrypt:
	sudo scripts/letsencrypt.sh -d $(DOMAIN) $(if $(EMAIL),-m $(EMAIL))

install: build
	sudo scripts/install.sh -b $(BIN)

uninstall:
	sudo scripts/install.sh --uninstall

clean:
	rm -rf bin
