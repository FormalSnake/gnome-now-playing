import Adw from 'gi://Adw';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {loadToken, saveToken} from './token.js';

export default class NowPlayingPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const group = new Adw.PreferencesGroup({
            title: 'Cider',
            description: 'Cider 4 asks for permission when you press Connect in the panel. For an older one, ' +
                'make a token in Cider under Settings, Connectivity, Manage External Application Access, and paste it here.',
        });
        const token = new Adw.PasswordEntryRow({title: 'App token', show_apply_button: true});
        group.add(token);
        const page = new Adw.PreferencesPage();
        page.add(group);
        window.add(page);

        token.text = await loadToken(null).catch(() => null) ?? '';
        token.connect('apply', () => {
            saveToken(token.text.trim(), null).catch(error => {
                logError(error);
                window.add_toast(new Adw.Toast({title: 'The keyring did not take the token'}));
            });
        });
    }
}
