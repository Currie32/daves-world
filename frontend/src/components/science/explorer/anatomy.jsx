// Components for rendering BodyParts3D parts (see anatomyData.js).

// One anatomical part, keeping its node transform (quantization stores scale
// and offset on the node).
export function Part({ part, material, ...rest }) {
  const n = part.node;
  return (
    <mesh geometry={n.geometry} position={n.position} quaternion={n.quaternion} scale={n.scale} {...rest}>
      {material}
    </mesh>
  );
}

// Wraps parts so they sit in a frame: rotate Z-up → Y-up, then scale + centre.
export function Frame({ frame, children }) {
  return (
    <group {...frame.groupProps}>
      <group rotation={[-Math.PI / 2, 0, 0]}>{children}</group>
    </group>
  );
}
