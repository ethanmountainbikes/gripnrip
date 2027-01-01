# Models

Put bike and rider GLB files in this folder and load them with a relative URL, for example `models/bike.glb`.

`nature/` holds packed Poly Haven CC0 scans (stones, fir sapling, dead trunk, fern, pine roots). Textures are 512px and the meshes are decimated for the browser. Low graphics keeps the procedural props.

The import map in `index.html` serves three.js r160 from `vendor/three`, including `three/addons/loaders/GLTFLoader.js`. A relative path resolves against the page on the local web server and in the desktop app's `app://` origin. Keep textures next to the model. If a file needs the Draco or Meshopt decoder, point the loader at `vendor/three/examples/jsm/libs/` with a relative path. Do not load three.js, a decoder, or a texture from a CDN.
