import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import loader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import binary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import fallback from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url';
import fallbackBinary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url';

export async function createTracker() {
  const simd = await FilesetResolver.isSimdSupported();
  return HandLandmarker.createFromOptions({
    wasmLoaderPath: new URL(simd ? loader : fallback, document.baseURI).href,
    wasmBinaryPath: new URL(simd ? binary : fallbackBinary, document.baseURI).href,
  }, {
    baseOptions: { modelAssetPath: new URL('./air-writing/hand_landmarker.task', document.baseURI).href },
    runningMode: 'VIDEO', numHands: 2,
  });
}
