// Kopuz's own API: https://github.com/Kopuz-org/kopuz/blob/master/docs/api.md. The numbers are the fields of
// its shared/proto/proto/kopuz.proto.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {call, decode, encode, stream, text} from './grpc.js';
import {Service} from './service.js';

// The app and its nightly, then the same two in a Flatpak.
const SOCKETS = [
    'kopuz/kopuzd.sock',
    'kopuz-nightly/kopuzd.sock',
    'app/moe.kopuz.kopuz/kopuzd.sock',
    'app/moe.kopuz.kopuz.nightly/kopuzd-nightly.sock',
];
const RETRY_SECONDS = 3;
const NORMAL_TRACK = 1;
const FAVORITES_TABLE = 4;
const REPEAT = {1: 'None', 2: 'Playlist', 3: 'Track'};
const NEXT_REPEAT = {None: 2, Playlist: 3, Track: 1};

const one = (message, field) => message?.get(field)?.at(-1);
const nested = (message, field) => {
    const bytes = one(message, field);
    return bytes && decode(bytes);
};

function readState(message) {
    const queue = nested(message, 7);
    // Through a crossfade the track on show is still the one that fades out.
    const track = nested(nested(message, 10), 4) ?? nested(message, 14);
    const album = text(one(track, 6)).match(/^applemusic:(\d+)$/)?.[1];
    return {
        key: one(track, 12) === NORMAL_TRACK ? text(one(track, 1)) : '',
        title: text(one(track, 3)),
        appleAlbum: album ? {id: album, storefront: 'us'} : null,
        shuffle: !!one(queue, 4),
        repeat: REPEAT[one(queue, 5)] ?? null,
    };
}

export class Kopuz extends Service {
    static serves(player) {
        return player.busName.startsWith('org.mpris.MediaPlayer2.kopuz');
    }

    constructor(player) {
        super();
        this._player = player;
        this._cancellable = new Gio.Cancellable();
        this._favorites = new Set();
        this._attach();
    }

    destroy() {
        this._cancellable.cancel();
        if (this._retryId)
            GLib.source_remove(this._retryId);
        this._retryId = 0;
        super.destroy();
    }

    /** The daemon says when anything changes, so this only looks for it sooner. */
    refresh() {
        if (!this._retryId)
            return;
        GLib.source_remove(this._retryId);
        this._retryId = 0;
        this._attach();
    }

    toggleLike() {
        const {key, liked} = this.state;
        if (liked)
            this._favorites.delete(key);
        else
            this._favorites.add(key);
        this._expect({liked: !liked});
        this._send('SetFavorite', [[1, key], [2, !liked]]);
    }

    toggleShuffle() {
        const shuffle = !this.state.shuffle;
        this._expect({shuffle});
        this._send('SetMode', [[1, shuffle]]);
    }

    cycleRepeat() {
        const loop = NEXT_REPEAT[this.state.repeat] ?? 1;
        this._expect({repeat: REPEAT[loop]});
        this._send('SetMode', [[2, loop]]);
    }

    _call(method, fields = [], socket = this._socket) {
        return call(socket, `kopuz.v1.Kopuz/${method}`, encode(fields), this._cancellable);
    }

    _send(method, fields) {
        this._call(method, fields).catch(error => {
            if (this._cancellable.is_cancelled())
                return null;
            console.warn(`Now Playing: Kopuz: ${error.message}`);
            return this._fetch();
        }).catch(() => {});
    }

    async _attach() {
        try {
            this._socket = await this._find();
            if (this._socket) {
                const events = stream(this._socket, 'kopuz.v1.Kopuz/Subscribe', encode([]), this._cancellable);
                // It opens with a resync, which fetches the state to start from.
                for await (const envelope of events)
                    await this._handle(nested(envelope, 2));
            }
        } catch (error) {
            if (!this._cancellable.is_cancelled())
                console.warn(`Now Playing: Kopuz: ${error.message}`);
        }
        if (this._cancellable.is_cancelled())
            return;
        if (this.state) {
            this.state = null;
            this.emit('changed');
        }
        this._retryId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, RETRY_SECONDS, () => {
            this._retryId = 0;
            this._attach();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** The socket of the Kopuz that is on this player's track, as a nightly may run beside it. */
    async _find() {
        // Every idle Kopuz is on no track.
        if (!this._player.title)
            return null;
        for (const name of SOCKETS) {
            const socket = GLib.build_filenamev([GLib.get_user_runtime_dir(), name]);
            if (!GLib.file_test(socket, GLib.FileTest.EXISTS))
                continue;
            try {
                if (readState(await this._call('GetPlayerState', [], socket)).title === this._player.title)
                    return socket;
            } catch (error) {
                // A crash leaves a socket behind that nobody listens on.
                if (this._cancellable.is_cancelled())
                    throw error;
            }
        }
        return null;
    }

    async _handle(event) {
        const player = nested(event, 1);
        if (player)
            this._show(readState(player));
        else if (event?.has(12))
            await this._fetch();
        else if (one(nested(event, 6), 1) === FAVORITES_TABLE)
            await this._fetchFavorites();
    }

    async _fetch() {
        await this._fetchFavorites();
        this._show(readState(await this._call('GetPlayerState')));
    }

    async _fetchFavorites() {
        const favorites = await this._call('GetFavorites');
        this._favorites = new Set((favorites.get(1) ?? []).map(text));
        if (this.state)
            this._show(this.state);
    }

    _show(state) {
        this.state = {...state, liked: state.key ? this._favorites.has(state.key) : null};
        this.emit('changed');
    }
}
