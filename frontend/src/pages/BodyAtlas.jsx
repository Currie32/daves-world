// Living Body Atlas: the v1 design prototype (a self-contained HTML page in
// public/body-atlas/), shown full-height while the design is iterated. The
// previous interactive model (pages/BodyModel.jsx, lib/body/) stays in the
// repo for when the models are rebuilt behind this design.
export default function BodyAtlas() {
  return (
    <iframe
      title="Living Body Atlas"
      src="/body-atlas/index.html"
      style={{ display: 'block', width: '100%', height: 'calc(100vh - 120px)', border: 0 }}
    />
  );
}
