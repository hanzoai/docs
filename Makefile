.DEFAULT_GOAL := build
BUN ?= bun

.PHONY: build test serve clean

build:
	$(BUN) run build

test:
	$(BUN) run test

serve:
	$(BUN) run serve

clean:
	$(BUN) run clean
