import { CelebrationProvider } from './components/Celebration';
import { ShortcutProvider } from './components/ShortcutsOverlay';
import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useLandscape } from './hooks/useLandscape';
import { TabBar } from './components/TabBar';
import { Home } from './screens/Home';
import { History } from './screens/History';
import { Stats } from './screens/Stats';
import { Players } from './screens/Players';
import { GamePicker } from './screens/GamePicker';
import { GameSetup } from './screens/GameSetup';
import { PlayMatch } from './screens/PlacementScoring';
import { Results } from './screens/Results';
import { TtrFinalScreen } from './screens/TtrFinal';
import { Settings } from './screens/Settings';
import { MatchDetail } from './screens/MatchDetail';
import { EditFinished } from './screens/EditFinished';
import { Decks } from './screens/Decks';
import { DeckEditorRoute } from './screens/DeckEditor';
import { DeckSoloRoute } from './screens/DeckSolo';
import { TableRoute } from './screens/Table';
import { LayoutDebugOverlay } from './components/LayoutDebugOverlay';
import { ToastHost } from './components/Toast';

/** Screens with the tab bar. Game screens (later milestones) render without it. */
function TabLayout() {
  // NFR-3: History and Stats use the full width in landscape, for list and detail side by side.
  const land = useLandscape();
  const { pathname } = useLocation();
  const wide = land && ['/history', '/stats'].includes(pathname);
  return (
    <div className="flex min-h-dvh flex-col">
      <main className={`mx-auto w-full flex-1 pb-4 ${wide ? 'max-w-[1180px]' : 'max-w-3xl'}`}>
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}

export function App() {
  return (
    // HashRouter: a relaunch on any route never 404s on GitHub Pages (plan R-8).
    <HashRouter>
      <ShortcutProvider>
      <CelebrationProvider>
      <Routes>
        <Route element={<TabLayout />}>
          <Route index element={<Home />} />
          <Route path="history" element={<History />} />
          <Route path="stats" element={<Stats />} />
          <Route path="players" element={<Players />} />
        </Route>
        <Route path="settings" element={<Settings />} />
        {/* FR-21: custom decks, separate from games; nothing here goes to History or Stats. */}
        <Route path="decks" element={<Decks />} />
        <Route path="decks/new" element={<DeckEditorRoute />} />
        <Route path="decks/:deckId/edit" element={<DeckEditorRoute />} />
        <Route path="decks/:deckId/play" element={<DeckSoloRoute />} />
        <Route path="decks/:deckId/table" element={<TableRoute />} />
        <Route path="history/:matchId" element={<MatchDetail />} />
        <Route path="history/:matchId/edit" element={<EditFinished />} />
        <Route path="new" element={<GamePicker />} />
        <Route path="new/:gameKey" element={<GameSetup />} />
        <Route path="play/:matchId" element={<PlayMatch />} />
        <Route path="play/:matchId/results" element={<Results />} />
        <Route path="play/:matchId/final" element={<TtrFinalScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <LayoutDebugOverlay />
      <ToastHost />
      </CelebrationProvider>
      </ShortcutProvider>
    </HashRouter>
  );
}
