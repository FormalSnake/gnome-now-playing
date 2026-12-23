UUID := now-playing@formalsnake.dev
PREFIX ?= /usr
DESTDIR ?=
EXTENSIONS := $(DESTDIR)$(PREFIX)/share/gnome-shell/extensions
FILES := $(wildcard extension/*.js) extension/metadata.json extension/stylesheet.css LICENSE NOTICE
SCHEMAS := $(wildcard extension/schemas/*.gschema.xml)

# System-wide, for packages: make install DESTDIR=...
install:
	install -d "$(EXTENSIONS)/$(UUID)"
	install -m644 $(FILES) "$(EXTENSIONS)/$(UUID)"
	install -d "$(EXTENSIONS)/$(UUID)/schemas"
	install -m644 $(SCHEMAS) "$(EXTENSIONS)/$(UUID)/schemas"
	glib-compile-schemas --strict "$(EXTENSIONS)/$(UUID)/schemas"

# For the current user
install-user:
	$(MAKE) install DESTDIR= PREFIX="$(HOME)/.local"

zip: $(UUID).shell-extension.zip

$(UUID).shell-extension.zip: $(FILES) $(SCHEMAS)
	rm -f $@
	zip -qj $@ $(FILES)
	cd extension && zip -q ../$@ $(SCHEMAS:extension/%=%)

check:
	gjs -m tests/grpc.js
	gjs -m tests/applemusic.js

.PHONY: install install-user zip check
