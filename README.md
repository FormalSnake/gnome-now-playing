<h1 align="center">Now Playing</h1>

<p align="center">Your music in the GNOME top bar, with covers that move.</p>

<p align="center">
  <a href="https://github.com/FormalSnake/gnome-now-playing/releases/latest"><img src="https://img.shields.io/github/v/release/FormalSnake/gnome-now-playing?style=for-the-badge&labelColor=161616&color=3584e4&label=release" alt="Latest release"></a>
  <a href="#install"><img src="https://img.shields.io/badge/GNOME-51-3584e4?style=for-the-badge&labelColor=161616&logo=gnome&logoColor=white" alt="GNOME 51"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--2.0--or--later-cccccc?style=for-the-badge&labelColor=161616" alt="GPL-2.0-or-later"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/hero-light.webp">
    <img src="docs/hero-dark.webp" width="540" alt="The panel open under the top bar, with a moving album cover and the spectrum playing along">
  </picture>
</p>

Press play and the song takes its place in the top bar: the cover, the title, and a little spectrum that moves
with the music. Click it and the whole player drops down.

## Covers that come alive

Apple Music has looping video covers for a lot of albums. Now Playing finds the one for your album and plays it, in the
panel and in the top bar, whichever app the music comes from. The colour of the spectrum and the seek bar comes from
the cover as well, so every album looks a little different.

## Everything in one panel

<table>
  <tr>
    <td width="50%"><img src="docs/sources.webp" alt="The panel with the list of players open: Kopuz, Firefox and Celluloid"></td>
    <td width="50%"><img src="docs/blur.webp" alt="The panel as dark glass over a red and purple wallpaper"></td>
  </tr>
  <tr>
    <td>Three things playing? Pick one, or leave it on Automatic to follow whatever you started last.</td>
    <td>The panel takes its colours from your shell theme. This is it on glass, with Blur my Shell.</td>
  </tr>
</table>

- A title too long for the bar scrolls by, so you can read all of it.
- Seek, skip, shuffle and repeat without leaving what you're doing.
- Like the song you're hearing, straight into your library.
- Click the cover to jump to the app that plays it.
- Tab, arrows and Enter reach every control.

## Around the notch

On a MacBook running [Aurora Silicon](https://aurorasilicon.org), the song wraps around the notch: cover on the left,
spectrum on the right. Hover over it and the title slides out from under the bar. The date and time move over to make
room, and come back when the music stops. This needs Aurora Top Bar, which Aurora ships, and happens by itself.

Rather have the song look the same on every screen? Turn off **Wrap around the notch** in the preferences. **Show the song
title** is there too, for a bar with only the cover and the spectrum.

## Works with your player

Spotify, Firefox, Celluloid, and anything else that shows up in GNOME's own media controls works right away. Two apps get
a direct line, which adds likes and keeps shuffle and repeat in step with the app:

- [**Kopuz**](https://github.com/Kopuz-org/kopuz) connects by itself as soon as it's running.
- [**Cider**](https://cider.sh) asks you once. Turn on its API under Settings, Connectivity, press **Connect to Cider** in
  the panel, and approve it in Cider.

<details>
<summary>Connecting a Cider from before version 4</summary>
<br>

Create a token in Cider under Settings, Connectivity, Manage External Application Access, and paste it in the preferences
of Now Playing. It is kept in your keyring.
</details>

## Install

Now Playing needs GNOME 51. The moving covers use `ffmpeg`, and the spectrum uses PipeWire's command line tools
(`pipewire-utils` on Fedora).

```sh
curl -LO https://github.com/FormalSnake/gnome-now-playing/releases/latest/download/now-playing@formalsnake.dev.shell-extension.zip
gnome-extensions install now-playing@formalsnake.dev.shell-extension.zip
```

Log out and back in, then switch it on:

```sh
gnome-extensions enable now-playing@formalsnake.dev
```

Put on something good.

<details>
<summary>From source, and for packagers</summary>
<br>

```sh
make install-user                             # into ~/.local
make install DESTDIR="$pkgdir" PREFIX=/usr    # into a package
make check                                    # the tests, with gjs
```

It runs on `libsoup3`, `libsecret` and `glycin` (`glycin-libs` on Fedora) with their GObject introspection data, next to the tools
above.
</details>

## Licence

[GPL-2.0-or-later](LICENSE). I first wrote the moving covers
[for DankMaterialShell](https://github.com/duxlabs-dev/dux-shell/pull/2918), then for
[FormalShell](https://github.com/FormalStudio/FormalShell), my own desktop shell. This is their GNOME home.
