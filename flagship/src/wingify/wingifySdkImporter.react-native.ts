/** React Native build: client bundle via shim (webpack RN target only). */
export function loadWingifySdk(): Promise<typeof import('wingify-fme-node-sdk')> {
  return import('./wingifyFmeSdkReactNative.cjs') as Promise<
    typeof import('wingify-fme-node-sdk')
  >;
}
