import { window } from 'vscode';
import SettingsWebview from './settings';

jest.mock('@sqltools/vscode/webview-provider', () => class {});
jest.mock('../extension-util', () => ({}));
jest.mock('vscode', () => ({ window: { showOpenDialog: jest.fn() } }), { virtual: true });

class TestSettingsWebview extends SettingsWebview {
  public sendMessage = jest.fn();
  public request = (payload) => this.messagesHandler({ action: 'REQUEST:PICK_FILE', payload });
}

describe('connection settings file picker', () => {
  const showOpenDialog = window.showOpenDialog as jest.Mock;

  afterEach(() => showOpenDialog.mockReset());

  it('opens the VS Code file dialog and sends back the selected remote path', async () => {
    const settings = new TestSettingsWebview();
    const path = '/server/run/pg.sock';
    showOpenDialog.mockResolvedValue([{ fsPath: path }]);

    await settings.request({ requestId: 1 });

    expect(showOpenDialog).toHaveBeenCalledWith({ canSelectMany: false });
    expect(settings.sendMessage).toHaveBeenCalledWith('RESPONSE:PICK_FILE', {
      requestId: 1,
      path,
    });
  });

  it('leaves the path alone when the dialog is cancelled', async () => {
    const settings = new TestSettingsWebview();
    showOpenDialog.mockResolvedValue(undefined);

    await settings.request({ requestId: 2 });

    expect(showOpenDialog).toHaveBeenCalledTimes(1);
    expect(settings.sendMessage).not.toHaveBeenCalled();
  });
});
