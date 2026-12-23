import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

const HOLD = 2000;
const SPEED = 30;
const FADE = 24;

function float(number) {
    const value = new GObject.Value();
    value.init(GObject.TYPE_FLOAT);
    value.set_float(number);
    return value;
}

// One line of text. When it is too long for its max-width it fades out at the cut end, and
// scrolls round to its start again.
export const Title = GObject.registerClass(
class NowPlayingTitle extends St.Widget {
    _init(params) {
        super._init({clip_to_allocation: true, ...params});
        this._labels = [new St.Label(), new St.Label()];
        this._labels.forEach(label => this.add_child(label));

        // The same padding of the offscreen texture as for the cover.
        this._fade = Clutter.ShaderEffect.new_with_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, `
            uniform float width;
            uniform float fade;
            uniform float scrolled;
        `, `
            float x = cogl_tex_coord0_in.x * (width + 3.0) - 2.0;
            float start = mix(1.0, clamp(x / fade, 0.0, 1.0), scrolled);
            cogl_color_out *= min(start, clamp((width - x) / fade, 0.0, 1.0));
        `));
        this._fade.enabled = false;
        this.add_effect(this._fade);

        this._loop = 0;
        this._timeline = new Clutter.Timeline({actor: this, delay: HOLD, duration: 1});
        this._timeline.connect('new-frame', (_timeline, elapsed) => this._scroll(elapsed));
        this._timeline.connect('completed', () => {
            this._running = false;
            this._scroll(0);
            this._start();
        });
        this.connect('destroy', () => this._timeline.stop());
    }

    set text(text) {
        if (text === this._labels[0].text)
            return;
        this._labels.forEach(label => (label.text = text));
        this._reset();
        this._start();
    }

    // A round that has begun finishes when the music pauses.
    sync(playing, animate) {
        this._playing = playing && animate;
        if (!animate || (!playing && !this._timeline.is_playing()))
            this._reset();
        this._start();
    }

    _start() {
        if (this._running || !this._playing || !this._loop)
            return;
        this._running = true;
        this._timeline.duration = this._loop * 1000 / (SPEED * this._scale);
        this._timeline.rewind();
        this._timeline.start();
    }

    _reset() {
        this._running = false;
        this._timeline.stop();
        this._scroll(0);
    }

    _scroll(elapsed) {
        const x = elapsed * SPEED * this._scale / 1000;
        this._labels.forEach(label => (label.translation_x = -x));
        const cut = Math.min(x, this._loop - x) / (FADE * this._scale);
        this._fade.set_uniform_value('scrolled', float(Math.clamp(cut, 0, 1)));
    }

    get _scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    vfunc_get_preferred_width() {
        const [, width] = this._labels[0].get_preferred_width(-1);
        return this.get_theme_node().adjust_preferred_width(0, width);
    }

    vfunc_get_preferred_height() {
        return this._labels[0].get_preferred_height(-1);
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const [, text] = this._labels[0].get_preferred_width(-1);
        const width = box.x2 - box.x1;
        const step = text + this.get_theme_node().get_length('spacing');
        this._labels.forEach((label, i) => label.allocate(
            new Clutter.ActorBox({x1: i * step, y1: 0, x2: i * step + text, y2: box.y2 - box.y1})));

        const loop = text > width ? step : 0;
        this._fade.enabled = loop > 0;
        this._fade.set_uniform_value('width', float(width));
        this._fade.set_uniform_value('fade', float(FADE * this._scale));
        if (loop !== this._loop) {
            this._loop = loop;
            this._reset();
            this._start();
        }
    }
});
