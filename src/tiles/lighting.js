// Plainer light for the ground and the plants (Fast and Balanced graphics).
//
// These surfaces are rough and hardly shine, so working out their gloss for every
// pixel is mostly wasted. In plain mode they keep the same sun, sky light and
// shadows, and the faint gloss is replaced by its average.
// (0.004 and 0.018 below are that average, chosen so that pictures of both modes match.)
// The switch swaps shader code in the shared materials, so tiles needn't be rebuilt.

const materials = new Set();
let plain = false;

const PLAIN_GLSL = /* glsl */ `
#include <lights_physical_pars_fragment>
// light of the room (scene.environment) from direction n, fitted to a small formula: saves the texture lookups
float roomLight( const in vec3 n ) {
  return 0.9633 + 0.0567 * n.x + 0.5413 * n.y + 0.4045 * n.z + 0.0687 * n.x * n.y + 0.5533 * n.y * n.z
    - 0.091 * n.x * n.z + 0.0252 * ( 3.0 * n.z * n.z - 1.0 ) - 0.2788 * ( n.x * n.x - n.y * n.y );
}
void RE_Direct_Plain( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 irradiance = saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color;
  reflectedLight.directDiffuse += irradiance * ( BRDF_Lambert( material.diffuseColor ) + 0.004 );
}
void RE_IndirectSpecular_Plain( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * ( material.diffuseColor * 0.98 + 0.018 );
}
#undef RE_Direct
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Plain
#define RE_IndirectSpecular RE_IndirectSpecular_Plain
`;

const PLAIN_MAPS = /* glsl */ `
#ifdef USE_ENVMAP
  iblIrradiance += PI * envMapIntensity * roomLight( inverseTransformDirection( geometryNormal, viewMatrix ) );
#endif
`;
// three.js' lighter soft-shadow filter (next to no visible difference on these surfaces)
const PLAIN_SHADOWS = '#undef SHADOWMAP_TYPE_PCF_SOFT\n#define SHADOWMAP_TYPE_PCF\n';

/** Let a rough MeshStandardMaterial take part in the switch (call after any other shader change). */
export function allowPlainLight(material) {
  const before = material.onBeforeCompile;
  const key = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey : () => 'std';
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    if (!plain) return;
    shader.fragmentShader = PLAIN_SHADOWS + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', PLAIN_GLSL)
      .replace('#include <lights_fragment_maps>', PLAIN_MAPS);
  };
  material.customProgramCacheKey = () => `${key()}|${plain ? 'plain' : 'full'}`;
  materials.add(material);
  return material;
}

export function setPlainLight(on) {
  if (on === plain) return;
  plain = on;
  for (const m of materials) m.dispose(); // compiled anew when next drawn (see setWindStill)
}
