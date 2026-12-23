// The key Cider hands out, kept in the login keyring, which the shell and the preferences both reach.
import Gio from 'gi://Gio';
import Secret from 'gi://Secret';

Gio._promisify(Secret, 'password_lookup', 'password_lookup_finish');
Gio._promisify(Secret, 'password_store', 'password_store_finish');

const SCHEMA = new Secret.Schema('dev.formalsnake.NowPlaying', Secret.SchemaFlags.NONE,
    {app: Secret.SchemaAttributeType.STRING});
const ATTRIBUTES = {app: 'cider'};

export const loadToken = cancellable => Secret.password_lookup(SCHEMA, ATTRIBUTES, cancellable);

export const saveToken = (token, cancellable) => Secret.password_store(SCHEMA, ATTRIBUTES, Secret.COLLECTION_DEFAULT,
    'Now Playing: Cider', token, cancellable);
