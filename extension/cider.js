// Cider's local API: https://cider.gitbook.io/welcome-to-gitbook/docs/1.client/rpc. MPRIS is not enough for it:
// it knows no likes, and Cider 4.0 ignores a request there to turn shuffle on
// (https://github.com/ciderapp/Cider-2/issues/2007).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {Service} from './service.js';
import {loadToken, saveToken} from './token.js';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

const PORT = 10767;
const HOST = `http://127.0.0.1:${PORT}`;
const PLAYBACK = '/api/v1/playback';
const REPEAT = ['None', 'Track', 'Playlist'];
// Cider answers a command before it has carried it out.
const SETTLE_MS = 600;
// MPRIS may name a new track before the API does.
const MAX_BEHIND = 5;
// Its permission dialog stays open for two minutes.
const DIALOG_SECONDS = 130;

/** Whether this user's own process answers on Cider's port, which anyone on the machine can take while it is free. */
async function servedByUser(cancellable) {
    const port = `:${PORT.toString(16).toUpperCase()}`;
    const uid = `${new Gio.Credentials().get_unix_user()}`;
    const tables = await Promise.all(['/proc/net/tcp', '/proc/net/tcp6']
        .filter(path => GLib.file_test(path, GLib.FileTest.EXISTS))
        .map(path => Gio.File.new_for_path(path).load_contents_async(cancellable)));
    const listeners = tables
        .flatMap(([bytes]) => new TextDecoder().decode(bytes).split('\n'))
        .map(line => line.trim().split(/\s+/))
        .filter(([, local, , state]) => local?.endsWith(port) && state === '0A');
    return listeners.length > 0 && listeners.every(fields => fields[7] === uid);
}

// The token is for the process that listens now, on this machine. So there is no proxy and no redirect, and no
// connection is used again, as whoever held the port before Cider started may still be at the other end of it.
const newSession = timeout => new Soup.Session({timeout, proxy_resolver: null});

export class Cider extends Service {
    static serves(player) {
        return player.names.some(name => /\bcider\b/i.test(name));
    }

    // Not null, as MPRIS would offer a shuffle that does nothing.
    state = {};

    constructor(player) {
        super();
        this._player = player;
        this._behind = 0;
        this._cancellable = new Gio.Cancellable();
        this._session = newSession(10);
        this._commands = 0;
    }

    destroy() {
        this._cancellable.cancel();
        if (this._settleId)
            GLib.source_remove(this._settleId);
        this._settleId = 0;
        super.destroy();
    }

    toggleLike() {
        const liked = !this.state.liked;
        this._command({liked}, '/set-rating', {rating: liked ? 1 : 0});
    }

    toggleShuffle() {
        this._command({shuffle: !this.state.shuffle}, '/toggle-shuffle');
    }

    cycleRepeat() {
        const next = REPEAT[(REPEAT.indexOf(this.state.repeat) + 1) % REPEAT.length];
        this._command({repeat: next}, '/toggle-repeat');
    }

    /** Reads Cider's state. Asked during another read, it reads once more after it. */
    async refresh() {
        if (this._refreshing) {
            this._again = true;
            return;
        }
        this._refreshing = true;
        do {
            this._again = false;
            const commands = this._commands;
            const [state, locked] = await this._read();
            if (this._cancellable.is_cancelled())
                return;
            // An answer from before the last command would undo it on screen.
            if (commands === this._commands) {
                this.state = state;
                this.locked = locked;
                this.emit('changed');
            }
        } while (this._again);
        this._refreshing = false;
        const {title} = this._player;
        if (title !== this._title)
            this._behind = 0;
        this._title = title;
        this._behind = this.state.title && this.state.title !== title ? this._behind + 1 : 0;
        if (this._behind && this._behind <= MAX_BEHIND)
            this._refreshLater();
    }

    _refreshLater() {
        if (this._settleId)
            GLib.source_remove(this._settleId);
        this._settleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_MS, () => {
            this._settleId = 0;
            this.refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Has Cider ask the user for permission. Resolves to false when this Cider is too old to do that. */
    async authorize() {
        const session = newSession(DIALOG_SECONDS);
        this._token = null;
        try {
            const {data} = await this._send(session, 'POST', '/api/v2/auth/request',
                {app_name: 'GNOME Now Playing', scopes: ['playback', 'library']});
            this._token = data.token;
            // Not waited for, as a locked keyring asks for its password first.
            saveToken(data.token, null).catch(logError);
        } catch (error) {
            if (error.status === 404)
                return false;
            if (!this._cancellable.is_cancelled())
                console.warn(`Now Playing: Cider: ${error.message}`);
        }
        this.refresh();
        return true;
    }

    async _read() {
        try {
            const {info} = await this._request('GET', '/now-playing');
            const album = info.url?.match(/music\.apple\.com\/([a-z]{2})\/album\/(?:[^/?]+\/)?(\d+)/);
            return [{
                title: info.name,
                liked: info.inFavorites ?? null,
                shuffle: info.shuffleMode === undefined ? null : info.shuffleMode === 1,
                repeat: REPEAT[info.repeatMode] ?? null,
                appleAlbum: album ? {id: album[2], storefront: album[1]} : null,
            }, false];
        } catch (error) {
            // Anything but a refusal is a Cider whose API is off or still starting.
            return [{}, error.status === Soup.Status.FORBIDDEN];
        }
    }

    _command(change, path, body = {}) {
        this._commands++;
        this._expect(change);
        this._request('POST', path, body).catch(error => {
            if (!this._cancellable.is_cancelled())
                console.warn(`Now Playing: Cider: ${error.message}`);
        }).then(() => {
            if (!this._cancellable.is_cancelled())
                this._refreshLater();
        });
    }

    async _request(method, path, body) {
        try {
            return await this._send(this._session, method, PLAYBACK + path, body);
        } catch (error) {
            if (error.status !== Soup.Status.FORBIDDEN)
                throw error;
            // The preferences may have saved another one since.
            const token = await loadToken(this._cancellable);
            if (!token || token === this._token)
                throw error;
            this._token = token;
            return this._send(this._session, method, PLAYBACK + path, body);
        }
    }

    async _send(session, method, path, body) {
        if (!await servedByUser(this._cancellable))
            throw new Error('not running');
        const message = Soup.Message.new(method, HOST + path);
        message.add_flags(Soup.MessageFlags.NO_REDIRECT | Soup.MessageFlags.NEW_CONNECTION);
        if (this._token)
            message.request_headers.append('apptoken', this._token);
        if (body)
            message.set_request_body_from_bytes('application/json', new TextEncoder().encode(JSON.stringify(body)));
        const bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._cancellable);
        if (message.status_code !== Soup.Status.OK)
            throw Object.assign(new Error(`${message.status_code} for ${path}`), {status: message.status_code});
        return JSON.parse(new TextDecoder().decode(bytes.toArray()));
    }
}
