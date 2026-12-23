UUID := now-playing@formalsnake.dev
PREFIX ?= /usr
DESTDIR ?=
EXTENSIONS := $(DESTDIR)$(PREFIX)/share/gnome-shell/extensions
FILES := $(wildcard extension/*.js) extension/metadata.json extension/stylesheet.css LICENSE NOTICE

# System-wide, for packages: make install DESTDIR=...
install:
	install -d "$(EXTENSIONS)/$(UUID)"
	install -m644 $(FILES) "$(EXTENSIONS)/$(UUID)"

# For the current user
install-user:
	$(MAKE) install DESTDIR= PREFIX="$(HOME)/.local"

zip: $(UUID).shell-extension.zip

$(UUID).shell-extension.zip: $(FILES)
	rm -f $@
	zip -qj $@ $(FILES)

check:
	gjs -m tests/grpc.js
	gjs -m tests/applemusic.js

.PHONY: install install-user zip check
