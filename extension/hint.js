import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Title} from './title.js';

const SLIDE = 16;

// The title under the notch, while the pointer is on a button that wraps around it.
export class Hint {
    constructor(button, gap) {
        Object.assign(this, {_button: button, _gap: gap, _shown: false});
        this._title = new Title({style_class: 'np-hint-title'});
        this.actor = new St.Bin({style_class: 'dash-label np-hint', child: this._title, visible: false, opacity: 0});
        // Behind the bar, so that it slides out from under it.
        Main.uiGroup.insert_child_below(this.actor, Main.layoutManager.panelBox);
        button.connect('notify::hover', () => this._sync());
        button.menu.connect('open-state-changed', () => this._sync());
        gap.connect('notify::mapped', () => this._sync());
    }

    set text(text) {
        this._title.text = text;
        if (this._shown)
            this._place();
    }

    _place() {
        const {panelBox, primaryMonitor: monitor} = Main.layoutManager;
        const [x] = this._gap.get_transformed_position();
        const [, width] = this.actor.get_preferred_width(-1);
        const start = Math.round(x + (this._gap.width - width) / 2);
        this.actor.set_position(
            Math.clamp(start, monitor.x, monitor.x + monitor.width - width), panelBox.y + panelBox.height);
    }

    _sync() {
        const shown = this._gap.mapped && this._button.hover && !this._button.menu.isOpen;
        if (shown === this._shown)
            return;
        this._shown = shown;

        const {enable_animations: animations, reduced_motion: reduced} = St.Settings.get();
        const away = reduced ? 0 : -SLIDE * St.ThemeContext.get_for_stage(global.stage).scale_factor;
        if (shown) {
            this._place();
            if (!this.actor.visible)
                this.actor.translation_y = away;
            this.actor.show();
            this._title.sync(true, animations && !reduced);
        }
        this.actor.ease({
            opacity: shown ? 255 : 0,
            translation_y: shown ? 0 : away,
            duration: shown ? 200 : 150,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (this._shown)
                    return;
                this.actor.hide();
                this._title.sync(false, false);
            },
        });
    }

    destroy() {
        this._shown = false;
        this.actor.destroy();
    }
}
