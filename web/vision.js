/* Loads the bundled face tracker on first use. */
(function () {
  'use strict';
  let ready = null;
  const script = src => new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Could not load ' + src));
    document.head.append(s);
  });
  async function load() {
    await script('vision/vision_bundle.js');
    await script('vision/vision_data.js');
    const d = window.VISION_DATA, unpack = FaceBuild3rEngine.inflate;
    const url = (buf, type) => URL.createObjectURL(new Blob([buf], { type }));
    const files = {
      wasmLoaderPath: url(await unpack(d.loader), 'text/javascript'),
      wasmBinaryPath: url(await unpack(d.wasm), 'application/wasm')
    };
    const model = new Uint8Array(await unpack(d.model));
    window.VISION_DATA = null;
    return window.MPVision.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 2,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true
    });
  }
  window.FaceTracker = () => ready || (ready = load().catch(e => { ready = null; throw e; }));
})();
