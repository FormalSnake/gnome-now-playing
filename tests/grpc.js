import {decode, encode, text} from '../extension/grpc.js';

function equal(actual, expected) {
    const [a, b] = [actual, expected].map(value => JSON.stringify(value));
    if (a !== b)
        throw new Error(`${a} is not ${b}`);
}

function throws(run) {
    try {
        run();
    } catch {
        return;
    }
    throw new Error('Did not throw');
}

// SetFavorite's {key: "a", favorite: true}, as protoc encodes it.
equal([...encode([[1, 'a'], [2, true]])], [0x0a, 1, 0x61, 0x10, 1]);
equal([...encode([[1, 300]])], [0x08, 0xac, 0x02]);

const long = 'é'.repeat(100);
const message = decode(encode([[1, 'one'], [1, long], [15, 2 ** 40], [16, false]]));
equal(message.get(1).map(text), ['one', long]);
equal(message.get(15), [2 ** 40]);
equal(message.get(16), [0]);

// Fields of a fixed size are passed over to reach the next.
equal(decode(Uint8Array.of(0x0d, 1, 2, 3, 4, 0x11, 1, 2, 3, 4, 5, 6, 7, 8, 0x18, 9)).get(3), [9]);

throws(() => decode(Uint8Array.of(0x0a, 5, 0x61)));
throws(() => decode(Uint8Array.of(0x08, 0x80)));
throws(() => decode(Uint8Array.of(0x0b)));

print('grpc: ok');
