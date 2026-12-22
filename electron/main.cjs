const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

// Harici GPU ve donanım hızlandırmayı zorla (Windows'ta yazılım render / dahili GPU düşüşünü engeller)
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

function createWindow() {
  // Üst menü çubuğunu kaldırıyoruz: böylece Ctrl+W (çömelip yürüme) veya Ctrl+R oyunu kapatıp yenilemez!
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    fullscreen: true,
    title: '3D Arena FPS',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // F11 ile tam ekran aç/kapa desteği
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
