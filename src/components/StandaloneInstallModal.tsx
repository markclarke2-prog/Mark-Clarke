import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  HardDriveDownload,
  Laptop,
  Share2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { CameraSlotConfig, VisionSettings } from '../types/darts';

interface StandaloneInstallModalProps {
  cameras: CameraSlotConfig[];
  settings: VisionSettings;
  onImportBackup: (cameras: CameraSlotConfig[], settings: VisionSettings) => void;
  onClose: () => void;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      Offline Mode — Running locally from cached standalone app.
    </div>
  );
};

export const StandaloneInstallModal: React.FC<StandaloneInstallModalProps> = ({
  cameras,
  settings,
  onImportBackup,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [statusMsg, setStatusMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const triggerDownload = (filename: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleInstallPWA = async () => {
    const accepted = await install();
    if (accepted) {
      setStatusMsg('AutoDart Vision installed as a standalone desktop app!');
    }
  };

  const handleDownloadWindowsLauncher = () => {
    const bat = [
      '@echo off',
      'title AutoDart Vision Standalone Launcher',
      'echo Launching AutoDart Vision in Standalone Desktop Mode...',
      `set "APP_URL=${appUrl}"`,
      'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
      '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app=%APP_URL% --window-size=1440,900',
      '  exit /b',
      ')',
      'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
      '  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%APP_URL% --window-size=1440,900',
      '  exit /b',
      ')',
      'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (',
      '  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%APP_URL% --window-size=1440,900',
      '  exit /b',
      ')',
      'start "" "%APP_URL%"',
    ].join('\r\n');
    triggerDownload('AutoDart-Vision-Windows.bat', bat, 'application/x-bat');
    setStatusMsg('Downloaded Windows standalone launcher (.bat) — double-click on any Windows PC.');
  };

  const handleDownloadMacLinuxLauncher = () => {
    const sh = [
      '#!/usr/bin/env bash',
      `APP_URL="${appUrl}"`,
      'if [ "$(uname)" = "Darwin" ]; then',
      '  if [ -d "/Applications/Google Chrome.app" ]; then',
      '    open -na "Google Chrome" --args --app="$APP_URL"',
      '  elif [ -d "/Applications/Microsoft Edge.app" ]; then',
      '    open -na "Microsoft Edge" --args --app="$APP_URL"',
      '  else',
      '    open "$APP_URL"',
      '  fi',
      'else',
      '  if command -v google-chrome >/dev/null; then',
      '    google-chrome --app="$APP_URL" &',
      '  elif command -v chromium >/dev/null; then',
      '    chromium --app="$APP_URL" &',
      '  else',
      '    xdg-open "$APP_URL"',
      '  fi',
      'fi',
    ].join('\n');
    triggerDownload('AutoDart-Vision-Mac-Linux.command', sh, 'text/x-shellscript');
    setStatusMsg('Downloaded macOS / Linux standalone launcher (.command).');
  };

  const handleExportCalibrationBackup = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      cameras,
      settings,
    };
    triggerDownload(
      'autodart-vision-setup-backup.json',
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    setStatusMsg('Exported 5-point camera calibration & caller setup backup (.json).');
  };

  const handleImportCalibrationBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        cameras?: CameraSlotConfig[];
        settings?: VisionSettings;
      };
      if (!Array.isArray(parsed.cameras) || !parsed.settings) {
        setStatusMsg('Invalid backup file format.');
        return;
      }
      onImportBackup(parsed.cameras, parsed.settings);
      setStatusMsg('Imported camera calibration & settings successfully!');
    } catch {
      setStatusMsg('Could not read backup JSON file.');
    }
  };

  const handleCopyInstallUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setStatusMsg('App URL copied — open it in Chrome or Edge on any other PC and click Install.');
    } catch {
      setStatusMsg(`Open ${appUrl} on your other PC.`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-[#131820] border border-[#26303D] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#242D38]">
          <div className="flex items-center gap-2.5">
            <Laptop className="w-4 h-4 text-emerald-400" />
            <h2 className="text-lg font-display font-semibold text-white">
              Install Standalone Desktop App on Any PC
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1C232E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {statusMsg && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Option 1: Direct Native Standalone PWA Install */}
          <div className="p-4 rounded-xl bg-[#0D1117] border border-[#222B36] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-display font-semibold text-white">
                  1. One-Click Standalone Desktop App (Offline-Ready)
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Installs AutoDart Vision directly to your PC desktop &amp; Start Menu with full
                  offline service worker caching and native USB camera access.
                </p>
              </div>

              {isInstalled ? (
                <span className="text-xs font-mono text-emerald-400 whitespace-nowrap">
                  Running Standalone
                </span>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={handleInstallPWA}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Install Now
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCopyInstallUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-[#1A232F] border border-[#2C3849] hover:bg-[#222D3C] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="w-3.5 h-3.5" /> Copy Install Link
                </button>
              )}
            </div>

            {!isInstallable && !isInstalled && (
              <div className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-[#1D2530]">
                {isIOS ? (
                  <span>
                    On iPad / iPhone: tap <strong>Share</strong> in Safari, then choose{' '}
                    <strong>Add to Home Screen</strong>.
                  </span>
                ) : (
                  <span>
                    To install on another PC: open this URL in <strong>Chrome</strong> or{' '}
                    <strong>Microsoft Edge</strong> and click the{' '}
                    <strong>Install App (monitor + arrow)</strong> icon in the address bar — or use
                    the downloadable PC launcher below.
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Option 2: Download Portable PC Launchers */}
          <div className="p-4 rounded-xl bg-[#0D1117] border border-[#222B36] space-y-3">
            <div>
              <div className="text-sm font-display font-semibold text-white">
                2. Portable Standalone PC Launchers (Copy via USB Stick)
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Download a tiny standalone launcher script to put on another darts PC. Double-click
                it to open AutoDart Vision as a dedicated borderless desktop window.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadWindowsLauncher}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#17202B] border border-[#2A3647] text-slate-100 hover:border-emerald-500/60 transition-colors whitespace-nowrap shrink-0"
              >
                <HardDriveDownload className="w-3.5 h-3.5 text-emerald-400" /> Windows Launcher
                (.bat)
              </button>
              <button
                type="button"
                onClick={handleDownloadMacLinuxLauncher}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#17202B] border border-[#2A3647] text-slate-100 hover:border-sky-500/60 transition-colors whitespace-nowrap shrink-0"
              >
                <HardDriveDownload className="w-3.5 h-3.5 text-sky-400" /> macOS / Linux Launcher
                (.command)
              </button>
            </div>
          </div>

          {/* Option 3: Transfer Calibration & Caller Profile Backup */}
          <div className="p-4 rounded-xl bg-[#0D1117] border border-[#222B36] space-y-3">
            <div>
              <div className="text-sm font-display font-semibold text-white">
                3. Transfer Camera Calibration &amp; Caller Setup Between PCs
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Export your 5-point camera homography coordinates, lens distortion settings, and
                caller preferences to move to another PC without recalibrating.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCalibrationBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#17202B] border border-[#2A3647] text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> Export Setup (.json)
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#17202B] border border-[#2A3647] text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" /> Import Setup (.json)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => handleImportCalibrationBackup(e.target.files?.[0])}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
