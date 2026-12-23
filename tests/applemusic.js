import {normalizeName, pickVariant} from '../extension/applemusic.js';

function equal(actual, expected) {
    if (actual !== expected)
        throw new Error(`${actual} is not ${expected}`);
}

equal(normalizeName('Dawn FM (Alternate World) [Deluxe]'), 'dawn fm');
equal(normalizeName('Take My Breath - Single'), 'take my breath');
equal(normalizeName('Tyler, The Creator'), 'tyler the creator');
equal(normalizeName('(!)'), '(!)');

const started = Date.now();
normalizeName(`${' '.repeat(100000)}x${'('.repeat(500)}`);
if (Date.now() - started > 1000)
    throw new Error('normalizeName is slow on hostile names');

const master = `#EXTM3U
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=900,CODECS="hvc1.2",RESOLUTION=768x768
hevc.m3u8
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=500,CODECS="avc1.64",RESOLUTION=486x486
small.m3u8
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=700,CODECS="avc1.64",RESOLUTION=768x768
right.m3u8
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=2000,CODECS="avc1.64",RESOLUTION=2160x2160
large.m3u8`;
equal(pickVariant(master), 'right.m3u8');
equal(pickVariant('#EXTM3U'), null);

print('applemusic: ok');
