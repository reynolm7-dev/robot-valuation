import test from 'node:test';
import assert from 'node:assert/strict';
import { drawnInSoftware, hasGraphicsCard } from '../site/app/graphics.js';

// What browsers call the thing that draws 3D, as seen on real computers.
const CARDS = ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Mali-G78', 'Adreno (TM) 740', 'AMD Radeon Pro 5300M OpenGL Engine'];
const SOFTWARE = ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'llvmpipe, or similar', 'softpipe', 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Apple Software Renderer'];

test('a computer that draws 3D in software is told apart from one with a graphics card', () => {
  for (const n of CARDS) assert.equal(drawnInSoftware(n), false, n);
  for (const n of SOFTWARE) assert.equal(drawnInSoftware(n), true, n);
});

// A stand-in for a page: what its canvas gives when asked for 3D, and the name the browser gives the renderer.
const doc = (gl) => ({ createElement: () => ({ getContext: () => gl }) });
const gl = (name, { hidden = false } = {}) => { const o = { lost: 0, RENDERER: 1, getExtension: k => k === 'WEBGL_debug_renderer_info' ? hidden ? null : { UNMASKED_RENDERER_WEBGL: 2 } : k === 'WEBGL_lose_context' ? { loseContext: () => { o.lost++; } } : null, getParameter: k => k === 2 ? name : hidden ? name : 'WebKit WebGL' }; return o; };

test('the 3D view starts by itself only where a graphics card draws it', () => {
  assert.equal(hasGraphicsCard(doc(gl(CARDS[0]))), true);
  assert.equal(hasGraphicsCard(doc(gl(SOFTWARE[0]))), false);
  assert.equal(hasGraphicsCard(doc(null)), false);                                    // no 3D at all
  assert.equal(hasGraphicsCard(doc(gl('llvmpipe, or similar', { hidden: true }))), false);   // Firefox names it without the extension
  assert.equal(hasGraphicsCard({ createElement: () => { throw new Error('blocked'); } }), false);
});

test('asking about the graphics card gives the 3D context back', () => {
  const g = gl(CARDS[0]); hasGraphicsCard(doc(g)); assert.equal(g.lost, 1);
});
