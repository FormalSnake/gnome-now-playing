import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {loadToken, saveToken} from './token.js';

export default class NowPlayingPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const bar = new Adw.PreferencesGroup({title: 'Top Bar'});
        for (const [key, title, subtitle] of [
            ['wrap-notch', 'Wrap around the notch', 'When off, the song looks the same on every screen'],
            ['show-title', 'Show the song title', 'Around the notch, it appears below the bar when you hover over the song'],
        ]) {
            const row = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            bar.add(row);
        }

        const group = new Adw.PreferencesGroup({
            title: 'Cider',
            description: 'Cider 4 asks for permission when you press Connect in the panel. For an older one, ' +
                'make a token in Cider under Settings, Connectivity, Manage External Application Access, and paste it here.',
        });
        const token = new Adw.PasswordEntryRow({title: 'App token', show_apply_button: true});
        group.add(token);
        const page = new Adw.PreferencesPage();
        page.add(bar);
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
