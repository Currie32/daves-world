import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import Cookbooks from './pages/Cookbooks';
import Recommendations from './pages/Recommendations';
import Weather from './pages/Weather';
import MovieFinder from './pages/MovieFinder';
import TrailPoster from './pages/TrailPoster';
import Running from './pages/Running';
import BookFinder from './pages/BookFinder';
import SP500PE from './pages/SP500PE';
import Events from './pages/Events';
import MortgageCalculator from './pages/MortgageCalculator';
import CityWalkPlanner from './pages/CityWalkPlanner';
import PriceTracker from './pages/PriceTracker';
import BetterSpotify from './pages/BetterSpotify';
import SitesAndBites from './pages/SitesAndBites';
import BodyAtlas from './pages/BodyAtlas';
import Trails from './pages/Trails';
const BodyExplorer = lazy(() => import('./pages/BodyExplorer'));
import Layout from './components/Layout';
import UpdatePrompt from './components/UpdatePrompt';

export default function App() {
  return (
    <BrowserRouter>
      <UpdatePrompt />
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/recipes" element={<Cookbooks />} />
          <Route path="/cookbooks" element={<Navigate to="/recipes" replace />} />
          <Route path="/playlist-generator" element={<Navigate to="/better-spotify?tab=playlist" replace />} />
          <Route path="/recommendations" element={<Recommendations />} />
          <Route path="/weather" element={<Weather />} />
          <Route path="/weather-forecast" element={<Navigate to="/weather" replace />} />
          <Route path="/movie-finder" element={<MovieFinder />} />
          <Route path="/running" element={<Running />} />
          <Route path="/running/:runId" element={<Running />} />
          <Route path="/trail-poster" element={<TrailPoster />} />
          <Route path="/book-finder" element={<BookFinder />} />
          <Route path="/sp500-pe" element={<SP500PE />} />
          <Route path="/events" element={<Events />} />
          <Route path="/mortgage-calculator" element={<MortgageCalculator />} />
          <Route path="/city-walk-planner" element={<CityWalkPlanner />} />
          <Route path="/price-tracker" element={<PriceTracker />} />
          <Route path="/better-spotify" element={<BetterSpotify />} />
          <Route path="/sites-and-bites" element={<SitesAndBites />} />
          <Route path="/science" element={<BodyAtlas />} />
          <Route path="/science/explore" element={<Suspense fallback={<div style={{ padding: '2rem' }}>Loading the explorer…</div>}><BodyExplorer /></Suspense>} />
          <Route path="/science/*" element={<Navigate to="/science" replace />} />
          <Route path="/trails" element={<Trails />} />
          <Route path="/body-model" element={<Navigate to="/science" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
