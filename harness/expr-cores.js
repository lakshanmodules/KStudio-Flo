// One-line probe: how many cores does this browser report, and is the page
// cross-origin isolated? Decides whether ONNX Runtime threads can even be used.
(async () => ({
  result: {
    hardwareConcurrency: navigator.hardwareConcurrency,
    crossOriginIsolated: self.crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
  },
}))();
