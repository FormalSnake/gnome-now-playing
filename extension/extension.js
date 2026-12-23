import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Artwork} from './artwork.js';
import {Hint} from './hint.js';
import {Notch} from './notch.js';
import {Cover, Panel} from './panel.js';
import {Players} from './players.js';
import {Spectrum} from './spectrum.js';
import {Title} from './title.js';
import {Visualizer} from './visualizer.js';

export default class NowPlaying extends Extension {
    enable() {
        this.settings = this.getSettings();
        this.players = new Players();
        this.artwork = new Artwork();
        this.spectrum = new Spectrum();
        this.button = new PanelMenu.Button(0.5, 'Now Playing');
        this.button.hide();

        const row = new St.BoxLayout({style_class: 'np-bar'});
        this.cover = new Cover(this.artwork, true);
        this.title = new Title({style_class: 'np-track', y_align: Clutter.ActorAlign.CENTER});
        this.visualizer = new Visualizer(this.spectrum);
        row.add_child(this.cover.actor);
        row.add_child(this.title);
        this.gap = new St.Widget({visible: false});
        row.add_child(this.gap);
        row.add_child(this.visualizer.actor);
        this.button.add_child(row);
        this.hint = new Hint(this.button, this.gap);
        this.panel = new Panel(this.button.menu, this.players, this.artwork, () => this.openPreferences());

        this.players.connect('changed', () => this._update());
        this.players.connect('sources', () => this.panel.syncSources());
        this.players.connect('position', () => this.panel.updateTime());
        this.artwork.connect('changed', () => this._updateCover());
        this.button.menu.connect('open-state-changed', () => {
            this._syncMotion();
            this.panel.sync();
            this.panel.syncSources();
        });
        this.button.connect('notify::mapped', () => this._syncMotion());
        this.button.connect('destroy', () => this._dispose());
        this.gap.connect('notify::visible', () => this._syncTitle());
        this.settings.connectObject('changed::show-title', () => this._syncTitle(), this);
        global.display.connectObject('in-fullscreen-changed', () => this._syncMotion(), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._syncMotion(), this);
        St.Settings.get().connectObject(
            'notify::enable-animations', () => this._syncMotion(),
            'notify::reduced-motion', () => this._syncMotion(), this);
        Main.panel.addToStatusArea(this.uuid, this.button, 0, 'right');
        this.notch = new Notch(this.settings, this.button, row, this.gap, this.visualizer.actor);
        this._syncTitle();
        this._updateCover();
    }

    _update() {
        const player = this.players.current;
        if (player?.title) {
            this.artwork.setTrack(player);
            this.title.text = this.hint.text = player.title;
            this.button.accessible_name = [player.title, player.artist].filter(Boolean).join(', ');
            this.button.show();
        } else {
            this.artwork.setTrack(null);
            this.button.hide();
        }
        this.notch.sync();
        this._syncMotion();
        this.panel.sync();
    }

    _updateCover() {
        this.cover.sync(this.artwork);
        this.visualizer.actor.style = `-np-accent: ${this.artwork.accent};`;
        this.panel.updateCover(this.artwork);
    }

    // Only a button around the notch has the gap, and there the hint shows the title.
    _syncTitle() {
        this.title.visible = !this.gap.visible && this.settings.get_boolean('show-title');
        this._syncMotion();
    }

    _syncMotion() {
        const player = this.players.current;
        const settings = St.Settings.get();
        const visible = this.button.mapped && !Main.layoutManager.primaryMonitor?.inFullscreen;
        const animate = visible && settings.enable_animations && !settings.reduced_motion;
        const play = !!(animate && player?.playing && player.title);
        this.artwork.setMode({play, large: this.button.menu.isOpen});
        this.spectrum.listen(play ? player : null);
        this.visualizer.sync(play, animate);
        this.title.sync(play, animate && this.title.visible);
    }

    disable() {
        this.notch?.destroy();
        this.notch = null;
        this.button?.destroy();
    }

    _dispose() {
        global.display.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        this.settings.disconnectObject(this);
        this.hint.destroy();
        this.visualizer.stop();
        this.artwork.destroy();
        this.spectrum.destroy();
        this.players.destroy();
        this.button = this.title = this.cover = this.gap = this.hint = this.panel = this.visualizer = null;
        this.artwork = this.spectrum = this.players = this.settings = null;
    }
}
