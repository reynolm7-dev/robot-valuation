// Can this computer draw a live 3D view smoothly? Without a graphics card the browser still draws one, on the processor, and
// the whole page stops while it does: 4 seconds for one frame of the factory simulation. Such a browser says so in the name
// it gives its renderer. Nothing here loads anything, so a page can ask before it starts the 3D view.
export const drawnInSoftware = name => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);

export function hasGraphicsCard(doc = document) {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2'); if (!gl) return false;
    const named = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();   // a browser allows only a few at once
    return !drawnInSoftware(name);
  } catch { return false; }
}
