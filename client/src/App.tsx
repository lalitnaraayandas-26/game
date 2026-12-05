import React, { useEffect, useState } from 'react';
import type { ScreenId } from '@apex-horizon/shared';
import { detectRendererCapabilities } from './engine/capabilities';
import { soundEngine } from './audio/SoundEngine';
import { useGameStore } from './state/gameStore';
import { useGarageStore } from './state/garageStore';
import { useSettingsStore } from './state/settingsStore';
import { useAuthStore } from './state/authStore';
import { GameCanvas } from './rendering/GameCanvas';
import { ShowroomCanvas } from './rendering/ShowroomCanvas';
import { MainMenu } from './components/ui/screens/MainMenu';
import { PlayModeSelect } from './components/ui/screens/PlayModeSelect';
import { MultiplayerLobby } from './components/ui/screens/MultiplayerLobby';
import { GarageScreen } from './components/ui/screens/GarageScreen';
import { CarSelectScreen } from './components/ui/screens/CarSelectScreen';
import { MapSelectScreen } from './components/ui/screens/MapSelectScreen';
import { SettingsScreen } from './components/ui/screens/SettingsScreen';
import { LoadingScreen } from './components/ui/screens/LoadingScreen';
import { PauseModal } from './components/ui/screens/PauseModal';
import { CountdownOverlay } from './components/ui/screens/CountdownOverlay';
import { GameplayHud } from './components/ui/screens/GameplayHud';
import { ResultsScreen } from './components/ui/screens/ResultsScreen';
import { ProfileModal } from './components/ui/screens/ProfileModal';
import { LeaderboardModal } from './components/ui/screens/LeaderboardModal';

const GAMEPLAY_SCREENS = new Set<ScreenId>([
  'loading',
  'countdown',
  'hud',
  'pause',
  'results',
]);

export const App: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const mode = useGameStore((s) => s.mode);
  const headlightsOn = useGameStore((s) => s.headlightsOn);
  const setScreen = useGameStore((s) => s.setScreen);

  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const p2Vehicle = useGarageStore((s) => s.p2Vehicle);
  const customizations = useGarageStore((s) => s.customizations);
  const p2Customizations = useGarageStore((s) => s.p2Customizations);

  const musicMuted = useSettingsStore((s) => s.audio.musicMuted);
  const musicVolume = useSettingsStore((s) => s.audio.musicVolume);
  const masterVolume = useSettingsStore((s) => s.audio.masterVolume);

  const [settingsOrigin, setSettingsOrigin] = useState<'main_menu' | 'pause'>('main_menu');
  const [carPreviewSlot, setCarPreviewSlot] = useState<0 | 1>(0);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  // Detect WebGL2 / optional WebGPU capabilities once on startup and hydrate auth session
  useEffect(() => {
    void detectRendererCapabilities();
    void useAuthStore.getState().hydrateSession();

    const unlockAudio = () => {
      soundEngine.unlock();
      soundEngine.syncMusicState(true);
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      soundEngine.dispose();
    };
  }, []);

  // Keep synth music synced with audio settings
  useEffect(() => {
    soundEngine.syncMusicState(!musicMuted && musicVolume > 0 && masterVolume > 0);
  }, [musicMuted, musicVolume, masterVolume]);

  const isGameplayMounted =
    GAMEPLAY_SCREENS.has(screen) || (screen === 'settings' && settingsOrigin === 'pause');

  const showShowroom =
    !isGameplayMounted &&
    (screen === 'main_menu' || screen === 'garage' || screen === 'car_select');

  const previewSlot: 0 | 1 =
    screen === 'car_select' && mode === 'local_multiplayer' ? carPreviewSlot : 0;
  const previewVehicle = previewSlot === 0 ? p1Vehicle : p2Vehicle;
  const previewCustomization =
    previewSlot === 0
      ? customizations[p1Vehicle]
      : p2Customizations[p2Vehicle];

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: '#060911',
      }}
    >
      {/* 3D Background Showroom (Main Menu, Garage, Car Select) */}
      {showShowroom && (
        <ShowroomCanvas
          vehicleClass={previewVehicle}
          customization={previewCustomization}
          interactive={screen === 'garage' || screen === 'car_select'}
          headlightsOn={screen === 'garage' ? headlightsOn : true}
          autoRotateSpeed={screen === 'garage' ? 0 : 0.25}
        />
      )}

      {/* 3D Gameplay World (Single Canvas + Single Rapier Physics) */}
      {isGameplayMounted && <GameCanvas />}

      {/* 12 UI Screens */}
      {screen === 'main_menu' && (
        <MainMenu
          onOpenSettings={() => {
            setSettingsOrigin('main_menu');
            setScreen('settings');
          }}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenLeaderboards={() => setShowLeaderboardModal(true)}
        />
      )}

      {showProfileModal && (
        <ProfileModal onClose={() => setShowProfileModal(false)} />
      )}

      {showLeaderboardModal && (
        <LeaderboardModal onClose={() => setShowLeaderboardModal(false)} />
      )}

      {screen === 'play_mode' && <PlayModeSelect />}

      {screen === 'multiplayer_lobby' && <MultiplayerLobby />}

      {screen === 'garage' && <GarageScreen />}

      {screen === 'car_select' && (
        <CarSelectScreen
          activePreviewSlot={carPreviewSlot}
          onPreviewSlotChange={setCarPreviewSlot}
        />
      )}

      {screen === 'map_select' && <MapSelectScreen />}

      {screen === 'settings' && (
        <SettingsScreen
          onBack={() => setScreen(settingsOrigin)}
        />
      )}

      {screen === 'loading' && <LoadingScreen />}

      {screen === 'countdown' && <CountdownOverlay />}

      {screen === 'hud' && <GameplayHud />}

      {screen === 'pause' && (
        <PauseModal
          onOpenSettings={() => {
            setSettingsOrigin('pause');
            setScreen('settings');
          }}
        />
      )}

      {screen === 'results' && <ResultsScreen />}
    </div>
  );
};

export default App;
