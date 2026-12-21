import type {
  CameraSlotConfig,
  SavedMatchSummary,
  VisionSettings,
} from '../types/darts';
import { defaultCalibrationPoints } from '../vision/homography';

const STORAGE_KEYS = {
  CAMERAS: 'autodart_vision_cameras_v2',
  SETTINGS: 'autodart_vision_settings_v2',
  HISTORY: 'autodart_vision_history_v1',
} as const;

/**
 * 3-Camera Autodarts / Scolia offset ring preset (15°, 135°, 255° avoids top-20 centerline occlusion)
 * with slot 4 ready for 4-Camera Target Omni ring expansion.
 */
export function createDefaultCameras(layout: '3cam' | '4cam' = '3cam'): CameraSlotConfig[] {
  const angles: [number, number, number, number] =
    layout === '4cam' ? [45, 135, 225, 315] : [15, 135, 255, 315];

  const labels: [string, string, string, string] =
    layout === '4cam'
      ? [
          'Camera 1 (Top-Right 45°)',
          'Camera 2 (Bottom-Right 135°)',
          'Camera 3 (Bottom-Left 225°)',
          'Camera 4 (Top-Left 315°)',
        ]
      : [
          'Camera 1 (Top-Offset 15°)',
          'Camera 2 (Right 135°)',
          'Camera 3 (Left 255°)',
          'Camera 4 (Optional Omni)',
        ];

  return ([0, 1, 2, 3] as const).map((slotId) => {
    const enabled = layout === '4cam' ? true : slotId < 3;
    return {
      slotId,
      label: labels[slotId],
      mountAngleDeg: angles[slotId],
      deviceId: enabled ? `sim-${slotId}` : null,
      enabled,
      resolution: '640x480',
      mirror: false,
      calibration: {
        points: defaultCalibrationPoints(angles[slotId]),
        lensK1: 0,
        calibrated: true,
        reprojectionErrorMm: 0.0,
        updatedAt: Date.now(),
      },
    };
  });
}

export const DEFAULT_VISION_SETTINGS: VisionSettings = {
  motionThreshold: 26,
  minBlobPixels: 28,
  settleTimeMs: 340,
  takeoutMotionRatio: 4.2,
  shadowSuppression: true,
  boardRotationOffsetDeg: 0,
  autoNextTurnOnTakeout: true,
  showWireOverlay: true,
  showDiffMask: false,
  voiceCallerEnabled: true,
  callerProfileId: 'homer',
  callerSystemVoiceName: '',
  soundEffectsEnabled: true,
  localBridgeUrl: 'http://localhost:3180',
  localBridgeEnabled: false,
};

export function loadCameras(): CameraSlotConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CAMERAS);
    if (!raw) return createDefaultCameras('3cam');
    const parsed = JSON.parse(raw) as CameraSlotConfig[];
    if (!Array.isArray(parsed) || parsed.length !== 4) return createDefaultCameras('3cam');
    // Ensure every camera has 5 calibration points
    return parsed.map((cam, idx) => {
      const pts = cam.calibration?.points;
      if (!Array.isArray(pts) || pts.length !== 5) {
        return {
          ...cam,
          calibration: {
            points: defaultCalibrationPoints(cam.mountAngleDeg ?? idx * 90),
            lensK1: cam.calibration?.lensK1 ?? 0,
            calibrated: true,
            reprojectionErrorMm: 0,
            updatedAt: Date.now(),
          },
        };
      }
      return cam;
    });
  } catch {
    return createDefaultCameras('3cam');
  }
}

export function saveCameras(cameras: CameraSlotConfig[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CAMERAS, JSON.stringify(cameras));
  } catch {
    // ignore storage quota
  }
}

export function loadVisionSettings(): VisionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_VISION_SETTINGS;
    return { ...DEFAULT_VISION_SETTINGS, ...(JSON.parse(raw) as Partial<VisionSettings>) };
  } catch {
    return DEFAULT_VISION_SETTINGS;
  }
}

export function saveVisionSettings(settings: VisionSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadMatchHistory(): SavedMatchSummary[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedMatchSummary[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMatchHistory(history: SavedMatchSummary[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 100)));
  } catch {
    // ignore
  }
}
