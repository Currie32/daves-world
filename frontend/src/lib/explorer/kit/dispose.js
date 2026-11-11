

// Free geometry, materials and textures under an object.
export function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.userData && o.userData.altGeometries) for (const g of o.userData.altGeometries) g.dispose();   // the other level of detail
    if (o.isInstancedMesh) o.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose();
      m.dispose();
    }
  });
}

