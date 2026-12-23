import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

/**
 * What an app offers beyond MPRIS, for one player on the bus. `state` is null until the app answers, and MPRIS
 * speaks for the player until then. After that it holds `liked`, `shuffle` and `repeat` ('None', 'Playlist' or
 * 'Track'), each null when the app cannot tell it, the `title` they belong to, and `appleAlbum`, the {id, storefront}
 * of the album at Apple Music. `locked` is true while the app wants the user's permission first, which authorize()
 * asks for. Emits 'changed'.
 */
export class Service extends EventEmitter {
    state = null;
    locked = false;

    destroy() {
        this.disconnectAll();
    }

    /** Shows a change at once; the app's own answer replaces it. */
    _expect(change) {
        this.state = {...this.state, ...change};
        this.emit('changed');
    }
}
