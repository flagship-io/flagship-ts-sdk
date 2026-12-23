/** Node / browser: optional peer resolved at runtime by the host bundler or Node. */
export function loadWingifySdk(): Promise<typeof import('wingify-fme-node-sdk')> {
  return import('wingify-fme-node-sdk');
}
