import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const TOPBAR = 'aurora-topbar@aurorasilicon.org';

// Puts its child at a place in the top bar, wherever the centre box puts this.
const Island = GObject.registerClass(
class NowPlayingIsland extends St.Widget {
    place(x, reserve) {
        this._x = x;
        this._reserve = reserve;
        this.queue_relayout();
    }

    vfunc_get_preferred_width() {
        return [this._reserve ?? 0, this._reserve ?? 0];
    }

    vfunc_get_preferred_height() {
        return this.get_first_child()?.get_preferred_height(-1) ?? [0, 0];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const child = this.get_first_child();
        if (!child)
            return;
        const [, width] = child.get_preferred_width(-1);
        const x1 = (this._x ?? 0) - this.get_parent().get_allocation_box().x1 - box.x1;
        child.allocate(new Clutter.ActorBox({x1, y1: 0, x2: x1 + width, y2: box.y2 - box.y1}));
    }
});

// Wraps the button around the notch while Aurora Top Bar has one in the bar. That extension knows
// the notch and lays out the date and time beside it, so both come from its private methods.
export class Notch {
    constructor(settings, button, row, gap, tail) {
        Object.assign(this, {_settings: settings, _button: button, _row: row, _gap: gap, _tail: tail});
        this._island = new Island({y_expand: true});
        this._injections = new InjectionManager();
        Main.extensionManager.connectObject('extension-state-changed', (_manager, extension) => {
            if (extension.uuid === TOPBAR)
                this._attach(extension);
        }, this);
        settings.connectObject('changed::wrap-notch',
            () => this._attach(Main.extensionManager.lookup(TOPBAR)), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject('changed', () => this.sync(), this);
        this._attach(Main.extensionManager.lookup(TOPBAR));
    }

    _attach(extension) {
        const wrap = this._settings.get_boolean('wrap-notch');
        const topbar = wrap && extension?.state === ExtensionState.ACTIVE ? extension.stateObj : null;
        if (topbar === this._topbar)
            return;
        this._detach();
        if (!topbar?._syncLayout || !topbar._findActiveCutout)
            return;
        this._topbar = topbar;
        const notch = this;
        this._injections.overrideMethod(topbar, '_syncLayout', original => function () {
            original.call(this);
            notch._read();
        });
        this._read();
    }

    _detach() {
        const topbar = this._topbar;
        this._topbar = this._cutout = null;
        this._injections.clear();
        this.sync();
        // Gives the date and time their own places back.
        topbar?._syncLayout();
    }

    _read() {
        const cutout = this._topbar._findActiveCutout();
        // Without a notch this is the privacy dot alone, which has no height for the bar to match.
        this._cutout = cutout?.geometry.minPanelHeight > 0 ? cutout : null;
        this.sync();
    }

    _move(box, wrap) {
        const {container} = this._button;
        if (container.get_parent() === box)
            return;
        this._button.menu.close();
        container.get_parent()?.remove_child(container);
        this._island.get_parent()?.remove_child(this._island);
        box.insert_child_at_index(container, 0);
        if (wrap)
            Main.panel._centerBox.add_child(this._island);
        this._gap.visible = wrap;
    }

    sync() {
        if (!this._cutout) {
            this._move(Main.panel._rightBox, false);
            this._button.menu.setSourceAlignment(0.5);
            return;
        }

        const {geometry, panelWidth, workAreaOffset} = this._cutout;
        const clock = this._topbar._splitBox;
        this._move(this._island, true);
        if (!this._button.visible) {
            this._island.place(0, 0);
            clock?.setGeometry(geometry, panelWidth, workAreaOffset);
            return;
        }

        const left = Math.floor(geometry.left - geometry.leftGap);
        const right = Math.ceil(geometry.right + geometry.rightGap);
        this._gap.width = right - left;
        const [, width] = this._button.get_preferred_width(-1);
        const [, content] = this._row.get_preferred_width(-1);
        const [, tail] = this._tail.get_preferred_width(-1);
        const beside = this._row.get_theme_node().get_length('spacing') + tail + (width - content) / 2;
        const rtl = this._row.get_text_direction() === Clutter.TextDirection.RTL;
        const start = Math.round(rtl ? left - beside : right + beside - width);
        const end = start + width;
        const middle = (panelWidth + workAreaOffset) / 2;

        // The date and time make room for the button themselves. Without them the island has to.
        this._island.place(start, clock ? 0 : 2 * Math.ceil(Math.max(middle - start, end - middle)));
        clock?.setGeometry(
            {...geometry, leftGap: geometry.left - start, rightGap: end - geometry.right},
            panelWidth, workAreaOffset);
        this._button.menu.setSourceAlignment((geometry.center - start) / width);
    }

    destroy() {
        Main.extensionManager.disconnectObject(this);
        this._settings.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._detach();
        this._island.destroy();
    }
}
