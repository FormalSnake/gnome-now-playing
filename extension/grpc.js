// The part of gRPC a daemon on a Unix socket needs. libsoup only speaks HTTP/2 over TLS, so the frames
// are written here: one connection for each call, which leaves a single stream to follow.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.SocketClient.prototype, 'connect_async');
Gio._promisify(Gio.InputStream.prototype, 'read_bytes_async');
Gio._promisify(Gio.OutputStream.prototype, 'write_bytes_async');

const DATA = 0;
const HEADERS = 1;
const RST_STREAM = 3;
const SETTINGS = 4;
const PING = 6;
const GOAWAY = 7;
const WINDOW_UPDATE = 8;

const ACK = 0x1;
const END_STREAM = 0x1;
const END_HEADERS = 0x4;
const PADDED = 0x8;

const STREAM = 1;
const CALL_TIMEOUT_SECONDS = 20;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function concat(...parts) {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

function varint(value) {
    const bytes = [];
    for (; value > 0x7f; value = Math.floor(value / 128))
        bytes.push(value % 128 | 0x80);
    return Uint8Array.of(...bytes, value);
}

/** A protobuf message from its [field, value] pairs, where a value is a string, a boolean or an integer. */
export function encode(fields) {
    return concat(...fields.flatMap(([field, value]) => {
        if (typeof value !== 'string')
            return [varint(field * 8), varint(Number(value))];
        const bytes = encoder.encode(value);
        return [varint(field * 8 + 2), varint(bytes.length), bytes];
    }));
}

/** The fields of a protobuf message: each number with its values, integers as numbers and the rest as bytes. */
export function decode(bytes) {
    const fields = new Map();
    let at = 0;
    const integer = () => {
        let value = 0;
        for (let scale = 1; ; scale *= 128) {
            if (at >= bytes.length)
                throw new Error('Truncated protobuf message');
            const byte = bytes[at++];
            value += (byte & 0x7f) * scale;
            if (byte < 0x80)
                return value;
        }
    };
    while (at < bytes.length) {
        const tag = integer();
        const type = tag % 8;
        let value;
        if (type === 0) {
            value = integer();
        } else {
            if (type !== 1 && type !== 2 && type !== 5)
                throw new Error(`Unknown protobuf wire type ${type}`);
            const size = type === 2 ? integer() : type === 1 ? 8 : 4;
            if (at + size > bytes.length)
                throw new Error('Truncated protobuf message');
            value = bytes.subarray(at, at + size);
            at += size;
        }
        const field = Math.floor(tag / 8);
        if (!fields.has(field))
            fields.set(field, []);
        fields.get(field).push(value);
    }
    return fields;
}

export const text = bytes => bytes ? decoder.decode(bytes) : '';

function frame(type, flags, id, payload = new Uint8Array(0)) {
    const head = new Uint8Array(9);
    const view = new DataView(head.buffer);
    view.setUint32(0, payload.length * 256 + type);
    view.setUint8(4, flags);
    view.setUint32(5, id);
    return concat(head, payload);
}

const uint32 = value => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);

// HPACK literals that enter no table, so neither side keeps any state for them.
const headers = pairs => concat(...pairs.flatMap(pair =>
    [Uint8Array.of(0), ...pair.flatMap(item => [varint(item.length), encoder.encode(item)])]));

async function write(output, bytes, cancellable) {
    for (let left = bytes; left.length;) {
        const written = await output.write_bytes_async(new GLib.Bytes(left), GLib.PRIORITY_DEFAULT, cancellable);
        left = left.subarray(written);
    }
}

/** `size` bytes, or null when the other side has closed before the first. */
async function read(input, size, cancellable) {
    const whole = new Uint8Array(size);
    for (let filled = 0; filled < size;) {
        const bytes = await input.read_bytes_async(size - filled, GLib.PRIORITY_DEFAULT, cancellable);
        if (bytes.get_size() === 0) {
            if (!filled)
                return null;
            throw new Error('The connection closed');
        }
        whole.set(bytes.toArray(), filled);
        filled += bytes.get_size();
    }
    return whole;
}

/** Calls `method` ("package.Service/Method") and yields each message of the answer, which may never end. */
export async function* stream(socket, method, request, cancellable, timeout = 0) {
    const client = new Gio.SocketClient({timeout});
    const connection = await client.connect_async(Gio.UnixSocketAddress.new(socket), cancellable);
    try {
        const input = connection.get_input_stream();
        const output = connection.get_output_stream();
        await write(output, concat(
            encoder.encode('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'),
            frame(SETTINGS, 0, 0),
            frame(HEADERS, END_HEADERS, STREAM, headers([
                [':method', 'POST'], [':scheme', 'http'], [':path', `/${method}`], [':authority', 'localhost'],
                ['content-type', 'application/grpc'], ['te', 'trailers'],
            ])),
            frame(DATA, END_STREAM, STREAM, concat(Uint8Array.of(0), uint32(request.length), request))), cancellable);

        let pending = new Uint8Array(0);
        for (;;) {
            const head = await read(input, 9, cancellable);
            if (!head)
                return;
            const [type, flags] = [head[3], head[4]];
            let payload = await read(input, head[0] << 16 | head[1] << 8 | head[2], cancellable);
            if (!payload)
                return;
            if (type === SETTINGS && !(flags & ACK)) {
                await write(output, frame(SETTINGS, ACK, 0), cancellable);
            } else if (type === PING && !(flags & ACK)) {
                await write(output, frame(PING, ACK, 0, payload), cancellable);
            } else if (type === RST_STREAM || type === GOAWAY) {
                return;
            } else if (type === DATA) {
                if (payload.length) {
                    const more = uint32(payload.length);
                    await write(output, concat(frame(WINDOW_UPDATE, 0, 0, more), frame(WINDOW_UPDATE, 0, STREAM, more)),
                        cancellable);
                }
                if (flags & PADDED)
                    payload = payload.subarray(1, payload.length - payload[0]);
                pending = concat(pending, payload);
                while (pending.length >= 5) {
                    const size = new DataView(pending.buffer, pending.byteOffset).getUint32(1);
                    if (pending.length < 5 + size)
                        break;
                    yield decode(pending.subarray(5, 5 + size));
                    pending = pending.subarray(5 + size);
                }
            }
            if ((type === DATA || type === HEADERS) && flags & END_STREAM)
                return;
        }
    } finally {
        connection.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
}

/** The one message a unary call answers with. An error comes as a trailer, so a refused call has none. */
export async function call(socket, method, request, cancellable) {
    for await (const message of stream(socket, method, request, cancellable, CALL_TIMEOUT_SECONDS))
        return message;
    throw new Error(`${method} was refused`);
}
