// Explore mode's controls, bottom right of the 3D view: take the place's guided tour, and pause or resume its motion.
export default function TourBar({ stops, paused, onTour, onPause }) {
  return (
    <div className="bx-tourbar" role="group" aria-label="Tour and motion">
      <button type="button" className="bx-seg" aria-pressed={!!paused} onClick={onPause} title="Freeze the motion (Space)">{paused ? '▶ Resume motion' : '❚❚ Pause motion'}</button>
      {stops > 0 && <button type="button" className="bx-seg on" onClick={onTour} title="Step through this place, one stop at a time">▶ Take the tour ({stops} {stops === 1 ? 'stop' : 'stops'})</button>}
    </div>
  );
}
